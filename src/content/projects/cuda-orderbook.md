---
title: "CUDA Orderbook"
description: "A GPU pipeline that reconstructs a live limit order book from raw NASDAQ ITCH data and backtests 10,000 trading strategies against it in parallel."
summary: "Rebuilds a limit order book from raw NASDAQ data and backtests 10,000 strategies on it."
result: "305M messages reconstructed in 69.5 s on an H100."
tags: ["CUDA", "C++"]
github: "https://github.com/MadhavMenon10/CUDA-Orderbook"
image: "/projects/cuda-orderbook.png"
imageAlt: "Nsight Systems CUDA GPU kernel summary profiling output"
imageFit: "contain"
order: 2
draft: false
---

A GPU pipeline that parses raw NASDAQ TotalView ITCH 5.0 market data, reconstructs
a live limit order book for every traded symbol, and sweeps 10,000 trading
strategy configurations against the reconstructed book in parallel on the GPU.

## Results

Tested against the 30/08/2019 NASDAQ TotalView-ITCH 5.0 file from the
[NASDAQ Public Archive](https://emi.nasdaq.com/ITCH/Nasdaq%20ITCH/). The entire
project was run on an NVIDIA H100 SXM cloud instance on Runpod.

- **305,105,310 messages** reconstructed in **69.5s** (~4.4M msgs/sec)
- **10,000 strategy configs** backtested in **83.8s**

### CPU baseline

A GPU measurement on its own says very little, so a separate `cpu_baseline`
binary runs the same two stages single-threaded on the host, on the same H100
instance. It links against no CUDA at all, so it builds and runs on a machine
with no GPU in it. The GPU shards price levels across 32 lanes and caps each
lane's capacity because shared memory cannot grow once a kernel launches. The
CPU version has no such constraint, so it uses an ordered map of price levels per
symbol and a `std::unordered_map` keyed by order ID in place of the GPU's
open-addressed hash table.

- **Reconstruction:** 453.3s (~673K msgs/sec), so the GPU is **6.5x** faster
- **Backtesting:** ~6.5 hours, so the GPU is **~279x** faster

## Pipeline

### Parsing the ITCH feed

An average ITCH file can be 10 GB or more, so loading the whole file into memory
before any reconstruction or backtesting starts would be a severe bottleneck.
Thus, a custom `ItchReader` class keeps a fixed-size 1 MB pinned buffer, reads
the file in chunks, and refills the buffer as it is consumed. `ItchDecoder`
decodes messages out of this window and stores their data in a struct of arrays
(SoA) layout, so the data stays contiguous for the GPU.

Parsing runs two full passes over the file. The first only counts the messages,
so the SoA can be allocated once at the right size instead of growing and
reallocating pinned memory as messages come in. The second pass decodes every
message into it. For simplicity, only the message types that change the book
are handled: Add, Execute, Execute With Price, Cancel, Delete, and Replace.
Anything else comes back as an empty `std::optional`.

NASDAQ's sample files prefix every message with a 2-byte big-endian length field.
This is not part of the ITCH spec; it is how the archive packages messages for
download. Thus, `ItchReader` takes the prefix size as a constructor argument,
skips that many bytes before the type byte, and cross-checks the resulting
length against what the spec says the message type should be. A mismatch throws
immediately with the exact byte position.

### GPU hash table

Not every message carries the same data. An `Add` includes everything from the
order ID to the side of the book, while a `Delete` carries only the order ID.
Thus, we need a hash table that remembers every live order's parameters.
Reconstruction inserts, looks up, and deletes orders hundreds of millions of
times from inside a kernel running thousands of warps at once, so the table
lives entirely on the GPU to avoid host round trips. The cost is concurrency,
since many warps can touch the table at the same instant, so every operation
uses atomics to keep all warps agreeing on its state.

The table is sized at twice the maximum number of active orders, which gives a
load factor of about 50% and keeps linear probe chains short. The hash function
is a splitmix64-style mix rather than a plain modulo. Each slot can be in one of
two sentinel states:

- `UINT64_MAX`: the slot is empty
- `UINT64_MAX - 1`: an order was stored here and then deleted (a tombstone)

An insert can claim either. A lookup has to treat them differently: it can stop
early at an empty slot, but a tombstone might sit in the middle of a probe chain
where another key collided and continued further along. Stopping at a tombstone
would report an order as missing when it is actually a few slots further down.

### Compacting by symbol

The raw ITCH stream interleaves every symbol in timestamp order, since that is
the order the messages arrived in. `SymbolCompactor` regroups it into
contiguous per-symbol blocks in device memory without disturbing the order of
messages within a symbol, so a warp assigned to one symbol reads a sequential
slice instead of scanning past every other symbol's data.

`cub::DeviceRadixSort::SortPairs` sorts a proxy index array by `symbol_id`. The
sorted index array is a permutation, where position `i` of the output came from
position `permutation[i]` of the input, and a `thrust::gather` pass applies it to
every SoA field. `cub::DeviceRunLengthEncode::Encode` then walks the sorted
`symbol_id` array to find each distinct symbol and how many messages belong to
it, and a `thrust::exclusive_scan` over those counts gives each symbol's offset.
That offset is how a warp finds its own slice during reconstruction.

### Reconstruction

One warp per symbol, and one warp per block. A symbol's messages are causally
ordered (a `Cancel` cannot run before the `Add` it refers to), so within a
symbol, messages have to be processed strictly in the order they arrived. Across
symbols there is no such constraint, since AAPL's messages have nothing to do
with MSFT's. Thus, a warp is the natural execution unit for a symbol. Each block
holds exactly one warp because reconstruction keeps state such as the best bid
and best ask in shared memory, which is scoped per block. With several warps in
one block, one symbol could overwrite another symbol's state.

The work within a symbol is inherently sequential, so the parallelism comes from
running thousands of symbols' warps concurrently, not from splitting one
message's update across 32 threads. Where the 32 threads do collaborate is in
storing and querying the book itself. Bid and ask prices live in separate
arrays, and each thread owns a small fixed-size array of price levels, with a
hash function deciding which thread owns a given price. A lane's array is small
enough that finding or claiming a slot in it is a linear scan. After every
message, a warp shuffle finds the top 5 bid and ask levels in five rounds,
halving the number of active threads each round (32 → 16 → 8 → 4 → 2 → 1).

### Backtesting

10,000 strategy configs, one per block, with `blockIdx.x` indexing directly into
the array of configs. Each block runs a single thread through the whole tick
stream in order, since a strategy's decision at tick `N` depends on what it
decided at tick `N-1`. This is the same causality constraint from reconstruction
appearing again at a different scale, so it cannot be parallelised within one
config either. The parallelism is entirely in running 10,000 independent walks
at once.

Reconstruction does not hand the backtester a clean tick stream, though. Ticks
are claimed through a single global `atomicAdd` on a shared counter, so the write
order reflects whichever warp happened to finish first, not chronological order
within a symbol. `TickCompactor` re-sorts the claimed ticks by symbol using the
same sort, gather, run-length-encode, and scan sequence as `SymbolCompactor`.

The strategy itself is deliberately simple, since it was not the focus of the
project. It buys a fixed size when the spread narrows below a config's threshold
and nothing is held, and sells once the spread widens back past it. The spread
is measured in basis points rather than raw cents, since a one-cent spread means
something very different on a \$5 stock than on a \$500 one.

## Challenges

The main constraint was shared memory. The per-thread price-level array started
at 16 entries (an educated guess), which failed on a handful of heavily traded
symbols once tested against real data. Raising it to 64 fixed most of those but
was still not enough, and pushing further ran straight into the GPU's limit of
49,152 bytes of shared memory per block. At 96 the kernel failed to link. The
real ceiling on this hardware works out to around 94 price levels per thread.

Memory for the tick output was the other problem. The first design allocated one
tick per message, but `OrderBookTick` is a large struct, and at full-day scale
one tick for each of ~305 million messages came to roughly 27 GB for that one
array. The redesign only claims a slot, through the atomic counter above, when a
tick actually differs from the last one written. That cut the
number of ticks written substantially.

## Limitations

One symbol out of ~9,000 in the test file still produces a small number of
reconstruction failures (99 out of 305,105,310 messages, all in what appears to
be a single very liquid name), even at the shared memory ceiling.

There is also some deliberate over-allocation. `SymbolCompactor`'s offset tables
are sized to the full message count even though they only need one entry per
unique symbol, which can cost several GB on a full run. The unique-symbol count
is not known until after the run-length-encode pass, but CUB still needs output
pointers to write into, so the space has to be allocated up front. `ticks_` is
over-allocated for the same reason: the number of ticks written is not known
until reconstruction finishes. Finally, the GPU cloud instance does not allow
Nsight Compute (`ncu`), which is common on rented containers because of driver
security restrictions, so there is no occupancy analysis; only Nsight Systems
profiles.

## Future work

**An asynchronous pipeline.** Right now reading the file, copying the decoded
messages to the device, and reconstruction all happen one after another, and the
file is read twice before the GPU does anything. The GPU sits idle while the
reader runs, and the reader sits idle once the GPU takes over. Breaking the file
into chunks would let the three stages overlap: while reconstruction works on
chunk `N`, a second CUDA stream copies chunk `N+1` to the device, and a separate
CPU thread reads chunk `N+2`.

**Reclaiming tombstones.** Deleted slots in the hash table never return to the
empty state, so a long enough run degrades every probe towards a full scan of
the table once no truly empty slot remains. The current workaround is oversizing
the table. Periodic compaction would let slots be reclaimed properly.

**Nsight Compute.** Occupancy numbers need a host that allows access to the
performance counters, which a rented container generally will not. This will
have to wait until I get my own NVIDIA GPU.

Full code, build instructions, and the Nsight Systems profiles are in the
[repository](https://github.com/MadhavMenon10/CUDA-Orderbook).
