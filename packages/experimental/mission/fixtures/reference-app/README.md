# Reference app

English | [中文](README.zh.md)

The Missions demonstrator uses a repeatable fixture. `src/primes.js` counts primes below a limit and `src/report.js` renders an HTML report. Each candidate runs three acceptance checks.

- `node checks/test.mjs` checks the public API and results.
- `node checks/a11y.mjs` checks that the report retains its accessible labels.
- `node checks/bench.mjs` reports the inner-loop count as `WISH_METRIC work_units=<n>` and wall-clock throughput as `WISH_METRIC ops_per_sec=<n>`.

The files in `.wish/agents/*.json` replay fixed edits without calling a model.
