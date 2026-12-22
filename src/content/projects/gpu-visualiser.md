---
title: "GPU Visualiser"
description: "An interactive, zoomable floorplan of eight GPU dies from NVIDIA, AMD, and Intel, where every block is documented from the vendor's own architecture whitepaper."
summary: "Zoomable floorplans of GPU dies, documented from vendor whitepapers."
result: "Eight dies from NVIDIA, AMD and Intel."
tags: ["TypeScript", "React", "D3"]
github: "https://github.com/MadhavMenon10/GPU-Visualiser"
link: "https://madhavmenon10.github.io/gpu-visualiser/"
linkLabel: "Live"
image: "/projects/gpu-visualiser.png"
imageAlt: "GPU die diagram showing GPCs, streaming multiprocessors, L2 cache, and memory controllers"
imageFit: "contain"
order: 3
draft: false
---

A tool to visualise GPU architectures. Each supported GPU is drawn as a floorplan
of its die, from the top-level compute partitions down to the individual
streaming multiprocessors, and every block can be hovered or clicked to read what
it does, its specifications, where it sits in the execution pipeline, and how it
shows up when you program against it.

Whitepaper block diagrams tend to show either the whole die or a single SM, but
rarely both at once. Here we can start at the full die and zoom continuously
into a GPC, then a TPC, then an SM, without losing track of where we are.

![Die overview of the NVIDIA H100, with the legend mapping colours to block types](/projects/gpu-visualiser/h100-overview.png)

## Supported GPUs

- **NVIDIA:** H100 SXM5 (Hopper), A100 SXM4 80GB (Ampere), GeForce RTX 4090 (Ada
  Lovelace), GeForce RTX 3090 (Ampere GA10x), V100 SXM2 (Volta)
- **AMD:** Radeon RX 7900 XTX (RDNA 3), Instinct MI300X (CDNA 3)
- **Intel:** Arc A770 16GB (Xe-HPG, Alchemist)

Every floorplan is built from the vendor's own published architecture
whitepaper or ISA documentation. Die area, transistor counts, and clock speeds
that a whitepaper does not state are taken from the TechPowerUp GPU Database.
Each GPU's sources are cited in the repository.

## Using it

Drag to pan, scroll to zoom, hover to read a block, and click to pin it. `F`
fits the die back to the screen and `Esc` clears the selection. A status bar
along the bottom shows the path to whatever is under the cursor, for example
`GH100 › GPC3 › tpc4 › SM`, so we always know how deep into the hierarchy we are.

The detail panel on the right has four sections for every documented block:

- **Function:** what the block is and what it does
- **Specifications:** a table of the numbers that matter for that block
- **Pipeline position:** where the block sits in the flow of work, e.g. the
  GigaThread Engine balances work across GPCs, and a per-GPC distributor then
  assigns thread blocks to individual SMs
- **Programming model:** how the block shows up in CUDA, HIP, or the relevant
  API, where that applies

![The GigaThread Engine on the RTX 4090, pinned with its documentation open](/projects/gpu-visualiser/rtx4090-component.png)

## Fused-off units

Blocks drawn with hatching are fused off, i.e. permanently disabled at the
factory by blowing tiny on-chip fuses. Flaws are inevitable when manufacturing
a die this large, so vendors sell parts with the defective region switched off
rather than scrapping the silicon. This is why a shipping part often has fewer
active cores than the full die: the RTX 4090 has 128 of AD102's 144 SMs active,
across 11 of 12 GPCs, and the H100 SXM5 ships with 132 of 144 SMs and 5 of its 6
HBM3 stacks.

The vendors do not publish which positions are fused on a given part, since it
varies from die to die. Thus, the hatched positions in the floorplans are
representative rather than exact, and the documentation says so wherever this
applies.

## How it is built

The app is Vite, React, and TypeScript. The die is drawn as SVG rather than on a
canvas, so every block is its own element that can take hover and click events
directly, and the zoom and pan come from `d3-zoom`.

Each GPU is a single file that exports a `Gpu` object: its vendor, die,
architecture, ISA, and process node, a `docs` map from a key to the
documentation shown in the panel, and a `floorplan()` function that returns a
tree of `Block` nodes. A block has a position, a size, a `kind` (compute,
cache, memory PHY, interconnect, front end, fixed function), optional children,
and optionally a `disabled` flag for fused-off units. A handful of layout helpers
(`tile`, `vstack`, `hstack`) place repeated children inside a parent, so for
example a GPC is nine TPCs tiled in a 3 by 3 grid, and a TPC is two SMs side by
side. Since the floorplan is a tree, adding a GPU is mostly a matter of
describing its hierarchy and writing its documentation.

Two problems came up with rendering:

**Labels at every zoom level.** A die has thousands of blocks, and labelling all
of them at once is unreadable. Each label's font size is computed from its
block's width and height, and a label is only drawn once it would be at least 6
pixels tall on screen. The zoom factor used for this is quantised to steps of
2^(1/3), so the tree of blocks only re-renders when the zoom crosses a
threshold rather than on every scroll event.

**Fitting the die on load.** The SVG can measure zero before the layout settles,
and on a narrow viewport the middle column collapses entirely. Fitting to that
size gives a negative scale, which mirrors the die off screen and leaves a blank
canvas. The fit is skipped while there is no usable size, and a `ResizeObserver`
fits the die as soon as the SVG gets one.

## Contributing

New GPUs and corrections to the existing data are both welcome. The steps for
adding a GPU, and the citation requirements, are in the repository's
`CONTRIBUTING.md`.

Live at
[madhavmenon10.github.io/gpu-visualiser](https://madhavmenon10.github.io/gpu-visualiser/),
with full source in the
[repository](https://github.com/MadhavMenon10/GPU-Visualiser).
