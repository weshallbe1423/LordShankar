# v29 Historical Research Reports

The v29 research runner adds auditable historical reports alongside v28. It does
not alter v28 candidate generation or mark a recurring pattern as predictive
without independent evidence.

## Run

From the repository root:

```sh
npm run test:v28 --prefix LordShiva1
npm run research:v29 --prefix LordShiva1
```

The runner reads `LordShiva1/historical-html/` and the existing `config.json`.
It writes JSON and Markdown reports under
`LordShiva1/lord-shiva-game-v28/output-v28/research-v29/`.

## Reports

- `data-integrity`: parsed, valid, incomplete, invalid, duplicate, chronology,
  date-range and inferred missing-date findings.
- `market-history`: each market’s observed working weekdays, Monday-first
  weekly records, raw and canonical panel counts, jodi/ank/family/type/CP/cut
  distributions, positions, transitions and recurrence gaps.
- `line-discovery`: observed v28 line-engine keys with occurrence dates, source
  record IDs, recurrence gaps, transformations, status and evidence.
- `forward-backward`: date-censored walk-forward line-signal outcomes and a
  description of the current backward research limits.
- `matching-audit`: line-signal exact/family/ank/jodi outcomes plus matching
  types that still need explicit definitions.
- `brain-memory`: versioned knowledge entries; observed line recurrence remains
  `UNVERIFIED` until acceptance criteria are defined and met.
- `q1-q2-q3`: Q1 is explicitly unresolved until the Top-2 same-ank metric is
  defined; Q2 reports exploratory line outcomes; Q3 reports descriptive
  post-sangam and post-half-sangam observations.
- `technical-audit`: regression result, runtime/memory observations, source
  hashes, scoped source backups, and a method-by-method implementation status.
- `daily-research-summary`: run-level counts, memory changes, missing source
  reports and follow-up research questions.

Source inputs are retained as raw strings with source filename, HTML
table/row/day record ID, original date range and original digit positions.
Canonical sorted panels are stored separately. Placeholder-only and partial
records are marked incomplete; malformed values are invalid. Duplicate rows
are reported and excluded from research. No rows are synthesized for closures.

The working-day calendar is inferred from weekdays observed in each market;
its missing-date list can therefore include holidays or historical schedule
changes. `daily_report.txt` and `sridevi_daily_report.txt` are checked for but
are not present in the current project tree.

## Explicitly incomplete

The current line engine supports repeated panel/ank/family/jodi transitions,
one-drop, configured digit jumps, and calendar gaps. Other requested line
families appear in the report as partial, unimplemented, or unresolved; no
formula is invented for Table Trick, Counter, Cross-Drop, or additional Farak
line variants without a complete source rule. For descriptive jodi Farak, the
report applies the supplied ank-difference rule (close minus open, adding ten
when close is less than open); it does not treat the resulting sequence as a
verified predictive rule. Line status and confidence intervals are not
upgraded merely because a pattern recurs.

The current walk-forward line audit is exploratory and has no acceptance
threshold. Q1’s Top-2 rule, full 50%+50% predicted matching, authoritative
market calendars, JSON Schema validation, and several statistical/ML methods
remain unresolved or unimplemented; the technical report lists their
assumptions and limitations.
