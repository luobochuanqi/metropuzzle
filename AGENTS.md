## 开发规范

- 代码注释用中文，简洁有效：写意图与约束，不复述代码。
- 标识符保持英文；面向用户的文案用中文（产品面向中文用户）。
- 不留脚手架和 TODO 占位代码，死代码直接删；能一行解决的不写三行。
- 错误显式处理：不吞错误，不用 panic 走正常流程。
- 改动必须实际运行验证过再交付。

## Agent skills

### Issue tracker

Issues are tracked in this repo's GitHub Issues via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
