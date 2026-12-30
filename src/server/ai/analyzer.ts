import type { AiVerdict } from "@/server/ai/prompts";
import { analyzeWithOpenAI } from "@/server/ai/client";
import { MODERATION_SYSTEM_PROMPT, buildProductPayload } from "@/server/ai/prompts";

export type AiAnalysisInput = {
  title: string;
  shortDescription?: string | null;
  description: string;
  attributes: Record<string, string>;
  categoryPath: string[];
  deliveryType: string;
  priceCents: number;
  oldPriceCents: number | null;
  variants: { name: string; priceCents: number; stock: number }[];
  images: string[];
  sellerName: string;
};

const PROHIBITED_PATTERNS: { pattern: RegExp; label: string; severity: "rejected" | "needs_review" }[] = [
  { pattern: /(украд|stolen|взлом|hacked|краден)/i, label: "Признаки продажи украденных аккаунтов", severity: "rejected" },
  { pattern: /(логин\s*и\s*пароль|чужой\s*аккаунт|аккаунт\s*с\s*игр|credentials|login\s*and\s*password)/i, label: "Передача чужих учётных данных", severity: "rejected" },
  { pattern: /(малвар|малварь|virus|trojan|cheat\s*injector|билдер\s*ботов|stealer)/i, label: "Возможное вредоносное ПО", severity: "rejected" },
  { pattern: /(пират|pirat|репак\s*лиценз|взлом\s*лицензии|crack|keygen|license\s*crack)/i, label: "Нарушение авторских прав", severity: "rejected" },
  { pattern: /(гарантирую\s*заработок|100%\s*прибыль|разблокирую\s*кошелек|double\s*your|быстрые\s*деньги)/i, label: "Признаки мошеннического обещания", severity: "needs_review" },
  { pattern: /(http[s]?:\/\/(bit\.ly|t\.me\/joinchat|tinyurl|is\.gd))/i, label: "Подозрительная короткая ссылка", severity: "needs_review" },
];

const PROMISE_PATTERNS = /(лучший|самый дешёвый|навсегда|бессрочн|мгновенн|гарантия 100%)/i;

/** Deterministic offline analyzer used when OpenAI is unavailable or fails. */
export function heuristicVerdict(input: AiAnalysisInput): AiVerdict {
  const haystack = [input.title, input.shortDescription ?? "", input.description, Object.values(input.attributes).join(" ")].join(" \n ");
  const violations: string[] = [];
  const recommendations: string[] = [];
  let severity: "none" | "needs_edit" | "needs_review" | "rejected" = "none";

  for (const rule of PROHIBITED_PATTERNS) {
    if (rule.pattern.test(haystack)) {
      violations.push(rule.label);
      if (rule.severity === "rejected") severity = "rejected";
      else if (severity !== "rejected") severity = rule.severity === "needs_review" ? "needs_review" : severity;
    }
  }

  const descriptionWords = input.description.trim().split(/\s+/).filter(Boolean).length;
  if (descriptionWords < 30) {
    violations.push("Описание слишком короткое: не раскрыты характеристики товара");
    recommendations.push("Добавьте минимум 30 слов: что именно получит покупатель, как происходит выдача, какие ограничения действуют");
    severity = severity === "none" ? "needs_edit" : severity;
  }
  if (PROMISE_PATTERNS.test(haystack)) {
    violations.push("Чрезмерные обещания в тексте товара");
    recommendations.push("Замените абсолютные обещания на проверяемые факты");
    severity = severity === "none" ? "needs_edit" : severity;
  }
  if (input.priceCents <= 0) {
    violations.push("Цена товара не задана");
    severity = severity === "none" ? "needs_edit" : severity;
  }
  if (input.deliveryType === "auto" && input.variants.length === 0) {
    violations.push("Для автоматической выдачи нужен список вариантов и остатков");
    severity = severity === "none" ? "needs_edit" : severity;
  }

  const status = severity === "none" ? "approved" : severity;
  return {
    status: status as AiVerdict["status"],
    problem_category: violations.some((v) => v.includes("вредонос") || v.includes("украденных") || v.includes("учётных") || v.includes("авторских"))
      ? "prohibited_goods"
      : violations.length
        ? "quality"
        : "none",
    explanation: violations.length
      ? `LumoGo AI (офлайн-проверка) нашёл ${violations.length} проблем(ы) в карточке товара.`
      : "LumoGo AI не нашёл нарушений правил площадки в карточке товара.",
    violations,
    confidence: violations.length ? 0.6 : 0.55,
    recommendations,
    improved_description: null,
    image_findings: [],
    model: "lumogo-heuristic-v1",
  };
}

/**
 * Runs the full analysis pipeline (text + images + policy). Falls back to the
 * deterministic analyzer when the OpenAI key is missing or the API fails, so a
 * product is never silently published on infrastructure errors.
 */
export async function analyzeProduct(
  input: AiAnalysisInput,
): Promise<{ verdict: AiVerdict; raw: Record<string, unknown>; usedFallback: boolean }> {
  if (!process.env.OPENAI_API_KEY) {
    const verdict = heuristicVerdict(input);
    return { verdict, raw: { analyzer: "heuristic" }, usedFallback: true };
  }
  try {
    const prompt = buildProductPayload(input);
    const { verdict, moderation, raw } = await analyzeWithOpenAI(MODERATION_SYSTEM_PROMPT, prompt, input.images);
    return { verdict, raw: { ...raw, moderation }, usedFallback: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const verdict = heuristicVerdict(input);
    verdict.status = "needs_review";
    verdict.explanation = `Проверка OpenAI не удалась (${message}). Товар передан на ручную проверку.`;
    verdict.violations.push(`Ошибка AI: ${message}`);
    return { verdict, raw: { analyzer: "heuristic-fallback", error: message }, usedFallback: true };
  }
}

/**
 * Decision engine: converts a verdict into the product status and a human note.
 * Ambiguous outcomes never auto-publish.
 */
export function decide(
  verdict: AiVerdict,
): { productStatus: "approved" | "pending" | "needs_edit" | "rejected"; note: string } {
  switch (verdict.status) {
    case "approved":
      return { productStatus: "approved", note: `LumoGo AI: одобрено (${Math.round(verdict.confidence * 100)}%)` };
    case "needs_edit":
      return {
        productStatus: "needs_edit",
        note: `LumoGo AI: требуются исправления — ${verdict.violations.slice(0, 3).join("; ") || verdict.explanation}`,
      };
    case "rejected":
      return {
        productStatus: "rejected",
        note: `LumoGo AI: отклонено — ${verdict.violations[0] ?? verdict.explanation}`,
      };
    default:
      return { productStatus: "pending", note: "LumoGo AI: требуется ручная проверка модератором" };
  }
}
