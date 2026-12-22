---
title: "GBDT Inference Engine"
description: "A from-scratch CUDA inference engine for XGBoost tree ensembles, and a benchmark suite that measures where GPU inference actually beats a well-tuned CPU baseline."
summary: "From-scratch CUDA inference for XGBoost tree ensembles."
result: "3.9 to 6.8x faster than XGBoost's C API on single samples."
tags: ["CUDA", "C++", "Python"]
github: "https://github.com/MadhavMenon10/gbdt-inference-engine"
image: "/projects/gbdt-inference-engine.png"
imageAlt: "Latency vs batch size for TreeInfer (GPU), XGBoost (CPU), and RAPIDS FIL on a 99-tree ensemble"
imageFit: "contain"
order: 1
draft: false
---

A CUDA inference engine for XGBoost gradient-boosted decision tree ensembles,
built without using any existing tree-inference library, and a benchmark suite
that measures where GPU inference actually beats a well-tuned CPU baseline. The
engine parses XGBoost's serialised JSON model into its own in-memory
representation, flattens every tree into a complete binary array laid out for
the device, traverses the whole ensemble in one kernel, and reports
host-to-device transfer, kernel execution, and device-to-host transfer as three
separate numbers instead of one blended wall-clock figure.

What the project is really after is the measurement rather than the kernel.
Published GPU tree-inference benchmarks usually compare against scikit-learn,
which is not a serious CPU baseline. Here the comparison is XGBoost's own native
C API predict path, run on the same physical machine as the GPU, plus NVIDIA's
RAPIDS Forest Inference Library (FIL) as a third reference point.

## Test setup

Everything was measured on one Runpod pod: an RTX 4090 (128 SMs, 24 GB GDDR6X,
72 MB L2) alongside a 16-core Ryzen 9 7950X with 61 GB of memory. The GPU kernel
and the CPU baseline share a machine, a memory subsystem, and a thermal envelope,
because timing GPU latency on a rented instance and CPU latency on a laptop would
have made the whole crossover claim meaningless. The 7950X is a strong baseline
in its own right, since XGBoost's OpenMP predict path uses all 16 Zen 4 cores by
default.

All three benchmarks (`gpu_bench`, `cpu_bench`, `fil_bench.py`) share the same
setup:

- **Models.** One XGBoost `multi:softmax` classifier with 3 classes and
  `max_depth=6`, trained for 333 boosting rounds on 9 features derived from a
  simulated geometric Brownian motion price path (rolling log return, realised
  volatility, and momentum at windows of 5, 10, and 20). The booster is sliced by
  boosting round into ten ensembles of 99, 201, 300, ..., 999 trees.
- **Batch sizes.** 1, 2, 4, 8, 16, 32, 64, 100, 200, 400, 800, 1600, 3200, 6400,
  10000.
- **Trials.** 50 per (ensemble, batch) point, with the batch drawn once from a
  15,000-row sample pool and held fixed across all 50 trials, so the repeats
  measure timing noise rather than input variation.
- **Warm-up.** One throwaway kernel launch before the first sweep, so CUDA
  context initialisation does not land inside any reported number.

Two consequences of the hardware carry through everything below. At batch 1
against the largest ensemble, the kernel launches 999 threads in 4 blocks of 256,
which occupies about 3% of the 4090's SMs, so the small-batch regime is nowhere
near using the machine. And the largest tree buffer is 1.52 MB against 72 MB of
L2, so every ensemble sits entirely in cache.

## The crossover point

**There is no crossover in the tested range. The GPU is already ahead at batch
size 1, against both baselines, for every one of the ten ensemble sizes.**

At a batch of a single sample, median end-to-end GPU latency sits at 0.023 to
0.024 ms and barely moves from 99 trees to 999. XGBoost's native predict path on
the same machine ranges from 0.090 ms to 0.160 ms, a 3.9x to 6.8x speedup.

| Trees | GPU (ms) | XGBoost CPU (ms) | Speedup | GPU p99 (ms) | CPU p99 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 99 | 0.0230 | 0.0900 | 3.91x | 0.0240 | 0.1357 |
| 300 | 0.0229 | 0.0926 | 4.04x | 0.0239 | 0.1606 |
| 501 | 0.0230 | 0.1329 | 5.77x | 0.0261 | 0.2523 |
| 699 | 0.0236 | 0.1437 | 6.09x | 0.0297 | 0.5449 |
| 900 | 0.0237 | 0.1603 | 6.76x | 0.0296 | 0.3396 |
| 999 | 0.0241 | 0.1362 | 5.65x | 0.0257 | 0.3735 |

The tails are the more interesting half of that table. GPU p99 stays within
about 30% of GPU median, while CPU p99 runs two to four times CPU median and gets
worse as the ensemble grows. A crossover found only in the medians would be a
weak finding, since a median can hide a tail bad enough to rule an approach out
for latency-sensitive serving. Re-running the whole analysis at p99 moves
nothing.

![GPU vs CPU latency across batch sizes](/projects/gbdt-inference-engine/gpu_vs_cpu_latency.png)

## Why the GPU wins at batch 1

Every GPU stage has a fixed floor that a single sample never comes close to
touching, and that floor is smaller than what XGBoost spends per call. At 999
trees and batch 1, the median breakdown is:

| Stage | Median (ms) | Share | Bytes moved |
| --- | ---: | ---: | ---: |
| Host to device | 0.0046 | 19% | 36 |
| Kernel | 0.0062 | 26% | |
| Device to host | 0.0129 | 54% | 3,996 |
| **Total** | **0.0241** | | |

Thirty-six bytes take 4.6 µs to move, which is pure fixed cost, since the same
transfer at batch 10,000 moves ten thousand times the data in only ten times the
wall clock. The kernel holds between 6.1 and 7.2 µs from batch 1 all the way to
batch 16 for every ensemble size, and almost none of that is arithmetic. It is
launch and scheduling cost that an empty kernel would pay too.

The thread mapping matters here. Each thread handles one `(sample, tree)` pair,
and `tree_idx` is the fast-varying half of the global id:

```
tree_idx   = global_id % num_trees;
sample_idx = global_id / num_trees;
```

Thus, 32 consecutive threads in a warp traverse 32 different trees against the
same sample, and a batch of one against a 999-tree ensemble still launches 999
threads. The alternative mapping would put 32 samples against the same tree,
which at batch 1 leaves 31 of 32 lanes idle in exactly the regime the benchmark
exists to characterise.

## Where it stops winning

Running the sweep out to 10,000 samples flips the result for nine of the ten
ensembles. XGBoost overtakes the GPU at a batch of 1600 for most ensemble sizes
(800 at 600 trees, 3200 at 201 trees), and never within the tested range for the
99-tree ensemble.

The mechanism is the shape of the output rather than the traversal. The kernel
writes one float per `(sample, tree)` pair and leaves the summation across trees
to the host, so the device-to-host payload is `batch × num_trees × 4` bytes while
host-to-device is only `batch × num_features × 4`. At 999 trees and 9 features
that is a 111 to 1 asymmetry: batch 10,000 sends 360 KB to the device and drags
39.96 MB back. By that point the copy back is 87% of everything the GPU path does,
and the kernel itself is 2.37 ms of an 18.66 ms total.

![Speedup over XGBoost as a function of ensemble size](/projects/gbdt-inference-engine/speedup_vs_ensemble_size.png)

There is a sharp drop in that plot between 801 and 900 trees that the growing
payload alone does not explain. Effective device-to-host throughput holds at 5.5
to 6.0 GB/s up to 32 MB, then falls to about 2.4 GB/s at 36 MB and 40 MB, and it
is stable rather than noisy across all 50 trials. Nsight Systems shows the actual
DMA for the 39.96 MB copy taking only 3.09 ms, so the extra time is spent on the
host around the copy, not on the wire. The likely cause is that the destination
`std::vector` is freshly allocated every trial, and glibc serves allocations
above 32 MB with `mmap`, handing back untouched pages that have to be faulted in
during the copy. That would put the cliff exactly where it is, but I have not
isolated it with an experiment, so it stays a hypothesis.

## Nsight Systems

A separate `ncu_profile` binary runs a single kernel launch against one model at
one batch size, so the profiler sees a clean single-shot trace rather than fifty
interleaved trials. Run under `nsys` across the full batch sweep against the
999-tree model, three things fall out:

- Kernel time is flat from batch 1 to 16 and only starts tracking batch size past
  64, the same floor the CUDA event timings show.
- Device-to-host DMA runs at a flat 12.9 GB/s at every size. This rules out the
  device as the cause of the throughput cliff, and it sits well short of what the
  4090's PCIe link manages with pinned memory.
- `cudaEventCreate` takes 87 to 96 ms in every trace. This is lazy CUDA context
  initialisation, charged to whichever API call touches the driver first, and the
  first `cudaLaunchKernel` in a fresh process costs another 51 to 58 µs. The
  benchmark excludes both with its warm-up, but both are real for a process that
  only ever scores one batch.

## Against RAPIDS FIL

FIL's Python API takes a host array and returns one, so `fil_bench.py` times the
whole `predict` call rather than splitting it into stages. The comparison is
therefore end-to-end call against end-to-end call.

![Three-way latency comparison between this kernel, XGBoost, and FIL](/projects/gbdt-inference-engine/three_way_latency.png)

At batch 1 against 999 trees this kernel comes in at 0.024 ms against FIL's
0.197 ms. FIL overtakes at a batch of 200 for the larger ensembles (800 for the
99-tree one), and by batch 10,000 it is at 0.283 ms against 18.66 ms here, a
factor of 66 in FIL's favour. That gap is not a statement about traversal
quality. FIL reduces across trees on the device and returns one score per class
per sample, so its output payload at 999 trees is 333 times smaller. Almost the
entire large-batch gap is the reduction that I did not implement. FIL's own
`optimize()` call moves its numbers by a few percent at most.

In short: at batch sizes of a few hundred and up, a mature production library
beats this by a wide margin, for a structural reason that is understood and
fixable. Below that, a fairly simple kernel with a good thread mapping is
competitive with it and beats it outright at batch 1.

## Design

**Dense tree layout.** Every tree is expanded into a complete binary array of
`2^(depth+1) - 1` nodes, so the left child of node `i` is at `2i + 1` and the
right at `2i + 2`. No child pointers are stored at all, which leaves a 12-byte
`DenseNode` and eliminates pointer chasing. The cost is wasted space for
unbalanced trees; at depth 6 that is 127 nodes per tree and 1.52 MB for a
999-tree ensemble, small enough that the upload is a one-time cost.

**Keeping the model resident.** The first version of the launch function
re-uploaded the whole ensemble every trial, so `h2d` was almost entirely the cost
of re-sending 1.52 MB of unchanged tree data, and the actual new samples (under
4 KB even at batch 100) were lost inside it. `DeviceModel` flattens every tree
into one contiguous buffer, uploads it once at construction, and times that
separately. Copy and move are both deleted, since a copy would leave two objects
holding the same device pointer and both destructors would try to free it.

**Slicing, not retraining.** Because boosting is additive, slicing one booster
with `booster[0:count]` means the 99-tree ensemble's trees are literally the
first 99 trees of the 999-tree ensemble. Training ten separate models would have
changed the splits, leaf values, and effective depths at every size, mixing the
effect of tree count with ten different model structures. Slicing makes tree
count the only thing that varies.

**The sample pool.** Consecutive rows of a simulated price path are heavily
correlated (one row's 5-step return shares four of its five price points with the
next row's), so a contiguous slice would put a whole batch inside one volatility
regime. Which stretch a batch came from would then silently correlate with its
timing. The pool is drawn by random subsampling across the whole path instead.
The first 20 rows, where the rolling windows produce NaN, are trimmed, so no
uncounted fraction of a batch takes the missing-value branch inside a measurement
meant to isolate batch and ensemble size.

**A geometric batch sweep.** Everything interesting happens at small batch,
where fixed costs dominate and the curve actually bends. Geometric spacing puts
a point at every doubling through that region, while linear spacing with the same
fifteen points would spend nearly all of its resolution on the flat, predictable
high-batch end.

**The CPU baseline.** `cpu_bench` calls XGBoost's C API directly
(`XGDMatrixCreateFromMat` then `XGBoosterPredictFromDMatrix`) rather than going
through Python or scikit-learn. `DMatrix` construction is inside the timed
region, since a real serving path has to build one per request and excluding it
would flatter the CPU.

**CUDA behind a CMake option.** Development happened on an M1 Mac with no CUDA
toolchain, so `enable_language(CUDA)` lives inside `cuda/CMakeLists.txt` and that
subdirectory is only added when `BUILD_CUDA` is on. The parser, the CPU reference
traversal, the XGBoost baseline, and two thirds of the correctness gate all build
and run locally; a rented GPU is only needed for the parts with nowhere else to
run.

**Index types.** Child indices are `uint32_t`, with `UINT32_MAX` as the leaf
sentinel. A complete tree of depth `d` has `2^(d+1) - 1` nodes, so a depth-16
tree would already overflow `uint16_t`, at which point the sentinel stops being
distinguishable from a real index. `uint32_t` leaves roughly 2,000 times the
headroom of a depth-20 tree, which is far deeper than anyone trains a boosted
tree.

C++23 on the host and CUDA C++20 on the device, since `nvcc` on the available
toolkit does not accept C++23 as a CUDA dialect. `nlohmann/json`, `rapidcsv`, and
a CUDA error-checking wrapper are pulled in through CMake `FetchContent`.

## Correctness

`parse_check` gates every timing number. It checks three things against a
held-out test set whose expected margins come from XGBoost's own
`predict(output_margin=True)`:

1. The plain tree traversal against XGBoost's margins, per class, to 1e-4.
2. The dense traversal against the plain one, per tree, to confirm the complete
   binary array preserves every path.
3. The GPU kernel's per-`(sample, tree)` leaf values against the CPU traversal of
   the same tree, to 1e-4.

NaN is deliberately injected into a random subset of the test set's rows and
features to exercise XGBoost's `default_left` semantics, and only ever into test
data.

## Limitations

The GPU path does not sum across trees on the device, so it produces the
per-tree leaf values a prediction is made of rather than a finished prediction.
Every large-batch number carries the cost of that decision. Only the dense
layout was built, so there is no dense-versus-sparse comparison. All models are
depth 6 with 9 features on simulated data, and every ensemble is fully
cache-resident, so none of the results say anything about what happens when an
ensemble stops fitting in L2.

On the methodology side, the C++ benchmarks and the Python FIL benchmark both
seed with 42 but use different RNGs, so they do not draw identical subsets, and
FIL's wall-clock timing around a Python call is a different instrument from the
CUDA events used for this kernel. A C++ FIL benchmark is checked in but disabled:
it compiled and then failed to link against `libnvforest.so`, even though the
symbols are present in the library, so the Python path was used instead. There is
no Nsight Compute capture either, only Nsight Systems.

## Future work

**Reduce across trees on the device.** This is the single highest-value change.
Summing per class inside the kernel would take the output at 999 trees from
`batch × 999` floats down to `batch × 3`, a factor of 333. The interesting part
is what it should *not* change: the batch-1 numbers are bound by launch and
transfer setup rather than by payload size, so they should stay essentially the
same. That is a falsifiable prediction the existing harness can check, and
checking it would confirm that the small-batch and large-batch regimes really are
governed by different costs.

**Lower the fixed floor.** Pinned host memory for the sample and output buffers,
reusing one allocation across trials (which doubles as the direct test of the
page-fault hypothesis above), and CUDA graphs or a persistent kernel to remove
per-launch driver work.

**Fix the timing instrumentation.** The output buffer's `cudaMalloc` sits between
two event records, so about 2.6 µs of the measured 6.2 µs batch-1 kernel time is
actually allocation; Nsight Systems puts the kernel itself at 3.58 µs.

**Broaden the sweep.** A sparse tree layout and deeper trees, which would make
the memory hierarchy matter for the first time; tree depth as a third axis; a
real dataset; and LightGBM ingestion, since everything downstream of the parser
is format independent.

Full write-up, benchmark CSVs, and Nsight Systems traces in the
[repository](https://github.com/MadhavMenon10/gbdt-inference-engine).
