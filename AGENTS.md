# Agents

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on acc-aqt/carrels-photography (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Checks

`scripts/check.sh` runs every check a change must pass: the Python tests (`python3 -m unittest discover -s tests -p 'test_*.py'`), then the Playwright tests (`npm test`). README.md describes what each test file checks; keep it in step. To run the checks on every commit: `git config core.hooksPath scripts/git-hooks`.

## Software factory

Labels start agents in GitHub Actions (`.github/workflows/agent-*.yml`). Each workflow runs a Sandcastle script from `.sandcastle/agent-workflows/`.

| Label | On | What happens |
| --- | --- | --- |
| `agent:explore` | issue | Investigates the issue, then labels it `agent:implement` or `needs-a-human`. |
| `agent:implement` | issue | Builds the ticket, opens a draft PR and adds `agent:review`. |
| `agent:review` | PR | Reviews the diff, commits fixes, posts a verdict and marks the PR ready. A human merges. |
| `agent:implement-spec` | spec issue | Splits the spec into `agent:queued` tickets and builds them one at a time. |

While a run works, the item carries `agent:in-progress`. A failed run adds `agent:blocked` and comments how to retry: re-add the trigger label. Agents commit through `scripts/git-hooks/pre-commit`. The workflows need the secrets `CLAUDE_CODE_OAUTH_TOKEN` and `FACTORY_PAT`.
