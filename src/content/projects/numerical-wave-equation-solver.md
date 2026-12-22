---
title: "Numerical Wave Equation Solver"
description: "A C++ solver for the 1+1D scalar wave equation with second- and fourth-order finite-difference stencils and RK4 time stepping, verified against the exact solution."
summary: "C++ solver for the 1+1D scalar wave equation with finite-difference stencils and RK4."
result: "Verified against the exact solution."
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

The scalar field $\Phi(t, x)$ satisfies $\Box \Phi = 0$. In 1+1 dimensions with
the Minkowski metric $\eta_{\mu\nu} = \mathrm{diag}(-1, 1)$ and $c = 1$, this
reads

$$
\Box \Phi = -\partial_t^2 \Phi + \partial_x^2 \Phi = 0.
$$

Introducing the scalar's momentum $\Pi = -\partial_t \Phi$, we see that
$-\partial_t^2 \Phi = \partial_t \Pi$, which reduces the equation to a system that
is first order in time:

$$
\partial_t \Phi = -\Pi, \qquad \partial_t \Pi = -\partial_x^2 \Phi.
$$

The domain is $x \in [0, 20)$ with periodic boundary conditions, and the initial
data is a Gaussian centred in the domain with zero initial velocity,

$$
\Phi(0, x) = e^{-(x - 10)^2}, \qquad \partial_t \Phi(0, x) = 0.
$$

## The exact solution

Before doing anything numerical, it is prudent to obtain the analytical
solution. For the initial value problem $\partial_t^2 \Phi = c^2 \partial_x^2 \Phi$
with $\Phi(0, x) = \varphi(x)$ and $\partial_t \Phi(0, x) = \psi(x)$, d'Alembert's
formula gives

$$
\Phi(t, x) = \frac{1}{2}\left[\varphi(x + ct) + \varphi(x - ct)\right]
+ \frac{1}{2c} \int_{x - ct}^{x + ct} \psi(s)\, ds.
$$

Here $c = 1$, $\varphi(x) = e^{-(x-10)^2}$ and $\psi = 0$, so the integral
vanishes and

$$
\Phi(t, x) = \frac{1}{2}\left[e^{-(x + t - 10)^2} + e^{-(x - t - 10)^2}\right].
$$

This is the solution on the whole real line. We account for the periodic
boundary, with $L = 20$, by summing over periodic images of each travelling
pulse:

$$
\Phi(t, x) = \frac{1}{2} \sum_{k \in \mathbb{Z}} \left[\varphi(x + t + kL) + \varphi(x - t + kL)\right].
$$

Since the Gaussian decays fast, it is sufficient to sum over $|k| \leq 10$. From
the form of this solution, the initial pulse splits into two pulses of height
$\tfrac{1}{2}$ travelling in opposite directions at speed $c = 1$, which meet at
$x = 0$ when $t = 10$ and recombine into the original pulse at $x = 10$ when
$t = 20$. This is the solution every numerical result is compared against.

## Method

### Finite-difference stencils

$\Phi$ is only stored at grid points spaced $h = \Delta x$ apart, so
$\partial_x^2 \Phi$ has to be approximated from neighbouring values. Taylor
expanding about a grid point,

$$
\Phi(t, x \pm h) = \sum_{n=0}^{\infty} \frac{(\pm h)^n}{n!}\, \partial_x^n \Phi(t, x).
$$

Adding the two expansions, the odd powers cancel:

$$
\Phi(t, x + h) + \Phi(t, x - h) = 2 \sum_{n=0}^{\infty} \frac{h^{2n}}{(2n)!}\, \partial_x^{2n} \Phi
= 2\Phi + h^2 \partial_x^2 \Phi + \frac{h^4}{12} \partial_x^4 \Phi + \mathcal{O}(h^6).
$$

Rearranging for $\partial_x^2 \Phi$ gives the second-order stencil,

$$
(\partial_x^2 \Phi)_i = \frac{\Phi_{i+1} - 2\Phi_i + \Phi_{i-1}}{h^2} + \mathcal{O}(h^2),
$$

with leading error $\frac{h^2}{12} \partial_x^4 \Phi$. To obtain a fourth-order
stencil we have to cancel this term. Writing the same expansion for $2h$,

$$
\Phi(t, x + 2h) + \Phi(t, x - 2h) = 2\Phi + 4h^2 \partial_x^2 \Phi + \frac{4h^4}{3} \partial_x^4 \Phi + \mathcal{O}(h^6).
$$

Multiplying the $h$ expansion by 16 and subtracting the $2h$ one removes the
$\partial_x^4 \Phi$ term and leaves $30\Phi + 12h^2 \partial_x^2 \Phi + \mathcal{O}(h^6)$.
Rearranging,

$$
(\partial_x^2 \Phi)_i = \frac{-\Phi_{i+2} + 16\Phi_{i+1} - 30\Phi_i + 16\Phi_{i-1} - \Phi_{i-2}}{12h^2} + \mathcal{O}(h^4).
$$

The grid has $N = L/h$ points with $x_i = ih$ for $i = 0, \dots, N - 1$. The
periodic boundary conditions are simulated by taking every index modulo $N$, so
the left neighbour of $x_0$ is $x_{N-1}$ and the right neighbour of $x_{N-1}$ is
$x_0$.

### Method of lines

The method of lines discretises the PDE in space while leaving time continuous.
Once $\partial_x^2 \Phi$ is replaced by one of the stencils, every grid value
becomes a function of time alone, and the PDE turns into $2N$ coupled ODEs:

$$
\frac{d\Phi_i}{dt} = -\Pi_i, \qquad \frac{d\Pi_i}{dt} = -\left(D^2 \Phi\right)_i,
$$

where $D^2$ denotes the chosen stencil. Collecting the variables into one vector
$u = (\Phi_0, \dots, \Phi_{N-1}, \Pi_0, \dots, \Pi_{N-1})$, we are solving
$\frac{du}{dt} = F(u)$.

### Fourth-order Runge-Kutta

We integrate $\frac{du}{dt} = F(u)$ from $t_n$ to $t_{n+1} = t_n + \Delta t$
using the classical RK4 scheme:

$$
\begin{aligned}
k_1 &= F(u_n), \\
k_2 &= F\!\left(u_n + \tfrac{\Delta t}{2} k_1\right), \\
k_3 &= F\!\left(u_n + \tfrac{\Delta t}{2} k_2\right), \\
k_4 &= F\!\left(u_n + \Delta t\, k_3\right), \\
u_{n+1} &= u_n + \frac{\Delta t}{6}\left(k_1 + 2k_2 + 2k_3 + k_4\right).
\end{aligned}
$$

### Implementation

The solver is C++20 and the analysis and plotting are Python. A `Grid` class
stores $L$, $\Delta x$ and $N$, and maps any integer index back into
$[0, N - 1]$, which is how the periodic boundaries are handled. The two stencils
are free functions that fill an output vector with $D^2 \Phi$. A `WaveSolver`
class holds $\Phi$ and $\Pi$, computes the right-hand side, and takes the RK4
steps, with the four stage vectors preallocated once so a step does no
allocation. The driver takes $\Delta x$, $\Delta t$, the stencil order, the final
time and an output interval, and writes $\Phi$ at every grid point as one row per
output time, so we get $\Phi$ as a function of both position and time.

## Evolution

![Φ at t = 0, 1, ..., 20 with the second-order stencil, Δx = 0.1, Δt = 0.05](/projects/numerical-wave-equation-solver/snapshots_order2.png)

With $\Delta x = 0.1$ and $\Delta t = 0.05$, the pulse splits into two pulses of
height $\tfrac{1}{2}$, they wrap around through the periodic boundary, meet at
$x = 0$ at $t = 10$, and recombine into the original Gaussian at $t = 20$. At
this resolution you cannot tell the numerical and exact curves apart by eye for
either stencil.

## Stability

RK4 only works if the time step is small enough compared to the grid spacing.
We quantify this with the Courant number,

$$
\lambda = \frac{\Delta t}{\Delta x}.
$$

The Courant-Friedrichs-Lewy (CFL) condition says that $\lambda$ has to stay below
some limit that depends on the scheme. This is necessary for stability but not
sufficient.

Out of curiosity, I wanted to determine these limits. I ran the system to
$t = 100$ at $\Delta x = 0.1$ for $\lambda$ from 0.20 to 2.00 in steps of 0.05,
and counted a run as unstable if $\max |\Phi|$ went above 10. The exact solution
is bounded above by 1, so if we reach 10 the integration is definitely blowing
up.

![Largest |Φ| at t ≈ 100 against the Courant number](/projects/numerical-wave-equation-solver/cfl_scan.png)

| Stencil | Largest stable $\lambda$ | Smallest unstable $\lambda$ | Predicted limit |
| --- | ---: | ---: | ---: |
| Second order | 1.40 | 1.45 | $\sqrt{2} \approx 1.414$ |
| Fourth order | 1.20 | 1.25 | $\sqrt{3/2} \approx 1.225$ |

The assignment value $\lambda = \frac{0.05}{0.1} = 0.5$ is well inside the stable
range for both stencils.

## Convergence

A numerical solution $\Phi^h$ converges if it gets closer and closer to the true
solution as we increase the resolution, i.e. $\Phi^h \to \Phi$ as $h \to 0$. For
a scheme of order $p$, the error terms of lower order than $h^p$ cancel, so

$$
\Phi^h(t, x) = \Phi(t, x) + C(t, x)\, h^p + \mathcal{O}(h^{p+1}),
$$

where $C(t, x)$ does not depend on $h$. Thus, halving $h$ should drop the error
by a factor of $2^p$. To test this I ran both stencils at
$\Delta x = 0.2, 0.1, 0.05, 0.025$ with $\lambda = 0.5$ held fixed, and measured
the error against the exact solution with the discrete $L^2$ norm,

$$
\lVert \Phi^h - \Phi \rVert_2 = \sqrt{\Delta x \sum_{i=0}^{N-1} \left[\Phi^h(t, x_i) - \Phi(t, x_i)\right]^2}.
$$

![L² error at t = 5 against Δx at fixed λ = 0.5](/projects/numerical-wave-equation-solver/convergence.png)

| $\Delta x$ | Second order | Fourth order |
| ---: | ---: | ---: |
| 0.2 | $2.549 \times 10^{-2}$ | $1.138 \times 10^{-3}$ |
| 0.1 | $6.386 \times 10^{-3}$ | $7.322 \times 10^{-5}$ |
| 0.05 | $1.597 \times 10^{-3}$ | $4.610 \times 10^{-6}$ |
| 0.025 | $3.992 \times 10^{-4}$ | $2.886 \times 10^{-7}$ |

At $t = 5$ the fitted slopes are 2.00 and 3.98, which agree with the orders of
the two stencils.

### Why not measure at t = 20?

At the end of the run the fitted slopes come out as 3.90 and 5.60, which are too
high. To see why, consider a single Fourier mode of the solution,
$\Phi = A(t) \cos\!\big(\kappa(x - 10)\big)$. Plugging it into
$\partial_t^2 \Phi = \partial_x^2 \Phi$, the cosine cancels from both sides and
we are left with

$$
A''(t) = -\kappa^2 A(t).
$$

Now we plug the same mode into the stencils. Using
$\cos(a + b) + \cos(a - b) = 2\cos a \cos b$ and expanding $\cos(\kappa h)$ for
small $\kappa h$,

$$
\begin{aligned}
\text{second order:}\quad & \frac{2\cos(\kappa h) - 2}{h^2} = -\kappa^2\left(1 - \frac{\kappa^2 h^2}{12} + \dots\right), \\
\text{fourth order:}\quad & \frac{-2\cos(2\kappa h) + 32\cos(\kappa h) - 30}{12h^2} = -\kappa^2\left(1 - \frac{\kappa^4 h^4}{90} + \dots\right).
\end{aligned}
$$

In both cases we get the same mode back, but multiplied by a number slightly
smaller than $\kappa^2$. Calling this number $\omega_h^2$, the same argument
gives $A'' = -\omega_h^2 A$, so numerically the mode oscillates as
$\cos(\omega_h t)$. Taking the square root with $\sqrt{1 - u} \approx 1 - \frac{u}{2}$,

$$
\omega_h \approx \kappa\left(1 - \frac{\kappa^2 h^2}{24}\right) \;\text{(second order)}, \qquad
\omega_h \approx \kappa\left(1 - \frac{\kappa^4 h^4}{180}\right) \;\text{(fourth order)}.
$$

Since $\omega_h$ is slightly smaller than $\kappa$, the numerical wave is a little
too slow, and after time $t$ it lags behind by a small phase
$\varepsilon = (\kappa - \omega_h)\, t$:

$$
\varepsilon = \frac{\kappa^3 t}{24} h^2 \;\text{(second order)}, \qquad
\varepsilon = \frac{\kappa^5 t}{180} h^4 \;\text{(fourth order)},
$$

so $\varepsilon \propto h^p$ for the stencil of order $p$. The error this causes is

$$
\cos(\kappa t - \varepsilon) - \cos(\kappa t) \approx \varepsilon \sin(\kappa t) - \tfrac{1}{2} \varepsilon^2 \cos(\kappa t).
$$

At $t = 20$ we have $\kappa t = 2\pi m$, so $\sin(\kappa t) = 0$ for every mode at
once. The first term vanishes, and the error is only
$\tfrac{1}{2}\varepsilon^2 \propto h^{2p}$. Thus, the slopes at $t = 20$ reflect
when we measured rather than the order of the stencil.

## Self-convergence

Usually we do not have an exact solution to compare against. The
self-convergence test gets around this by using three resolutions, coarse,
medium and high, with spacings $h_c$, $h_m$ and $h_h$. Writing the error
expansion for each one and subtracting, the unknown exact solution drops out:

$$
\Phi^c - \Phi^m = C\left(h_c^p - h_m^p\right), \qquad
\Phi^m - \Phi^h = C\left(h_m^p - h_h^p\right).
$$

So the two differences are proportional to each other, with convergence factor

$$
Q_p = \frac{\Phi^c - \Phi^m}{\Phi^m - \Phi^h} = \frac{h_c^p - h_m^p}{h_m^p - h_h^p}.
$$

I used $h_c = 0.1$, $h_m = 0.05$ and $h_h = 0.025$ with $\lambda = 0.5$. Halving
the spacing each time gives $Q_p = 2^p$, so we expect $Q_2 = 4$ and $Q_4 = 16$.
Halving also means every coarse grid point is also a point on the finer grids,
so no interpolation is required. Point by point, $\Phi^c - \Phi^m$ sits right on
top of $Q_p(\Phi^m - \Phi^h)$ for both stencils, and the ratio of the $L^2$ norms
of the two differences should equal $Q_p$ at all times.

![Convergence factor against time, with Q₂ = 4 and Q₄ = 16 marked](/projects/numerical-wave-equation-solver/self_convergence_factor.png)

| $t$ | Second order ($Q_2 = 4$) | Fourth order ($Q_4 = 16$) |
| ---: | ---: | ---: |
| 2.5 | 4.000 | 15.878 |
| 5.0 | 4.000 | 15.878 |
| 7.5 | 3.999 | 15.878 |
| 20.0 | 15.712 | 41.509 |

The fourth-order factor of 15.88 works out to an order of
$\log_2 15.88 = 3.99$. The small gap from 16 comes from the higher-order terms
dropped from the error expansion, and the spikes at $t = 10$ and $t = 20$ are the
same phase-error cancellation as above. These orders agree with the ones from
the exact solution, which tells us we have self-convergence.

## Accuracy

The relative error at the end of the run, $t = 20$, is

$$
\epsilon = \frac{\lVert \Phi^h - \Phi \rVert_2}{\lVert \Phi \rVert_2}.
$$

For the assignment run with $\Delta x = 0.1$ and $\Delta t = 0.05$,

$$
\epsilon = 3.48 \times 10^{-3} \;\text{(second order)}, \qquad
\epsilon = 5.94 \times 10^{-6} \;\text{(fourth order)},
$$

so the fourth-order stencil is about 600 times more accurate at the same
resolution.

## Possible extensions

Every grid point's right-hand side is independent of every other's within an RK4
stage, so the whole update could run on the GPU. This would not help much in
1+1 dimensions, since $N$ is relatively small, but in 3+1 dimensions the number
of grid points grows as $N^3$, so we could see real savings.

## Using it

Builds with CMake 3.15+ and a C++20 compiler. The driver takes six arguments,
the grid spacing, time step, stencil order (2 or 4), final time, snapshot
interval and output path, e.g.

```
./build/wave_solver 0.1 0.05 2 20 0.05 data/run.csv
```

Python scripts (NumPy, Matplotlib, Pillow) produce the figures, the stability
scan, the convergence studies and an animation of the evolution.

Full code, figures, and the complete write-up (`writeup.pdf`) are in the
[repository](https://github.com/MadhavMenon10/numrel-wave-evolution).
