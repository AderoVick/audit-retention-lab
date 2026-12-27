# Audit Reserve

**How much evidence do we lose when we have to choose what to keep before a recording error is resolved?**

An interactive decision experiment and an exact, dependency-free solver by [Victor Odhiambo Adero](https://aderovick.github.io/).

**[Launch the interactive lab](https://aderovick.github.io/audit-retention-lab/)** · [Example data](docs/case.json) · [Study results](results/sensitivity.csv) · [Command-line tool](bin/audit.mjs)

**Working paper:** [*Keep now or wait?*](https://aderovick.github.io/audit-reserve-paper/paper.html) reproduces this analysis and extends it ([PDF](https://aderovick.github.io/audit-reserve-paper/paper.pdf) · [DOI 10.5281/zenodo.25656701](https://doi.org/10.5281/zenodo.25656701) · [code](https://github.com/AderoVick/audit-reserve-paper)).

Five industrial test bays generate morning, midday and evening logs. The archive has room for one log per bay. After a migration, each bay has two possible ways to match its recorder channels. A later audit must use the same five logs for pressure, temperature and vibration.

In the example, selecting the logs immediately covers **9 of 32 possible histories**. Waiting until the recorder order is known lets the operator cover **23**. Allowing each check to pick its own logs would suggest **24**, even though the archive cannot hold those different selections.

All inputs are fictional. These counts measure coverage over enumerated alternatives. The histories do not have assigned probabilities.

## Try it

Download [docs/index.html](docs/index.html) using GitHub’s download button and open it in a browser. Everything runs locally, including the solver and exports. No installation, account or network access is needed once downloaded.

1. Leave the ceiling at 8% and select history **01000**. Only Bay B has reversed channels.
2. Try the three example plans. Each satisfies the named check, but none satisfies all three together.
3. Change the ceiling, choose a shift in any bay, then use **Use best fixed plan** to find the maximum again.
4. Export the 96 check results for your plan as CSV. The JSON download contains the complete case with the current policy for another run.

## Reproduce the analysis

Use Node.js 22 or newer. There are no packages to install.

```sh
node bin/audit.mjs
node bin/audit.mjs docs/case.json --json
node --test
node study/generate.mjs
node study/sensitivity.mjs
node bin/build.mjs
node bin/build.mjs --check
```

The example generator and the 100-case study write different files. The build embeds the default case, styles and the same solver used by the CLI in a single HTML file.

## What changes when we can wait?

Each history fixes the channel order for all three shifts at each bay. We enumerate 3⁵ = 243 plans and 2⁵ = 32 histories, testing **7,776 plan–history combinations**.

| Decision rule | Histories covered | What has to hold |
|---|---:|---|
| Every plan works | 0 | Every possible selection meets all checks |
| Choose now | 9 | One fixed selection covers as many histories as possible |
| Choose after reconciliation | 23 | Each history can use its own selection shared by all checks |
| Choose separately by check | 24 | Each check can use a different selection within the same history |

The unique best fixed plan at 8% is **Dawn, Noon, Dusk, Dusk, Dawn** for bays A–E. The last row is a diagnostic upper bound. It relaxes the storage constraint.

### A counterexample you can inspect

For history 01000 these are three different feasible selections for individual checks. Each entry shows misses divided by comparable readings. Bold entries pass both tests.

| Shifts in bay order | Pressure | Temperature | Vibration |
|---|---:|---:|---:|
| Dawn, Dawn, Dawn, Dawn, Dawn | **7/108** | 17/87 | 12/111 |
| Dawn, Noon, Dusk, Noon, Dawn | **7/100** | **7/92** | 9/110 |
| Dawn, Dawn, Dusk, Noon, Dawn | **6/99** | 11/90 | **9/114** |

The first temperature count also falls short of the 90-reading minimum. The three examples illustrate why a single plan matters. The solver checks all 243 choices to establish that none works for this history.

## Sensitivity study

We generated 100 additional cases and evaluated each at eight ceilings from 5% to 12%. We held the readings fixed when changing a case’s ceiling. The table gives the mean number of histories covered out of 32.

| Ceiling | Choose now | Choose later | Separate checks | Mean gain from waiting |
|---:|---:|---:|---:|---:|
| 5% | 0.75 | 1.32 | 14.70 | 0.57 |
| 8% | 10.17 | 21.74 | 29.73 | 11.57 |
| 10% | 22.46 | 30.85 | 31.71 | 8.39 |
| 12% | 29.97 | 31.97 | 31.98 | 2.00 |

At 8%, waiting improved coverage in **97 of 100 cases**. Separate checks overstated joint feasibility in **88**. An extremely strict ceiling leaves few workable plans even with hindsight. A loose ceiling lets a single selection cover most histories. The gap can therefore shrink at either end.

The [full table](results/sensitivity.csv) includes medians and case counts. The [800 individual runs](results/replicates.csv) identify the seed and ceiling for each result. These runs reuse 100 sets of readings.

### Assumptions and limits

The [generator](study/generate.mjs) uses seed 12 for the example and the study uses starting states 104729 × i for i from 1 to 100. It draws integer reading counts from 16 to 26 and miss counts from 0 to 4. Each bay’s two channel orders have their own counts for each shift and check. A history reuses those counts in every plan. This is a designed stress test, with no measured equipment data or fitted error distribution. A deployment would need validated tolerances, credible alternative histories and an explicit cost of delaying the decision.

## Using your own counts

Provide a local JSON file following [the example](docs/case.json). The CLI accepts other group, choice, scope and scenario counts. The browser lab is designed for the included five-bay case.

- `groups[g]` has a unique `id` and a list of distinct `choices`. A plan uses one choice index per group.
- `scopes[s]` has a unique `id`, integer `limitBps` (800 means 8%) and positive integer `minChecks`.
- `scenarios[k]` has a unique `id`. Its `counts[g][c][s]` is the pair `[misses, checks]` for group g, choice c and scope s.
- The example’s `policy` text defines a miss. The engine takes already classified counts as input and uses the numeric scope fields to make decisions.

For each check, sum the misses M and readings N across selected logs. A check passes exactly when N ≥ minChecks and 10000 × M ≤ limitBps × N. Equality passes. The search uses integer comparisons and resolves ties in input order. Invalid or oversized cases cause an error. There is no silent approximation.

With P plans, H histories, G groups and S scopes, enumeration takes O(PHGS) time. The solver caps P at 100,000 and PHGS at 25 million. It stores witness selections for inspection. Tests include a three-way conflict missed by pairwise checks and comparison with an independent exhaustive calculation on 64 small cases.

## Working paper and citation

The analysis is written up, reproduced and extended in a working paper:

> Adero, V. O. (2026). *Keep now or wait? Reproducing and extending an exact analysis of which records to retain before a recording error is resolved.* Working paper. https://doi.org/10.5281/zenodo.25656701

Read it at [aderovick.github.io/audit-reserve-paper](https://aderovick.github.io/audit-reserve-paper/paper.html). Its code and data are in [AderoVick/audit-reserve-paper](https://github.com/AderoVick/audit-reserve-paper).
