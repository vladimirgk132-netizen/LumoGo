import { config } from "@/server/config";
import { AI_JSON_SCHEMA, MODERATION_SYSTEM_PROMPT, type AiVerdict } from "@/server/ai/prompts";

const OPENAI_BASE = "https://api.openai.com/v1";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content:
    | string
    | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
};

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Thin wrapper around the official OpenAI Chat Completions API with JSON schema output. */
export async function chatJson(messages: ChatMessage[]): Promise<{ raw: string; model: string }> {
  const res = await fetchWithTimeout(
    `${OPENAI_BASE}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: config.openaiAnalysisModel,
        messages,
        response_format: { type: "json_schema", json_schema: AI_JSON_SCHEMA },
        temperature: 0.1,
        max_tokens: 1200,
      }),
    },
    config.aiTimeoutMs,
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`openai_chat_${res.status}: ${text.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    model?: string;
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("openai_empty_response");
  return { raw: content, model: data.model ?? config.openaiAnalysisModel };
}

export type ModerationFlagged = { categories: Record<string, boolean>; scores: Record<string, number> };

/** Official OpenAI Moderation endpoint — a signal, never a verdict on its own. */
export async function moderationScan(text: string): Promise<ModerationFlagged | null> {
  try {
    const res = await fetchWithTimeout(
      `${OPENAI_BASE}/moderations`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: JSON.stringify({ model: config.openaiModerationModel, input: text }),
      },
      config.aiTimeoutMs,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: { categories: Record<string, boolean>; category_scores: Record<string, number> }[] };
    const first = data.results?.[0];
    if (!first) return null;
    return { categories: first.categories, scores: first.category_scores };
  } catch {
    return null;
  }
}

export async function analyzeWithOpenAI(
  systemPrompt: string,
  userPrompt: string,
  images: string[],
): Promise<{ verdict: AiVerdict; moderation: ModerationFlagged | null; raw: Record<string, unknown> }> {
  const moderation = await moderationScan(
    `${userPrompt.slice(0, 6000)}`.replace(/PRODUCT_JSON_START|PRODUCT_JSON_END/g, " "),
  );

  const userContent: ChatMessage["content"] = [
    { type: "text", text: userPrompt },
    ...images.slice(0, 4).map((url) => ({ type: "image_url" as const, image_url: { url } })),
  ];

  const { raw, model } = await chatJson([
    { role: "system", content: systemPrompt },
    { role: "user", content: userContent },
  ]);

  let parsed: Partial<AiVerdict>;
  try {
    parsed = JSON.parse(raw) as Partial<AiVerdict>;
  } catch {
    throw new Error("openai_invalid_json");
  }

  const moderationViolations = Object.entries(moderation?.categories ?? {})
    .filter(([, flagged]) => flagged)
    .map(([category]) => `Moderation API: ${category}`);

  const verdict: AiVerdict = {
    status: (parsed.status as AiVerdict["status"]) ?? "needs_review",
    problem_category: (parsed.problem_category as AiVerdict["problem_category"]) ?? "none",
    explanation: parsed.explanation ?? "Проверка завершена",
    violations: [...(parsed.violations ?? []), ...moderationViolations],
    confidence: typeof parsed.confidence === "number" ? Math.min(1, Math.max(0, parsed.confidence)) : 0.5,
    recommendations: parsed.recommendations ?? [],
    improved_description: parsed.improved_description ?? null,
    image_findings: parsed.image_findings ?? [],
    model,
  };

  // Guard rail: confirmed hard violations from the Moderation API force manual review.
  if (moderationViolations.length) {
    verdict.status = verdict.status === "approved" ? "needs_review" : verdict.status;
  }

  return { verdict, moderation, raw: { parsed, moderation } };
}
