import { estimateTokens, redact, trimToTokenBudget, usageCostUsd } from "./token.js";

function joinUrl(baseURL, endpointPath) {
  return `${baseURL.replace(/\/+$/, "")}/${endpointPath.replace(/^\/+/, "")}`;
}

export function buildExpertPrompt(input, config) {
  const redactedParts = [
    `Problem:\n${redact(input.problem || "", config.redactPatterns)}`,
    input.command ? `Failed command:\n${redact(input.command, config.redactPatterns)}` : "",
    input.error ? `Error:\n${redact(input.error, config.redactPatterns)}` : "",
    input.evidence ? `Evidence:\n${redact(input.evidence, config.redactPatterns)}` : "",
    input.files?.length ? `Relevant files:\n${input.files.join("\n")}` : "",
    input.context ? `Context:\n${redact(input.context, config.redactPatterns)}` : "",
  ];
  return trimToTokenBudget(redactedParts, config.maxInputTokens);
}

export async function askExpert(input, config) {
  if (!config.baseURL || !config.apiKey || !config.model) {
    throw new Error("Missing EXPERT_BASE_URL, EXPERT_API_KEY, or EXPERT_MODEL.");
  }

  const prompt = buildExpertPrompt(input, config);
  const estimatedPromptTokens = estimateTokens(prompt);
  const maxCompletionTokens = Math.min(
    config.maxOutputTokens,
    Math.max(256, config.maxTokensTotal - estimatedPromptTokens),
  );

  const response = await fetch(joinUrl(config.baseURL, config.endpointPath), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: "system",
          content:
            "You are an expert debugging assistant for Claude Code. Provide a concise diagnosis, likely root cause, and concrete next actions. Do not rewrite the entire solution unless necessary.",
        },
        { role: "user", content: prompt },
      ],
      max_tokens: maxCompletionTokens,
      temperature: 0.2,
    }),
  });

  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(`Expert API returned non-JSON ${response.status}: ${text.slice(0, 500)}`);
  }
  if (!response.ok) {
    throw new Error(`Expert API error ${response.status}: ${JSON.stringify(payload).slice(0, 800)}`);
  }

  const answer = payload.choices?.[0]?.message?.content || payload.output_text || "";
  const usage = payload.usage || {
    prompt_tokens: estimatedPromptTokens,
    completion_tokens: estimateTokens(answer),
    estimated: true,
  };
  const costUsd = usageCostUsd(usage, config);
  return { answer, usage, costUsd, promptTokens: estimatedPromptTokens };
}
