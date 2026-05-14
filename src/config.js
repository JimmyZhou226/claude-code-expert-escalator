import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function boolEnv(value, fallback = false) {
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function numberEnv(value, fallback) {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {};
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function loadConfig(overrides = {}) {
  const cwd = process.cwd();
  const dataDir =
    process.env.EXPERT_ESCALATOR_DATA_DIR ||
    overrides.dataDir ||
    path.join(cwd, ".claude", "expert-escalator");
  const configPath =
    process.env.EXPERT_ESCALATOR_CONFIG ||
    overrides.configPath ||
    path.join(dataDir, "config.json");
  const fileConfig = readJsonIfExists(configPath);

  const config = {
    baseURL: process.env.EXPERT_BASE_URL || fileConfig.baseURL || "",
    apiKey: process.env.EXPERT_API_KEY || fileConfig.apiKey || "",
    model: process.env.EXPERT_MODEL || fileConfig.model || "",
    endpointPath:
      process.env.EXPERT_ENDPOINT_PATH ||
      fileConfig.endpointPath ||
      "/chat/completions",
    autoCall: boolEnv(process.env.EXPERT_AUTO_CALL, fileConfig.autoCall ?? false),
    maxTokensTotal: numberEnv(
      process.env.EXPERT_MAX_TOKENS_TOTAL,
      fileConfig.maxTokensTotal ?? 5000,
    ),
    maxInputTokens: numberEnv(
      process.env.EXPERT_MAX_INPUT_TOKENS,
      fileConfig.maxInputTokens ?? 3500,
    ),
    maxOutputTokens: numberEnv(
      process.env.EXPERT_MAX_OUTPUT_TOKENS,
      fileConfig.maxOutputTokens ?? 1500,
    ),
    minFailuresBeforeEscalation: numberEnv(
      process.env.EXPERT_MIN_FAILURES,
      fileConfig.minFailuresBeforeEscalation ?? 3,
    ),
    cooldownSeconds: numberEnv(
      process.env.EXPERT_COOLDOWN_SECONDS,
      fileConfig.cooldownSeconds ?? 300,
    ),
    maxCallsPerSession: numberEnv(
      process.env.EXPERT_MAX_CALLS_PER_SESSION,
      fileConfig.maxCallsPerSession ?? 3,
    ),
    maxCallsPerHour: numberEnv(
      process.env.EXPERT_MAX_CALLS_PER_HOUR,
      fileConfig.maxCallsPerHour ?? 6,
    ),
    maxDailyCostUsd: numberEnv(
      process.env.EXPERT_MAX_DAILY_COST_USD,
      fileConfig.maxDailyCostUsd ?? 5,
    ),
    dedupeWindowMinutes: numberEnv(
      process.env.EXPERT_DEDUPE_WINDOW_MINUTES,
      fileConfig.dedupeWindowMinutes ?? 30,
    ),
    priceInputPer1M: numberEnv(
      process.env.EXPERT_PRICE_INPUT_PER_1M,
      fileConfig.priceInputPer1M ?? 0,
    ),
    priceOutputPer1M: numberEnv(
      process.env.EXPERT_PRICE_OUTPUT_PER_1M,
      fileConfig.priceOutputPer1M ?? 0,
    ),
    redactPatterns:
      fileConfig.redactPatterns ||
      [
        "(api[_-]?key|token|secret|password)\\s*[:=]\\s*[^\\s,;]+",
        "sk-[A-Za-z0-9_-]{16,}",
      ],
    dataDir,
    configPath,
  };

  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(path.join(config.dataDir, "logs"), { recursive: true });
  fs.mkdirSync(path.join(config.dataDir, "cache"), { recursive: true });
  return { ...config, ...overrides };
}

export function defaultConfigPath() {
  return path.join(os.homedir(), ".claude", "expert-escalator", "config.json");
}
