# 参考应用

[English](README.md) | 中文

Missions 演示使用可重复运行的示例。 `src/primes.js` 统计小于给定上限的质数，`src/report.js` 生成 HTML 报告。每个候选方案运行三项验收检查。

- `node checks/test.mjs` 检查公共 API 和计算结果。
- `node checks/a11y.mjs` 检查报告是否保留无障碍标签。
- `node checks/bench.mjs` 使用 `WISH_METRIC work_units=<n>` 报告内层循环次数，使用 `WISH_METRIC ops_per_sec=<n>` 报告实际吞吐量。

`.wish/agents/*.json` 中的文件会回放固定的编辑操作，无需调用模型。
