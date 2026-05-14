# Claude Code Expert Escalator

[English](README.md) | [简体中文](README.zh-CN.md)

Failure-aware escalation toolkit for Claude Code. It records repeated tool/test/build failures, rate-limits expert calls, and asks a self-hosted OpenAI-compatible model only when the same problem appears to be stuck.

## What It Provides

- MCP tools:
  - `record_failure`: store a failed command/tool result.
  - `maybe_escalate`: record a failure and call the expert only when thresholds allow it.
  - `ask_expert`: force a one-off expert call.
  - `get_budget_status`: inspect call counts and cost budget.
- Claude Code hook runner:
  - Reads hook JSON from stdin.
  - Tracks repeated failures by normalized problem hash.
  - Injects expert guidance back as hook additional context.
- Skill:
  - Teaches Claude Code when and how to use escalation responsibly.
- Precise usage logging:
  - Uses the provider's `usage` response when available.
  - Falls back to a rough estimate only if the provider omits usage.

## Quick Start

Requires Node.js 18+.

1. Copy this directory into a stable location.
2. Create config:

```powershell
Copy-Item .\examples\config.example.json .\.claude\expert-escalator\config.json
```

3. Edit `.claude/expert-escalator/config.json` or use environment variables:

```powershell
$env:EXPERT_BASE_URL = "https://your-model-gateway.example.com/v1"
$env:EXPERT_API_KEY = "your-key"
$env:EXPERT_MODEL = "your-expert-model-id"
$env:EXPERT_AUTO_CALL = "true"
```

4. Add the MCP server and hook snippets from `examples/claude-settings.example.json` to your Claude Code settings.

5. Smoke test local state logic without calling the model:

```powershell
npm run smoke
```

## Configuration

All fields can be supplied through `config.json` or environment variables.

| Config | Env | Default |
| --- | --- | --- |
| `baseURL` | `EXPERT_BASE_URL` | empty |
| `apiKey` | `EXPERT_API_KEY` | empty |
| `model` | `EXPERT_MODEL` | empty |
| `endpointPath` | `EXPERT_ENDPOINT_PATH` | `/chat/completions` |
| `autoCall` | `EXPERT_AUTO_CALL` | `false` |
| `maxTokensTotal` | `EXPERT_MAX_TOKENS_TOTAL` | `5000` |
| `maxInputTokens` | `EXPERT_MAX_INPUT_TOKENS` | `3500` |
| `maxOutputTokens` | `EXPERT_MAX_OUTPUT_TOKENS` | `1500` |
| `minFailuresBeforeEscalation` | `EXPERT_MIN_FAILURES` | `3` |
| `cooldownSeconds` | `EXPERT_COOLDOWN_SECONDS` | `300` |
| `maxCallsPerSession` | `EXPERT_MAX_CALLS_PER_SESSION` | `3` |
| `maxCallsPerHour` | `EXPERT_MAX_CALLS_PER_HOUR` | `6` |
| `maxDailyCostUsd` | `EXPERT_MAX_DAILY_COST_USD` | `5` |
| `dedupeWindowMinutes` | `EXPERT_DEDUPE_WINDOW_MINUTES` | `30` |
| `priceInputPer1M` | `EXPERT_PRICE_INPUT_PER_1M` | `0` |
| `priceOutputPer1M` | `EXPERT_PRICE_OUTPUT_PER_1M` | `0` |

## Logs

By default, data is stored under the current working directory:

```text
.claude/expert-escalator/
  config.json
  state.json
  logs/YYYY-MM-DD.jsonl
```

Set `EXPERT_ESCALATOR_DATA_DIR` to move state/logs elsewhere.

Each expert call logs:

- timestamp
- session id
- problem hash
- provider usage object
- estimated USD cost

## Recommended Trigger Policy

Default behavior:

- First matching failure: record only.
- Second matching failure: record only.
- Third matching failure: escalation becomes eligible.
- During cooldown: skip.
- Same problem hash within the dedupe window: reuse the previous expert answer.
- Session/hour/day limits are enforced before calling the model.

This gives Claude Code room to solve normal failures itself while still providing a reliable escape hatch when it loops.

## Manual MCP Usage

Use `ask_expert` when you explicitly want an expert opinion:

```json
{
  "problem": "The integration test fails only after the second run.",
  "command": "npm test",
  "error": "Expected clean database, found 1 stale row",
  "files": ["tests/integration/user.test.ts", "src/db/reset.ts"],
  "context": "We already tried clearing the transaction and changing test order."
}
```

Use `maybe_escalate` for automatic paths. It will not call the model unless gates pass.

## Security Notes

- Secrets are redacted with configurable regexes before model calls.
- Do not include full `.env` files in `context`.
- Keep `EXPERT_AUTO_CALL=false` until your base URL, model id, and logging paths are confirmed.
