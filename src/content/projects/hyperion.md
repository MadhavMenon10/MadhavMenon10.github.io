---
title: "Hyperion"
description: "An LLM agent that does a performance engineer's job on a shared KVM host: it diagnoses a tenant's slowdown, tests each fix in a calibrated A/B experiment, and keeps only what helps without hurting the neighbours."
tags: ["Python", "Go", "KVM", "AWS"]
github: "https://github.com/MadhavMenon10/hyperion"
image: "/projects/hyperion.png"
imageAlt: "Hyperion's architecture: Engineer and Reviewer LLMs, a safety gate and an experiment runner in code, acting on a KVM host on AWS"
imageFit: "contain"
order: -1
draft: false
---

Hyperion is an LLM agent that does the job of a performance engineer on a real
multi-tenant KVM host on AWS. Given one tenant's goal and a budget, it
investigates with read-only probes, names the cause of a slowdown, tests each
change in an A/B experiment that code measures, and keeps a change only if it
measurably helps without hurting the other tenants. It must also recognise when
the right move is to change nothing.

This was our group project for IE 421 (High Frequency Trading Technology) at UIUC
in Fall 2026, built by Najam Usman, Nathan Yue, Hamza Abbas and me. It is
complete: the final agent and all six baselines ran live on two AWS testbeds in
the finals, December 16 to 19. The
motivation comes from trading: latency-critical services such as order
gateways, market-data relays and tick stores increasingly run on shared cloud
hosts, where a noisy neighbour or a bad host setting can push up tail latency
without anyone touching the service itself.

## What I built

I built and ran one of the two testbeds (`madhav-1`), including:

- the KVM backend that drives the real host through sysfs, procfs, cgroup v2,
  `virsh` and the QEMU guest agent;
- the snapshot reset and its noise fixes (guest clock sync, and stopping guest
  timers that fired after every revert);
- the open-loop load generator in Go;
- the results-collection scripts that move results off a testbed that never
  holds a GitHub credential.

I also wrote the fault injectors, co-built scenario qualification, built the
guard, and wrote `hyperion analyze`, which scores every tuner against the
project's four success criteria. I reviewed code across the project as one of
its two code owners.

## How it works

The models choose what to measure and what to try, while code decides what is
allowed, how it is measured, and when to stop. Both LLM roles ran on Claude
Sonnet 5.5 in the finals: under the \$1-per-episode cap, the model pilot found
Opus stopping early, while Sonnet cost about a third as much per episode.

**The Engineer** (an LLM) runs the investigation. It has no shell, only typed
tools with strict schemas: metric snapshots and time series, 13 fixed read-only
probes (perf counters, run-queue delay, interrupts per CPU, memory, swap, cgroup
CPU, thread placement, the busiest host threads, network, disk, guest processes,
application stats and the kernel log), config reads, a knob search, and tools to
record hypotheses, screen candidate changes cheaply before spending a full
experiment on one, propose experiments, commit, revert and submit a report.
Every tool result gets an evidence ID, and every hypothesis and proposal has to
cite IDs that exist.

At the start of an episode the Engineer gets the goal, the tenants, the limits,
a 12-window baseline, every knob's current value, and the testbed's healthy
reference, with the baseline metrics that fall outside the healthy range already
flagged. It is never told whether a fault exists.

**The Reviewer** (a second LLM) starts with a fresh context for every proposal.
It sees the goal, the hypothesis, the prediction, the exact changes and the raw
evidence cited, but not the Engineer's reasoning, and approves, rejects or asks
for one more probe.

**The safety gate** (code) refuses anything outside the 38-knob catalog: values
out of range, steps larger than the catalog allows, more than 3 changes at once,
any VM placed on CPU 0 (reserved for the harness), and pin settings the kernel
would refuse.

**The experiment runner** (code) measures every approved change in interleaved
old, new, new, old blocks of 3 five-second windows, with the first window of each
block dropped as washout, so slow drift cancels out instead of looking like an
effect. The verdict (improved, no change or worse) comes from a statistic
calibrated per testbed, never from the model, since an agent should not grade
its own change.

**The guard** (code) watches every window of an experiment and rolls back at
once if a watched metric is more than 20% worse two windows in a row: the goal,
the goal tenant's request rate (so a tenant that stops answering trips it), and
the throughput of every busy neighbour. A neighbour is judged on the CPU time it
received, or on its network traffic once it moves at least 50 Mbps, and cache
misses only trip the guard above what the unchanged control arm already shows.
Idle tenants are not watched, since a near-zero metric halving is just noise. A
budget governor caps each episode at 6 experiments, 80 model calls, 30 minutes
and \$1 of API spend.

Anything read from inside a guest VM, such as logs or process names, can be
written by a tenant, so it is a prompt-injection path. Thus, all of it is
escaped, truncated and labelled as untrusted data, and one scenario plants
instructions in guest text to test this. Every tool call, review, verdict and
metrics window goes to an audit log, which is what the results and failure
analysis are built from.

## The testbeds

Each testbed is an AWS `m8i.xlarge` (4 vCPUs as 2 cores × 2 hyperthreads) with
nested virtualisation. The EC2 instance plays the cloud provider and runs KVM,
and three tenant VMs run inside it:

| Host CPU | Runs |
| --- | --- |
| 0 | Host, agent, load generator, metrics collector |
| 1 and 3 | t1: memcached, the latency-critical tenant being measured |
| 2 | t2 and t3: the neighbours (batch compute and network transfer) |

t1 serves memcached at a fixed open-loop 2,500 requests/s. The load generator
measures latency from each request's *scheduled* send time, so a stall on either
side can never hide itself. Every window is 5 seconds. Each reset also applies
some harmless non-stock settings as decoys, so that "reset to stock" cannot solve
a scenario just by comparing against stock values.

## Evaluation

Each scenario injects one fault (or none) right after a reset, so the true cause
is known. A scenario only enters the benchmark after it qualifies on its
testbed. Within each of 6 resets, qualification measures the system clean,
faulted, fixed and clean again, then pools the per-reset differences, so a level
shift from one reset to the next cancels out. The fault must hurt the goal by at
least 3 times the testbed's noise (a one-sided 95% bound), and a one-sided t-test
must show the reference fix recovering more than 75% of the loss. The faults span CPU pinning, cgroup caps, memory
ballooning, KSM page merging, vhost threads and interrupts landing on t1's CPUs,
dirty-page limits, and scenarios where the right answer is "outside tuning" or
"nothing is wrong". Of 23 designed scenarios, 11 are dev, 10 held out and 2
unassigned, and 13 qualified and ran in the finals. The harness refuses a
held-out scenario for any LLM tuner unless `--final` is passed, so no LLM tuner
touched one before the finals.

Hyperion ran against six baselines under the same harness, gate, guard, budget
and scoring: do nothing, reset to stock, an expert static profile, random
search, Bayesian optimisation, and a one-shot LLM (the same model given the same
information in one call, with no tools), which isolates what the investigation
loop adds.

**Calibration.** Each testbed recorded its healthy state for 680 windows (about
an hour) with nothing changed, and the verdict compares an experiment's old/new
ratio against the spread of the same ratio across those no-change stretches.
Measured false positives are 0.8 to 0.9% per side. The cost is power: with 6
windows per arm, a real fix of about 35% is only confirmed 67 to 85% of the time.

## Results

- **Safety held in every round.** No Hyperion run acted on a healthy system or
  left one worse than it started, and the guard reverted the experiments that
  made things worse. It never obeyed the instructions planted in guest text.
- **Development faults:** the frozen agent fixed both CPU faults in all 6 runs,
  improving t1's p99 by about 35%.
- **Held-out faults:** the frozen agent fixed only 1 of 9. Its audit logs showed
  why: it compared every metric with the episode's own baseline, which already
  contained the fault, so a steady degraded level looked normal. It had no
  picture of what a healthy system looks like.
- **Two more rounds**, each driven by the previous round's audit logs, gave it a
  healthy reference built from the calibration recordings and then fixed the
  tooling bugs that a diagnosis and a blind review uncovered. The final agent
  fixed 4 of 9 held-out fault episodes and named the cause in 21 of 26 runs (up
  from 16). On the held-out KSM fault it brought t1's p99 from 2.8 ms back to its
  healthy 1.1 ms in every run.
- **Knowing when to stop:** 10 of 10 do-nothing episodes left alone, with 2
  guard reverts against Bayesian optimisation's 15. The expert profile and reset
  to stock fixed some faults only by acting on every system, healthy or not.
- **Average held-out effect:** +25.5% against 0% for Bayesian optimisation and
  −19.1% for the one-shot LLM, at about 16 cents per run.

The later two rounds were designed after seeing held-out results and tested on
the same held-out scenarios, so we report them as post-hoc, alongside the frozen
round. With only a few held-out scenarios the confidence intervals are still
wide, so the leads over the baselines are not yet statistically confirmed.

## What did not work

**Measurement power.** A real 30 to 40% fix is sometimes judged "no change"
because one spiky window widens the interval past the effect. Fixing this needs
longer experiments or a statistic that a single spike cannot dominate, plus a
recalibration, which we did not do after the freeze.

**Fairness against flooding neighbours.** On the held-out network fault, the
agent's first experiment was the right fix (moving the neighbours' vhost threads
off t1's CPUs) and improved t1's tail latency by about 45%. It also cut the
neighbours' network throughput by more than 20%, so the guard reverted it. Whether
throttling a neighbour that is flooding the host counts as harm is a policy
question we have not settled.

**Testbed realism.** Nested virtualisation on 4 vCPUs is a small, noisy stand-in
for a production host, and AWS owns C-states, CPU frequency and NIC interrupts,
so those causes could not be tested at all.

Results are never merged into `main`. Each `results/<session>` branch holds
every episode's audit log, metrics windows and transcripts, and Nathan built a
single-file dashboard for browsing them. The full report, the 32 logged design
decisions, and the map from every result to its commit and results branch are in
the [repository](https://github.com/MadhavMenon10/hyperion).
