import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function appendJsonl(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`);
}

export function hashProblem({ command = "", error = "", problem = "", files = [] }) {
  const normalized = [
    command,
    String(error).replace(/\d+/g, "<n>").slice(-4000),
    String(problem).replace(/\d+/g, "<n>").slice(-4000),
    files.slice(0, 20).sort().join("|"),
  ].join("\n");
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

export class EscalatorState {
  constructor(config) {
    this.config = config;
    this.statePath = path.join(config.dataDir, "state.json");
    this.state = readJson(this.statePath, {
      sessions: {},
      calls: [],
      recentProblems: {},
    });
  }

  save() {
    writeJson(this.statePath, this.state);
  }

  log(event, payload) {
    const day = new Date().toISOString().slice(0, 10);
    appendJsonl(path.join(this.config.dataDir, "logs", `${day}.jsonl`), {
      ts: new Date().toISOString(),
      event,
      ...payload,
    });
  }

  session(id = "default") {
    if (!this.state.sessions[id]) {
      this.state.sessions[id] = {
        failures: {},
        expertCalls: 0,
        lastExpertCallAt: null,
      };
    }
    return this.state.sessions[id];
  }

  recordFailure(input) {
    const sessionId = input.sessionId || "default";
    const problemHash = input.problemHash || hashProblem(input);
    const session = this.session(sessionId);
    const item = session.failures[problemHash] || {
      count: 0,
      firstSeenAt: new Date().toISOString(),
      lastSeenAt: null,
      command: input.command || "",
      error: input.error || "",
    };
    item.count += 1;
    item.lastSeenAt = new Date().toISOString();
    item.command = input.command || item.command;
    item.error = input.error || item.error;
    session.failures[problemHash] = item;
    this.log("failure", { sessionId, problemHash, ...input, count: item.count });
    this.save();
    return { sessionId, problemHash, failure: item };
  }

  budgetStatus(sessionId = "default") {
    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    const day = new Date().toISOString().slice(0, 10);
    const calls = this.state.calls || [];
    const hourlyCalls = calls.filter((call) => Date.parse(call.ts) >= oneHourAgo);
    const dailyCalls = calls.filter((call) => String(call.ts).startsWith(day));
    const dailyCostUsd = dailyCalls.reduce((sum, call) => sum + (call.costUsd || 0), 0);
    const session = this.session(sessionId);
    return {
      sessionId,
      sessionCalls: session.expertCalls,
      hourlyCalls: hourlyCalls.length,
      dailyCostUsd,
      lastExpertCallAt: session.lastExpertCallAt,
      limits: {
        maxCallsPerSession: this.config.maxCallsPerSession,
        maxCallsPerHour: this.config.maxCallsPerHour,
        maxDailyCostUsd: this.config.maxDailyCostUsd,
        cooldownSeconds: this.config.cooldownSeconds,
      },
    };
  }

  findRecentAnswer(problemHash) {
    const cached = this.state.recentProblems?.[problemHash];
    if (!cached) return null;
    const ageMs = Date.now() - Date.parse(cached.ts);
    if (ageMs > this.config.dedupeWindowMinutes * 60 * 1000) return null;
    return cached;
  }

  canEscalate({ sessionId = "default", problemHash }) {
    const session = this.session(sessionId);
    const failure = session.failures[problemHash];
    if (!failure || failure.count < this.config.minFailuresBeforeEscalation) {
      return {
        allowed: false,
        reason: `Need ${this.config.minFailuresBeforeEscalation} matching failures before escalation; currently ${failure?.count || 0}.`,
      };
    }

    const cached = this.findRecentAnswer(problemHash);
    if (cached) {
      return { allowed: false, reason: "Recent expert answer exists for same problem.", cached };
    }

    const budgetGate = this.canUseExpertBudget({ sessionId });
    if (!budgetGate.allowed) return budgetGate;
    return { allowed: true, reason: "Escalation allowed." };
  }

  canUseExpertBudget({ sessionId = "default" }) {
    const session = this.session(sessionId);
    if (session.expertCalls >= this.config.maxCallsPerSession) {
      return { allowed: false, reason: "Session expert-call limit reached." };
    }

    if (session.lastExpertCallAt) {
      const elapsed = (Date.now() - Date.parse(session.lastExpertCallAt)) / 1000;
      if (elapsed < this.config.cooldownSeconds) {
        return {
          allowed: false,
          reason: `Cooldown active for ${Math.ceil(this.config.cooldownSeconds - elapsed)}s.`,
        };
      }
    }

    const budget = this.budgetStatus(sessionId);
    if (budget.hourlyCalls >= this.config.maxCallsPerHour) {
      return { allowed: false, reason: "Hourly expert-call limit reached." };
    }
    if (budget.dailyCostUsd >= this.config.maxDailyCostUsd) {
      return { allowed: false, reason: "Daily expert cost limit reached." };
    }
    return { allowed: true, reason: "Expert-call budget available." };
  }

  recordExpertCall({ sessionId = "default", problemHash, usage, costUsd, answer }) {
    const session = this.session(sessionId);
    session.expertCalls += 1;
    session.lastExpertCallAt = new Date().toISOString();
    const call = {
      ts: new Date().toISOString(),
      sessionId,
      problemHash,
      usage,
      costUsd,
    };
    this.state.calls.push(call);
    this.state.recentProblems[problemHash] = {
      ts: call.ts,
      answer,
      usage,
      costUsd,
    };
    this.log("expert_call", call);
    this.save();
  }
}
