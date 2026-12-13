## Contribution Type

- [ ] New MCP / Agent Benchmark Task (`tasks/<id>.json`)
- [ ] Live Model Benchmark Run (`results/<provider>-<model>.json`)
- [ ] Engine / Provider / Leaderboard UI Improvement

## Summary

<!-- Briefly describe the failure mode tested, model evaluated, or improvement made. -->

## Verification Checklist

- [ ] `npm test` passes locally
- [ ] `npm run validate` passes with 0 schema errors
- [ ] `npm run build-site` rebuilds `docs/data/leaderboard.json` cleanly
- [ ] No API keys, tokens, or private customer data included in traces or tasks
