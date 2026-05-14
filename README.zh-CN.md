# Claude Code Expert Escalator

[English](README.md) | [简体中文](README.zh-CN.md)

面向 Claude Code 的“卡住时自动升级”工具包。它会记录反复出现的工具、测试、构建失败，通过冷却、去重和预算控制触发频率，并且只在问题看起来真的卡住时，调用你配置的自建 OpenAI-compatible 专家模型。

## 功能

- MCP 工具：
  - `record_failure`：记录一次失败的命令或工具结果。
  - `maybe_escalate`：记录失败，并在阈值、去重、冷却和预算都允许时调用专家模型。
  - `ask_expert`：手动强制请求一次专家建议。
  - `get_budget_status`：查看当前调用次数和预算状态。
- Claude Code hook runner：
  - 从 stdin 读取 Claude Code hook JSON。
  - 按归一化后的 problem hash 追踪重复失败。
  - 将专家建议作为 hook additional context 注入回 Claude Code。
- Skill：
  - 告诉 Claude Code 什么时候应该升级，怎样整理问题，收到建议后如何验证。
- 精确用量日志：
  - 优先使用模型服务返回的 `usage` 字段记录 token。
  - 如果 provider 没有返回 `usage`，才使用粗略估算。

## 快速开始

需要 Node.js 18+。

1. 将本目录放到一个稳定路径。
2. 创建配置文件：

```powershell
Copy-Item .\examples\config.example.json .\.claude\expert-escalator\config.json
```

3. 编辑 `.claude/expert-escalator/config.json`，或使用环境变量：

```powershell
$env:EXPERT_BASE_URL = "https://your-model-gateway.example.com/v1"
$env:EXPERT_API_KEY = "your-key"
$env:EXPERT_MODEL = "your-expert-model-id"
$env:EXPERT_AUTO_CALL = "true"
```

4. 将 `examples/claude-settings.example.json` 里的 MCP server 和 hook 配置片段加入 Claude Code settings。

5. 运行本地烟测。该测试只验证状态机，不会调用外部模型：

```powershell
npm run smoke
```

## 配置

所有字段都可以通过 `config.json` 或环境变量传入。

| 配置项 | 环境变量 | 默认值 |
| --- | --- | --- |
| `baseURL` | `EXPERT_BASE_URL` | 空 |
| `apiKey` | `EXPERT_API_KEY` | 空 |
| `model` | `EXPERT_MODEL` | 空 |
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

## 日志

默认情况下，状态和日志会写入当前工作目录：

```text
.claude/expert-escalator/
  config.json
  state.json
  logs/YYYY-MM-DD.jsonl
```

可以设置 `EXPERT_ESCALATOR_DATA_DIR` 将状态和日志移动到其他位置。

每次专家模型调用都会记录：

- 时间戳。
- Claude Code session id。
- problem hash。
- provider 返回的 `usage` 对象。
- 估算美元成本。

## 推荐触发策略

默认行为：

- 第一次同类失败：只记录。
- 第二次同类失败：继续记录。
- 第三次同类失败：达到升级条件。
- 冷却期内：跳过调用。
- 去重窗口内同一 problem hash：复用上一次专家回答。
- session、小时、每日限制都会在真正调用模型前强制检查。

这个策略给 Claude Code 留出自行修复普通错误的空间，同时在它陷入重复失败时提供可靠的逃生舱。

## 手动 MCP 用法

当你明确需要专家意见时使用 `ask_expert`：

```json
{
  "problem": "The integration test fails only after the second run.",
  "command": "npm test",
  "error": "Expected clean database, found 1 stale row",
  "files": ["tests/integration/user.test.ts", "src/db/reset.ts"],
  "context": "We already tried clearing the transaction and changing test order."
}
```

自动路径优先使用 `maybe_escalate`。它会先检查阈值、缓存、冷却和预算，不满足条件就不会调用模型。

## 安全建议

- 调用模型前会根据可配置正则对 secrets 做脱敏。
- 不要把完整 `.env`、私钥或无关日志放进 `context`。
- 在确认 base URL、模型 ID 和日志路径都正确之前，建议保持 `EXPERT_AUTO_CALL=false`。
