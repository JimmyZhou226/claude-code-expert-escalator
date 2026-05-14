---
name: expert-escalation
description: Use when Claude Code is stuck on the same failing command, build error, test failure, or debugging loop and should escalate to a configured expert model through the expert-escalator MCP.
---

# Expert Escalation

Use this skill when repeated local attempts have not changed the failure signature.

## When To Escalate

Escalate only after at least one of these is true:

- The same test/build command failed multiple times with materially the same error.
- Several edits were made, but the failure signature did not move.
- The issue crosses subsystem boundaries and local evidence is inconclusive.
- The user explicitly asks to call the expert model.

## Before Calling

Prepare a compact, evidence-based request:

- State the concrete failure and what should have happened.
- Include the exact command and the most relevant error excerpt.
- List the files already inspected or edited.
- Mention failed hypotheses and why they did not work.
- Do not include secrets, full environment files, private keys, or unrelated logs.

## Tools

Prefer `maybe_escalate` for automatic or uncertain cases. It records the failure and lets the MCP server enforce thresholds, cooldowns, dedupe, and budget.

Use `ask_expert` only when the user explicitly asks for expert escalation or when the local loop is clearly stuck and a one-off answer is worth the budget.

Use `get_budget_status` before manual escalation if budget state is unclear.

## After The Expert Responds

Treat the expert output as a hypothesis:

- Verify claims against the local code.
- Apply the smallest focused fix first.
- Run the failing command again.
- If the expert answer is wrong, record that in the follow-up context instead of immediately calling again.
