# Reference app

A deterministic fixture for the mission reference demonstrator. `src/primes.js` counts primes below a limit and
`src/report.js` renders the result as HTML. The checks in `checks/` are the mission's acceptance criteria:

- `node checks/test.mjs`: public API and correctness.
- `node checks/a11y.mjs`: the rendered report keeps its accessible labels.
- `node checks/bench.mjs`: reports `WISH_METRIC work_units=<n>`, a deterministic count of inner-loop iterations,
  and `WISH_METRIC ops_per_sec=<n>`, a wall-clock measurement.

`.wish/agents/*.json` are data-only scripted agents. They replay fixed edits; they are not models.
