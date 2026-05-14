#!/usr/bin/env node
import readline from "node:readline";
import { createEscalator, forceAskExpert, maybeEscalate, recordFailure } from "./escalation.js";

const runtime = createEscalator();

const tools = [
  {
    name: "record_failure",
    description: "Record a Claude Code tool/test/build failure for future escalation decisions.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string" },
        command: { type: "string" },
        error: { type: "string" },
        problem: { type: "string" },
        files: { type: "array", items: { type: "string" } },
        context: { type: "string" },
      },
    },
  },
  {
    name: "maybe_escalate",
    description: "Record a failure and call the expert model only if thresholds, dedupe, cooldown, and budget allow it.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string" },
        problem: { type: "string" },
        command: { type: "string" },
        error: { type: "string" },
        evidence: { type: "string" },
        files: { type: "array", items: { type: "string" } },
        context: { type: "string" },
        force: { type: "boolean" },
      },
      required: ["problem"],
    },
  },
  {
    name: "ask_expert",
    description: "Force a one-off expert model call, still logging usage and honoring cache unless ignoreCache is true.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string" },
        problem: { type: "string" },
        command: { type: "string" },
        error: { type: "string" },
        evidence: { type: "string" },
        files: { type: "array", items: { type: "string" } },
        context: { type: "string" },
        ignoreCache: { type: "boolean" },
      },
      required: ["problem"],
    },
  },
  {
    name: "get_budget_status",
    description: "Return current expert-call counters and budget status.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string" },
      },
    },
  },
];

function ok(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
}

function err(id, error) {
  process.stdout.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: error?.message || String(error) },
    })}\n`,
  );
}

function toolContent(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  };
}

async function handle(message) {
  const { id, method, params = {} } = message;
  if (method === "initialize") {
    ok(id, {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "expert-escalator", version: "0.1.0" },
    });
    return;
  }
  if (method === "notifications/initialized") return;
  if (method === "tools/list") {
    ok(id, { tools });
    return;
  }
  if (method === "tools/call") {
    const args = params.arguments || {};
    if (params.name === "record_failure") ok(id, toolContent(await recordFailure(args, runtime)));
    else if (params.name === "maybe_escalate") ok(id, toolContent(await maybeEscalate(args, runtime)));
    else if (params.name === "ask_expert") ok(id, toolContent(await forceAskExpert({ ...args, force: true }, runtime)));
    else if (params.name === "get_budget_status") ok(id, toolContent(runtime.state.budgetStatus(args.sessionId)));
    else throw new Error(`Unknown tool: ${params.name}`);
    return;
  }
  ok(id, {});
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  try {
    await handle(JSON.parse(line));
  } catch (error) {
    err(undefined, error);
  }
});
