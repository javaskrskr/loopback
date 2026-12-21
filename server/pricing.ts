import type { UsageRecord } from '../src/types.ts';

// Token estimates only. Verify current rates and sandbox charges in the project dashboard.
// Standard paid-tier rates per 1M tokens in USD.
const intro = Date.now() < Date.parse('2027-01-01T00:00:00Z');
export const MODEL_PRICING: Record<string, { input: number; output: number }> = {
  'antigravity-preview-09-2026': { input: 1.5, output: 7.5 }, // Hydrogen token estimate, excludes sandbox
  'gemini-decision-2': { input: 0.1, output: 0.0 },
  'gemini-decision-1': { input: 0.1, output: 0.0 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.8-flash': intro ? { input: 0.75, output: 3.75 } : { input: 1.5, output: 7.5 },
  'gemini-4-hydrogen': { input: 1.5, output: 7.5 },
  'gemini-4-neon': { input: 3.0, output: 15.0 },
  'gemini-3.8-flash-tts': intro ? { input: 0.5, output: 9 } : { input: 1, output: 18 },
  'gemini-3.8-flash-lite-tts': intro ? { input: 0.5, output: 6 } : { input: 1, output: 12 },
};

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  thoughtTokens = 0
): number {
  const rate = MODEL_PRICING[model] ?? { input: 1.5, output: 7.5 };
  const billedOut = outputTokens + thoughtTokens;
  return (inputTokens / 1_000_000) * rate.input + (billedOut / 1_000_000) * rate.output;
}

export function extractUsage(usage: any): {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
} {
  const inputTokens = Number(usage?.total_input_tokens ?? usage?.prompt_token_count ?? 0);
  const outputTokens = Number(usage?.total_output_tokens ?? usage?.candidates_token_count ?? 0);
  const thoughtTokens = Number(usage?.total_thought_tokens ?? usage?.thoughts_token_count ?? 0);
  return { inputTokens, outputTokens, thoughtTokens };
}

export function buildUsageRecord(
  stage: string,
  model: string,
  usage: any,
  latencyMs: number
): UsageRecord {
  const { inputTokens, outputTokens, thoughtTokens } = extractUsage(usage);
  return {
    stage,
    model,
    inputTokens,
    outputTokens,
    thoughtTokens,
    estimatedUsd: Number(estimateCostUsd(model, inputTokens, outputTokens, thoughtTokens).toFixed(6)),
    latencyMs,
  };
}
