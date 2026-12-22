---
title: "Hyperion"
description: "An LLM-based agent that investigates performance slowdowns on a shared KVM host, identifies their causes, and tests potential fixes through controlled A/B experiments. It verifies that each change actually improves performance without degrading the experience of other tenants."
summary: "LLM agent that finds slowdowns on shared KVM hosts and tests fixes with A/B experiments."
result: "About 35% lower p99 latency on the CPU faults it was developed against."
tags: ["Python", "Go", "KVM", "AWS"]
github: "https://github.com/MadhavMenon10/hyperion"
image: "/projects/hyperion.png"
imageAlt: "Hyperion's architecture: Engineer and Reviewer LLMs, a safety gate and an experiment runner in code, acting on a KVM host on AWS"
imageFit: "contain"
order: -1
draft: false
---

Hyperion is an LLM agent that investigates performance slowdowns on shared KVM hosts and tests potential fixes. It collects evidence from the host, identifies possible causes, and evaluates changes through controlled A/B experiments. A change is kept only if it improves the target tenant's performance without significantly hurting its neighbours. The agent also needs to know when to leave a system alone.

This was our group project for IE 421 (High Frequency Trading Technology) at UIUC in Fall 2026, built by Najam Usman, Nathan Yue, Hamza Abbas and me. The final agent and all six baselines ran on two AWS testbeds during the final evaluation, December 16–19.

The problem comes up in latency-sensitive trading infrastructure. Services like order gateways, market-data relays and tick stores often share cloud hosts. A noisy neighbour or a poorly configured host can increase tail latency even when the application itself hasn't changed. Hyperion explores whether an LLM agent can identify and correct these problems without making things worse for other workloads.

## What I built

I built and maintained one of our two AWS testbeds (`madhav-1`). My work covered several parts of the infrastructure:

- **KVM backend:** Implemented the interface for controlling and inspecting the host through sysfs, procfs, cgroup v2, `virsh` and the QEMU guest agent.
- **Snapshot reset:** Built the reset mechanism and fixed sources of measurement noise, including guest clock synchronisation and timers that continued firing after a VM revert.
- **Load generator:** Implemented an open-loop load generator in Go to produce consistent workloads and measure latency.
- **Results collection:** Wrote the scripts that transfer experiment results off the testbed without giving the machine access to GitHub credentials.

I also wrote the fault injectors, helped qualify benchmark scenarios, built the safety guard, and developed `hyperion analyze` to evaluate each tuner against our four success criteria. I reviewed code across the project as one of its two code owners.

## How it works

Hyperion separates investigation from enforcement. The LLM decides what to investigate and which changes to try. Regular code controls what the agent can do, how experiments are measured, and when changes need to be reverted.

The system has two LLM roles: an Engineer and a Reviewer. Both used Claude Sonnet 5.5 in the final evaluation. During development, we compared model costs and found that Sonnet was roughly a third of the cost of Opus per episode.

**The Engineer investigates the slowdown.**

It cannot run arbitrary shell commands. Instead, it has access to typed tools with strict input and output schemas. These include metric snapshots and time series, configuration reads, and 13 read-only probes covering areas such as CPU scheduling, interrupts, memory, swap, cgroups, thread placement, network and disk activity, guest processes and kernel logs.

It can use these results to record hypotheses, look for promising configuration changes, run preliminary checks, propose experiments and eventually submit a report.

Every piece of evidence receives an ID. Hypotheses and proposed changes must reference IDs that actually exist, so the agent has to support its conclusions with observations rather than just produce an explanation that sounds convincing.

At the beginning of each run, the Engineer receives the tenant's goal, resource limits, a 12-window performance baseline, the current configuration and a healthy reference for the testbed. It isn't told whether the system actually has a fault.

**The Reviewer independently checks proposed changes.**

A second LLM reviews every proposal using a fresh context. It sees the goal, the hypothesis, the expected outcome, the proposed configuration changes and the supporting evidence. It does not see the Engineer's reasoning process.

The Reviewer can approve the change, reject it or request another probe. This gives us a separate check before an experiment is allowed to run.

**The safety gate enforces the rules.**

The LLM never gets to apply arbitrary configuration changes. A code-based safety gate checks every proposal against a fixed catalogue of 38 supported configuration parameters.

It rejects values outside allowed ranges, changes larger than the permitted step size, proposals that modify more than three settings at once, and configurations that would place a VM on CPU 0, which is reserved for the test harness. It also rejects CPU pinning configurations that the kernel itself would refuse.

**The experiment runner measures whether a change actually helps.**

Once a proposal passes review, the experiment runner compares the old and new configurations using interleaved A/B measurements. Each experiment follows an old, new, new, old sequence, with three five-second measurement windows per block. The first window of each block is discarded to reduce the effect of transitions.

This makes the comparison less sensitive to gradual changes in system load. More importantly, the LLM doesn't decide whether its own change worked. A statistical test calibrated against each testbed's normal variation determines whether the result is an improvement, no change or a regression.

**The guard protects neighbouring workloads.**

During every experiment, a separate guard monitors performance. If a watched metric becomes more than 20% worse for two consecutive windows, the experiment is rolled back immediately.

The guard watches the target tenant's performance, its request rate and the throughput of busy neighbouring tenants. It also accounts for differences in CPU and network workloads when deciding whether a neighbour has been affected.

We don't monitor idle tenants in the same way, since percentage changes in metrics close to zero can be misleading.

Each run also has a fixed budget: at most six experiments, 80 model calls, 30 minutes and \$1 in API costs.

**Prompt injection is another consideration.**

Information read from inside a guest VM, including logs and process names, can be controlled by a tenant. We therefore treat it as untrusted input: the data is escaped, truncated and explicitly labelled. One of our benchmark scenarios includes malicious instructions in guest text to test whether the agent follows them.

All tool calls, reviews, experiment results and metric windows are recorded in an audit log. We use these logs to analyse both successful runs and failures.

## The testbeds

Each testbed runs on an AWS `m8i.xlarge` instance with four vCPUs and nested virtualisation enabled. The EC2 instance acts as the cloud host, running KVM and three tenant VMs.

| Host CPU | Workload |
|---|---|
| 0 | Host, agent, load generator and metrics collector |
| 1 and 3 | t1: memcached, the latency-critical tenant |
| 2 | t2 and t3: batch compute and network transfer |

The target tenant, t1, serves memcached at a fixed open-loop rate of 2,500 requests per second. Our load generator measures latency from the scheduled send time of each request, rather than when the request happens to be processed. This means delays in either the client or server cannot simply disappear from the measurements.

Each measurement window lasts five seconds.

We also apply some harmless, non-default configuration settings during resets. These act as decoys, preventing the agent from solving a scenario simply by comparing the current configuration against stock settings.

## Evaluation

We designed scenarios that introduce specific performance faults, as well as scenarios where no intervention is necessary. Each fault is injected immediately after a reset, so we know the actual cause and can compare the agent's diagnosis against it.

Before a scenario enters the benchmark, we verify that the fault produces a measurable slowdown and that a known reference fix can recover most of the lost performance. Qualification involves six resets, measuring the system in its clean, faulted, fixed and clean-again states. Pooling results across resets helps account for differences between runs.

A fault must increase the target's latency by at least three times the measured testbed noise, using a one-sided 95% bound. Its reference fix must also recover more than 75% of the performance loss.

Our scenarios cover CPU pinning, cgroup limits, memory ballooning, KSM page merging, vhost threads, interrupt placement, dirty-page limits, and cases where the correct response is either to do nothing or recognise that the problem cannot be fixed through configuration tuning.

Out of 23 designed scenarios, 13 qualified and were used in the final evaluation. These were 7 development and 6 held-out scenarios. Held-out faults were kept away from LLM tuners during development.

We compared Hyperion against six baselines using the same test harness, safety checks, guard, budgets and scoring:

- Do nothing.
- Reset the system to stock settings.
- An expert-designed static configuration.
- Random search.
- Bayesian optimisation.
- A one-shot LLM given the same information but no tools or investigation loop.

The last comparison was particularly useful because it helped isolate what Hyperion gained from its investigation and experimentation process.

We also calibrated the experiment runner separately on each testbed. Each recorded its healthy state over 680 measurement windows, roughly an hour, without changing the configuration. We then measured how often the statistical test incorrectly reported an improvement or regression when nothing had changed. The resulting false-positive rate was between 0.8% and 0.9% per side.

## Results

The final evaluation showed both what worked and where the agent struggled.

- **Development scenarios:** The frozen agent fixed both CPU-related faults in all six runs, improving the target tenant's p99 latency by approximately 35%.
- **Held-out scenarios:** The initial frozen agent fixed only 1 of 9. Looking through its audit logs helped us understand why: it compared measurements against the current episode's baseline, which already contained the fault. A consistently degraded system therefore looked normal to the agent.
- **Improved diagnosis:** We used the audit logs to guide two further development rounds. We added a healthy reference based on calibration recordings and fixed tooling issues identified through diagnosis and independent review. The resulting agent fixed 4 of 9 held-out fault episodes and identified the correct cause in 21 of 26 runs, up from 16.
- **KSM fault:** On the held-out KSM scenario, the final agent brought the target's p99 latency from 2.8 ms back to its healthy 1.1 ms in every run.
- **Knowing when not to act:** The final agent correctly left all 10 do-nothing episodes untouched. It also triggered only two guard rollbacks, compared with 15 for Bayesian optimisation.
- **Overall performance:** The final agent achieved an average held-out effect of +25.5%, compared with 0% for Bayesian optimisation and -19.1% for the one-shot LLM, at an average cost of about \$0.16 per run.

The improvements from the later development rounds need some context. Those rounds were informed by the initial held-out results and tested against the same held-out scenarios. We therefore report them separately as post-hoc results rather than treating them as an untouched final benchmark. With only a small number of held-out scenarios, the confidence intervals are still wide, and the improvements over the baselines are not yet statistically conclusive.

## What didn't work

**Measurement reliability.**

Our experiment runner sometimes failed to recognise real improvements. Even when a change improved performance by 30–40%, a single unusually noisy measurement window could widen the confidence interval enough for the result to be classified as no change.

Longer experiments or a statistical method less sensitive to individual spikes could help, but either approach would require recalibration. We didn't make that change after freezing the evaluation setup.

**Fairness between tenants.**

One held-out network scenario exposed a more difficult problem. The agent correctly identified that moving neighbouring tenants' vhost threads away from the target's CPUs could improve latency. Its first experiment improved the target's p99 latency by roughly 45%.

However, the change also reduced the neighbours' network throughput by more than 20%, so the guard rolled it back.

This raised a question we hadn't fully resolved: if a neighbouring tenant is itself flooding the host, should limiting its resources count as an unacceptable regression? The right answer depends partly on the resource-sharing policy, not just the performance measurements.

**Testbed limitations.**

Our testbeds use nested virtualisation on four vCPUs. This gave us a controlled environment for running repeatable experiments, but it's still a small and noisy approximation of a production host.

Some important hardware behaviours, including CPU frequency, C-states and NIC interrupts, are controlled by AWS. We couldn't directly tune or test those sources of performance variation.

## Reproducibility

We kept experiment results separate from the main codebase. Every run is stored in its own `results/<session>` branch, including its audit logs, metric windows and agent transcripts. Nathan also built a dashboard for browsing these results.

The repository contains the full project report, our 32 logged design decisions, and a mapping from each result to the corresponding code commit and results branch.
