export function estimateTokens(text) {
  if (!text) return 0;
  const normalized = String(text);
  const cjkChars = (normalized.match(/[\u3400-\u9fff]/g) || []).length;
  const otherChars = normalized.length - cjkChars;
  return Math.ceil(cjkChars * 1.1 + otherChars / 4);
}

export function redact(text, patterns = []) {
  let output = String(text ?? "");
  for (const pattern of patterns) {
    output = output.replace(new RegExp(pattern, "gi"), (match, key) => {
      if (key) return `${key}=<redacted>`;
      return "<redacted>";
    });
  }
  return output;
}

export function trimToTokenBudget(parts, maxTokens) {
  const joined = parts.filter(Boolean).join("\n\n");
  if (estimateTokens(joined) <= maxTokens) return joined;

  const targetChars = Math.max(1000, Math.floor(maxTokens * 3.4));
  const head = Math.floor(targetChars * 0.55);
  const tail = targetChars - head;
  return [
    joined.slice(0, head),
    "\n\n[...context trimmed to fit expert model token budget...]\n\n",
    joined.slice(Math.max(0, joined.length - tail)),
  ].join("");
}

export function usageCostUsd(usage, config) {
  const input = usage?.prompt_tokens ?? usage?.input_tokens ?? 0;
  const output = usage?.completion_tokens ?? usage?.output_tokens ?? 0;
  return (input / 1_000_000) * config.priceInputPer1M +
    (output / 1_000_000) * config.priceOutputPer1M;
}
