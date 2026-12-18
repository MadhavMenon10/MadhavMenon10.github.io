---
title: "Numerical Wave Equation Solver"
description: "A C++ solver for the 1+1D scalar wave equation with second- and fourth-order finite-difference stencils and RK4 time stepping, verified against the exact solution."
tags: ["C++", "Python", "CMake"]
github: "https://github.com/MadhavMenon10/numrel-wave-evolution"
image: "/projects/numerical-wave-equation-solver.png"
imageAlt: "Numerical and exact solutions of a split Gaussian pulse under the second-order stencil at t = 5.8"
imageFit: "contain"
order: 0
draft: false
---

A solver for the scalar wave equation in one spatial dimension, written as an
introductory assignment for the Witek Gravity Group. It evolves a Gaussian pulse
on a periodic domain, which splits into two half-amplitude pulses travelling in
opposite directions, and compares the result against the exact solution.

## The problem

The scalar field `Φ(t, x)` satisfies `□Φ = 0`. In 1+1 dimensions with the
Minkowski metric `η = diag(−1, 1)` and `c = 1`, this reads

```
−∂ₜ²Φ + ∂ₓ²Φ = 0
```

Introducing the scalar's momentum `Π = −∂ₜΦ` reduces this to a system that is
first order in time:

```
∂ₜΦ = −Π
∂ₜΠ = −∂ₓ²Φ
```

The domain is `x ∈ [0, 20)` with periodic boundary conditions, and the initial
data is a Gaussian centred in the domain with zero initial velocity,
`Φ(0, x) = exp(−(x − 10)²)` and `∂ₜΦ(0, x) = 0`.

Before doing anything numerical, it is prudent to obtain the analytical
solution. d'Alembert's formula gives the solution on the whole real line as two
copies of the initial pulse, each of half the height, moving in opposite
directions at speed `c = 1`. We account for the periodic boundary by summing over
periodic images of each travelling pulse, shifted by multiples of `L = 20`. Since
the Gaussian decays fast, summing over `|k| ≤ 10` images is sufficient. From the
form of this solution we expect the two pulses to wrap around, meet at `x = 0`
when `t = 10`, and recombine into the original pulse at `x = 10` when `t = 20`.
This is the exact solution every numerical result is compared against.

## Method

**Finite-difference stencils.** `Φ` is only stored at grid points spaced
`h = Δx` apart, so `∂ₓ²Φ` has to be approximated from neighbouring values. Taylor
expanding `Φ(x + h)` and `Φ(x − h)` and adding them, the odd powers cancel,
which leaves the familiar second-order stencil

```
(∂ₓ²Φ)ᵢ ≈ (Φᵢ₊₁ − 2Φᵢ + Φᵢ₋₁) / h²
```

with leading error `(h²/12) ∂ₓ⁴Φ`. To get a fourth-order stencil we have to
cancel that term. Writing the same expansion for both `h` and `2h`, multiplying
the first by 16 and subtracting the second gives

```
(∂ₓ²Φ)ᵢ ≈ (−Φᵢ₊₂ + 16Φᵢ₊₁ − 30Φᵢ + 16Φᵢ₋₁ − Φᵢ₋₂) / 12h²
```

The periodic boundary is handled by taking every index modulo `N`, so the left
neighbour of `x₀` is `x_{N−1}` and the right neighbour of `x_{N−1}` is `x₀`.

**Method of lines.** The method of lines discretises the PDE in space while
leaving time continuous. Once `∂ₓ²Φ` is replaced by a stencil, every grid value
becomes a function of time alone, and the system turns into `2N` coupled ODEs
`du/dt = F(u)` for the vector `u = (Φ₀, ..., Φ_{N−1}, Π₀, ..., Π_{N−1})`. These are
integrated with the classical fourth-order Runge-Kutta scheme.

**Implementation.** The solver is C++20 and the analysis and plotting are
Python. A `Grid` class stores `L`, `Δx`, and `N` and maps any integer index back
into `[0, N − 1]`, which is how the periodic boundaries are handled. The two
stencils are free functions that fill an output vector with the stencil
applied to `Φ`. A `WaveSolver` class holds `Φ` and `Π`, computes the right-hand
side, and takes the RK4 steps, with the four stage vectors preallocated once so
a step does no allocation. The driver takes `Δx`, `Δt`, the stencil order, the
final time, and an output interval, and writes `Φ` at every grid point as one
row per output time.

## Evolution

![Φ at t = 0, 1, ..., 20 with the second-order stencil, Δx = 0.1, Δt = 0.05](/projects/numerical-wave-equation-solver/snapshots_order2.png)

With `Δx = 0.1` and `Δt = 0.05`, the pulse splits into two pulses of height ½,
they wrap around through the periodic boundary, meet at `x = 0` at `t = 10`, and
recombine into the original Gaussian at `t = 20`. At this resolution you cannot
tell the numerical and exact curves apart by eye for either stencil.

## Stability

Explicit time integration only works if the time step is small enough compared
to the grid spacing. We quantify this with the Courant number `λ = Δt/Δx`. The
Courant-Friedrichs-Lewy (CFL) condition says that `λ` has to stay below some
limit that depends on the scheme. This is necessary for stability but not
sufficient.

Out of curiosity, I wanted to determine these limits. I ran the system to
`t = 100` at `Δx = 0.1` for `λ` from 0.20 to 2.00 in steps of 0.05, and counted a
run as unstable if `max |Φ|` went above 10. The exact solution is bounded above
by 1, so if we reach 10 the integration is definitely blowing up.

![Largest |Φ| at t ≈ 100 against the Courant number](/projects/numerical-wave-equation-solver/cfl_scan.png)

| Stencil | Largest stable λ | Smallest unstable λ | Predicted limit |
| --- | ---: | ---: | ---: |
| Second order | 1.40 | 1.45 | √2 ≈ 1.414 |
| Fourth order | 1.20 | 1.25 | √(3/2) ≈ 1.225 |

The assignment value `λ = 0.5` is well inside the stable range for both stencils.

## Convergence

A numerical solution converges if it gets closer and closer to the true solution
as the resolution increases. For a scheme of order `p`, the error behaves like
`C(t, x) hᵖ` to leading order, where `C` does not depend on `h`. Thus, halving
`h` should drop the error by a factor of `2ᵖ`. To test this I ran both stencils
at `Δx = 0.2, 0.1, 0.05, 0.025` with `λ = 0.5` held fixed, and measured the error
against the exact solution with the discrete L² norm.

![L² error at t = 5 against Δx at fixed λ = 0.5](/projects/numerical-wave-equation-solver/convergence.png)

| Δx | Second order | Fourth order |
| ---: | ---: | ---: |
| 0.2 | 2.549 × 10⁻² | 1.138 × 10⁻³ |
| 0.1 | 6.386 × 10⁻³ | 7.322 × 10⁻⁵ |
| 0.05 | 1.597 × 10⁻³ | 4.610 × 10⁻⁶ |
| 0.025 | 3.992 × 10⁻⁴ | 2.886 × 10⁻⁷ |

At `t = 5` the fitted slopes are 2.00 and 3.98, which agree with the orders of
the two stencils.

### Why not measure at t = 20?

At the end of the run the fitted slopes come out as 3.90 and 5.60, which are too
high. To see why, consider a single Fourier mode `cos(κ(x − 10))` of the
solution. Plugging it into the wave equation gives an amplitude that oscillates
as `cos(κt)`. Plugging it into the second-order stencil instead, and expanding
`cos(κh)` for small `κh`, gives the same mode back but multiplied by slightly
less than `κ²`. The numerical wave therefore oscillates at a frequency `ω_h`
slightly smaller than `κ`:

```
ω_h ≈ κ(1 − κ²h²/24)     (second order)
ω_h ≈ κ(1 − κ⁴h⁴/180)    (fourth order)
```

In other words, the numerical wave is a little too slow, and after time `t` it
lags by a small phase `ε = (κ − ω_h)t`, which scales as `hᵖ`. The error this
causes is `cos(κt − ε) − cos(κt) ≈ ε sin(κt) − ½ε² cos(κt)`. At `t = 20`,
`κt = 2πm` for every mode at once, so `sin(κt) = 0` and the first term vanishes.
The error is then only `½ε²`, which scales as `h²ᵖ`. Thus, the slopes at `t = 20`
reflect when we measured rather than the order of the stencil.

## Self-convergence

Usually we do not have an exact solution to compare against. The
self-convergence test gets around this with three resolutions, coarse, medium,
and high. Writing the leading-order error for each and subtracting, the unknown
exact solution drops out, and the two differences are proportional with
convergence factor

```
Q_p = (Φ_c − Φ_m) / (Φ_m − Φ_h) = (h_cᵖ − h_mᵖ) / (h_mᵖ − h_hᵖ)
```

I used `h = 0.1, 0.05, 0.025`. Halving the spacing each time gives `Q_p = 2ᵖ`, so
we expect `Q₂ = 4` and `Q₄ = 16`. Halving also means every coarse grid point is
also a point on the finer grids, so no interpolation is required. Point by point,
`Φ_c − Φ_m` sits right on top of `Q_p(Φ_m − Φ_h)` for both stencils.

![Convergence factor against time, with Q₂ = 4 and Q₄ = 16 marked](/projects/numerical-wave-equation-solver/self_convergence_factor.png)

The norm ratio gives 4.00 for the second-order stencil and 15.88 for the
fourth-order one, which works out to an order of `log₂ 15.88 = 3.99`. The small
gap from 16 comes from the higher-order terms dropped from the error expansion.
The spikes at `t = 10` and `t = 20` are the same phase-error cancellation as
above. These orders agree with the ones from the exact solution, which tells us
we have self-convergence.

## Accuracy

The relative L² error at the end of the run, `t = 20`, for the assignment run
with `Δx = 0.1` and `Δt = 0.05`, is

- **Second order:** 3.48 × 10⁻³
- **Fourth order:** 5.94 × 10⁻⁶

so the fourth-order stencil is about 600 times more accurate at the same
resolution.

## Possible extensions

Every grid point's right-hand side is independent of every other's within a
stage, so the whole update could run on the GPU. This would not help much in
1+1 dimensions, since `N` is relatively small, but in 3+1 dimensions the number
of grid points grows as `N³`, so we could see real savings.

## Using it

Builds with CMake 3.15+ and a C++20 compiler. The driver takes six arguments,
the grid spacing, time step, stencil order (2 or 4), final time, snapshot
interval, and output path, e.g.

```
./build/wave_solver 0.1 0.05 2 20 0.05 data/run.csv
```

Python scripts (NumPy, Matplotlib, Pillow) produce the figures, the stability
scan, the convergence studies, and an animation of the evolution.

Full code, figures, and the complete write-up (`writeup.pdf`) are in the
[repository](https://github.com/MadhavMenon10/numrel-wave-evolution).
