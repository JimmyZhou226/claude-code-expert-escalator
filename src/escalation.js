import { askExpert } from "./expertClient.js";
import { loadConfig } from "./config.js";
import { EscalatorState, hashProblem } from "./state.js";

export function createEscalator(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const state = new EscalatorState(config);
  return { config, state };
}

export async function recordFailure(input, runtime = createEscalator()) {
  return runtime.state.recordFailure({
    sessionId: input.sessionId || input.session_id || "default",
    command: input.command || "",
    error: input.error || "",
    problem: input.problem || "",
    files: input.files || [],
    context: input.context || "",
  });
}

export async function maybeEscalate(input, runtime = createEscalator()) {
  const sessionId = input.sessionId || input.session_id || "default";
  const problemHash = input.problemHash || hashProblem(input);
  const recorded = runtime.state.recordFailure({
    sessionId,
    problemHash,
    command: input.command || "",
    error: input.error || "",
    problem: input.problem || "",
    files: input.files || [],
    context: input.context || "",
  });
  const gate = runtime.state.canEscalate({ sessionId, problemHash });

  if (gate.cached) {
    return {
      escalated: false,
      reused: true,
      reason: gate.reason,
      problemHash,
      failureCount: recorded.failure.count,
      answer: gate.cached.answer,
      usage: gate.cached.usage,
      costUsd: gate.cached.costUsd,
    };
  }

  if (!gate.allowed) {
    runtime.state.log("escalation_skipped", {
      sessionId,
      problemHash,
      reason: gate.reason,
      failureCount: recorded.failure.count,
    });
    return {
      escalated: false,
      reused: false,
      reason: gate.reason,
      problemHash,
      failureCount: recorded.failure.count,
    };
  }

  if (!runtime.config.autoCall && !input.force) {
    runtime.state.log("escalation_ready", {
      sessionId,
      problemHash,
      failureCount: recorded.failure.count,
    });
    return {
      escalated: false,
      ready: true,
      reason: "Escalation threshold reached, but EXPERT_AUTO_CALL is not enabled.",
      problemHash,
      failureCount: recorded.failure.count,
    };
  }

  const result = await askExpert(input, runtime.config);
  runtime.state.recordExpertCall({
    sessionId,
    problemHash,
    usage: result.usage,
    costUsd: result.costUsd,
    answer: result.answer,
  });
  return {
    escalated: true,
    reused: false,
    reason: "Expert model called.",
    problemHash,
    failureCount: recorded.failure.count,
    ...result,
  };
}

export async function forceAskExpert(input, runtime = createEscalator()) {
  const sessionId = input.sessionId || input.session_id || "default";
  const problemHash = input.problemHash || hashProblem(input);
  const cached = runtime.state.findRecentAnswer(problemHash);
  if (cached && !input.ignoreCache) {
    return {
      escalated: false,
      reused: true,
      reason: "Recent expert answer exists for same problem.",
      problemHash,
      answer: cached.answer,
      usage: cached.usage,
      costUsd: cached.costUsd,
    };
  }
  const gate = runtime.state.canUseExpertBudget({ sessionId });
  if (!gate.allowed) {
    return {
      escalated: false,
      reused: false,
      reason: gate.reason,
      problemHash,
    };
  }
  const result = await askExpert(input, runtime.config);
  runtime.state.recordExpertCall({
    sessionId,
    problemHash,
    usage: result.usage,
    costUsd: result.costUsd,
    answer: result.answer,
  });
  return { escalated: true, reused: false, problemHash, ...result };
}
