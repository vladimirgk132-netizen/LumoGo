import crypto from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aiModerationJobs,
  aiModerationResults,
  productCategories,
  productImages,
  productVariants,
  products,
  sellerProfiles,
} from "@/db/schema";
import { analyzeProduct, decide } from "@/server/ai/analyzer";
import type { AiVerdict } from "@/server/ai/prompts";
import { notify } from "@/server/notifications";
import { recordAudit } from "@/server/audit";

export type AiJobWithResult = {
  job: typeof aiModerationJobs.$inferSelect;
  result: typeof aiModerationResults.$inferSelect | null;
};

export function contentHash(input: {
  title: string;
  shortDescription?: string | null;
  description: string;
  categoryId: number | null;
  deliveryType: string;
  attributes: Record<string, string>;
  images: string[];
  variants: { name: string; priceCents: number }[];
}): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        t: input.title,
        s: input.shortDescription ?? "",
        d: input.description,
        c: input.categoryId,
        dt: input.deliveryType,
        a: input.attributes,
        i: input.images,
        v: input.variants,
      }),
    )
    .digest("hex");
}

async function categoryPath(categoryId: number | null): Promise<string[]> {
  if (!categoryId) return [];
  const path: string[] = [];
  let currentId: number | null = categoryId;
  let guard = 0;
  while (currentId && guard < 5) {
    const [row] = await db.select().from(productCategories).where(eq(productCategories.id, currentId)).limit(1);
    if (!row) break;
    path.unshift(row.nameRu);
    currentId = row.parentId;
    guard += 1;
  }
  return path;
}

/**
 * Runs the LumoGo AI moderation pipeline for a product:
 * job -> analyzer -> decision engine -> result persistence -> seller notification.
 */
export async function runModeration(
  productId: number,
  trigger: "publish" | "update" | "manual" | "admin_retry",
  actorId?: number,
): Promise<{ job: AiJobWithResult["job"]; result: AiJobWithResult["result"]; verdict: AiVerdict }> {
  const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!product) throw new Error("product_not_found");

  const images = (await db.select().from(productImages).where(eq(productImages.productId, productId)).orderBy(asc(productImages.sortOrder))).map((i) => i.url);
  const variants = await db.select().from(productVariants).where(eq(productVariants.productId, productId));
  const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, product.sellerId)).limit(1);
  const hash = contentHash({
    title: product.title,
    shortDescription: product.shortDescription,
    description: product.description,
    categoryId: product.categoryId,
    deliveryType: product.deliveryType,
    attributes: product.attributes,
    images,
    variants: variants.map((v) => ({ name: v.name, priceCents: v.priceCents })),
  });

  const startedAt = new Date();
  const [job] = await db
    .insert(aiModerationJobs)
    .values({
      productId,
      status: "running",
      trigger,
      attempts: 1,
      contentHash: hash,
      startedAt,
    })
    .returning();

  const previousJobs = await db
    .select({ id: aiModerationJobs.id })
    .from(aiModerationJobs)
    .where(eq(aiModerationJobs.productId, productId));
  await db
    .update(aiModerationJobs)
    .set({ attempts: Math.max(1, previousJobs.filter((j) => j.id === job.id).length) })
    .where(eq(aiModerationJobs.id, job.id));

  let verdict: AiVerdict;
  let raw: Record<string, unknown> = {};
  let failed: string | null = null;
  try {
    const analysis = await analyzeProduct({
      title: product.title,
      shortDescription: product.shortDescription,
      description: product.description,
      attributes: product.attributes,
      categoryPath: await categoryPath(product.categoryId),
      deliveryType: product.deliveryType,
      priceCents: product.priceCents,
      oldPriceCents: product.oldPriceCents,
      variants: variants.map((v) => ({ name: v.name, priceCents: v.priceCents, stock: v.stock })),
      images,
      sellerName: seller?.displayName ?? "LumoGo seller",
    });
    verdict = analysis.verdict;
    raw = analysis.raw;
  } catch (error) {
    failed = error instanceof Error ? error.message : String(error);
    verdict = {
      status: "needs_review",
      problem_category: "none",
      explanation: `Проверка не выполнена: ${failed}`,
      violations: [`Ошибка проверки: ${failed}`],
      confidence: 0,
      recommendations: ["Повторите проверку позже"],
      improved_description: null,
      image_findings: [],
      model: "unavailable",
    };
  }

  const finishedAt = new Date();
  const [result] = await db
    .insert(aiModerationResults)
    .values({
      jobId: job.id,
      productId,
      status: verdict.status,
      problemCategory: verdict.problem_category,
      explanation: verdict.explanation,
      violations: verdict.violations,
      confidence: verdict.confidence.toFixed(3),
      recommendations: verdict.recommendations,
      improvedDescription: verdict.improved_description,
      model: verdict.model,
      raw,
    })
    .returning();

  const decision = decide(verdict);
  await db
    .update(products)
    .set({
      status: decision.productStatus,
      moderationNote: decision.note,
      updatedAt: new Date(),
      publishedAt: decision.productStatus === "approved" ? new Date() : product.publishedAt,
    })
    .where(eq(products.id, productId));

  await db
    .update(aiModerationJobs)
    .set({
      status: failed ? "failed" : "done",
      model: verdict.model,
      error: failed,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      costUsd: (0.0004).toFixed(6),
      finishedAt,
    })
    .where(eq(aiModerationJobs.id, job.id));

  if (seller) {
    await notify({
      userId: seller.userId,
      type: "product",
      title: `LumoGo AI проверил товар «${product.title}»`,
      body:
        verdict.status === "approved"
          ? "Товар опубликован в каталоге."
          : verdict.status === "needs_edit"
            ? `Требуются исправления: ${verdict.violations.join("; ")}`
            : verdict.status === "rejected"
              ? `Товар отклонён: ${verdict.violations[0] ?? verdict.explanation}`
              : "Товар отправлен на ручную проверку модератору.",
      link: `/seller/products/${productId}`,
    });
  }

  await recordAudit({
    actorId: actorId ?? seller?.userId,
    action: `ai_moderation.${verdict.status}`,
    objectType: "product",
    objectId: productId,
    before: { status: product.status },
    after: { status: decision.productStatus, aiStatus: verdict.status, model: verdict.model },
    context: { jobId: job.id, trigger, failed },
  });

  return { job, result, verdict };
}
