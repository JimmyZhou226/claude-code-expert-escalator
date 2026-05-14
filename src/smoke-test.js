import { createEscalator, maybeEscalate } from "./escalation.js";
import fs from "node:fs";

const dataDir = ".tmp-expert-escalator";
fs.rmSync(dataDir, { recursive: true, force: true });

const runtime = createEscalator({
  dataDir,
  autoCall: false,
  minFailuresBeforeEscalation: 2,
});

const input = {
  sessionId: "smoke",
  problem: "Unit test keeps failing with the same assertion.",
  command: "npm test",
  error: "Expected true to be false at example.test.ts:12",
  files: ["example.test.ts"],
};

console.log(await maybeEscalate(input, runtime));
console.log(await maybeEscalate(input, runtime));
console.log(runtime.state.budgetStatus("smoke"));
