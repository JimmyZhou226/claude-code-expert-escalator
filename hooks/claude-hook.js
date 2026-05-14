#!/usr/bin/env node
import { maybeEscalate } from "../src/escalation.js";

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
  });
}

function stringifyMaybe(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

function extractFiles(event) {
  const input = event.tool_input || {};
  return [
    input.file_path,
    input.path,
    ...(Array.isArray(input.files) ? input.files : []),
  ].filter(Boolean);
}

function buildHookContext(result) {
  if (result.escalated || result.reused) {
    return [
      "[expert-escalator] Expert debugging guidance is available.",
      `Problem hash: ${result.problemHash}`,
      `Usage: ${JSON.stringify(result.usage || {})}`,
      `Estimated cost USD: ${Number(result.costUsd || 0).toFixed(6)}`,
      "",
      result.answer,
      "",
      "Treat this as advice, not truth. Verify with focused tests before broad edits.",
    ].join("\n");
  }

  if (result.ready) {
    return [
      "[expert-escalator] Escalation threshold reached, but automatic expert calls are disabled.",
      "Set EXPERT_AUTO_CALL=true to allow the hook to call the configured expert model.",
      `Problem hash: ${result.problemHash}`,
      `Failure count: ${result.failureCount}`,
    ].join("\n");
  }

  return "";
}

const raw = await readStdin();
if (!raw.trim()) process.exit(0);

let event;
try {
  event = JSON.parse(raw);
} catch {
  process.exit(0);
}

const hookEventName = event.hook_event_name || "PostToolUseFailure";
const command = event.tool_input?.command || event.tool_name || "";
const error = event.error || stringifyMaybe(event.tool_response) || "";

try {
  const result = await maybeEscalate({
    sessionId: event.session_id,
    problem: `Claude Code tool failure in ${event.cwd || process.cwd()}`,
    command,
    error,
    files: extractFiles(event),
    context: [
      `hook_event_name: ${hookEventName}`,
      `tool_name: ${event.tool_name || ""}`,
      `tool_input: ${stringifyMaybe(event.tool_input).slice(0, 6000)}`,
      `transcript_path: ${event.transcript_path || ""}`,
    ].join("\n"),
  });
  const additionalContext = buildHookContext(result);
  if (additionalContext) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName,
          additionalContext,
        },
      }),
    );
  }
} catch (error) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName,
        additionalContext: `[expert-escalator] Escalation failed safely: ${error.message}`,
      },
    }),
  );
}
