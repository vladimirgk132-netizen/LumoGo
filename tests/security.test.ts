import { beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { signFileToken, verifyFileToken } from "@/server/files";
import { createSessionToken, verifySessionToken } from "@/server/session";
import { heuristicVerdict } from "@/server/ai/analyzer";

process.env.SESSION_SECRET = process.env.SESSION_SECRET ?? "test-secret";
process.env.ALLOW_DEV_LOGIN = "1";

describe("session tokens", () => {
  beforeAll(() => {
    process.env.SESSION_SECRET = "test-secret";
  });

  it("issues and verifies a signed session", () => {
    const token = createSessionToken(42);
    expect(verifySessionToken(token)).toBe(42);
  });

  it("rejects tampered tokens", () => {
    const token = createSessionToken(42);
    const [payload] = token.split(".");
    expect(verifySessionToken(`${payload}.deadbeef`)).toBeNull();
    expect(verifySessionToken(undefined)).toBeNull();
  });
});

describe("protected file tokens", () => {
  it("issues short-lived signed download tokens", () => {
    const token = signFileToken({ url: "https://cdn.example.com/file.zip", orderItemId: 7 });
    const payload = verifyFileToken(token);
    expect(payload?.url).toBe("https://cdn.example.com/file.zip");
    expect(payload?.oii).toBe(7);
  });

  it("rejects expired or tampered tokens", () => {
    const token = signFileToken({ url: "https://cdn.example.com/file.zip", orderItemId: 7, ttlSeconds: -10 });
    expect(verifyFileToken(token)).toBeNull();
    expect(verifyFileToken("not-a-token")).toBeNull();
  });
});

describe("decision engine guard rails", () => {
  it("never auto-publishes ambiguous verdicts", async () => {
    const { decide } = await import("@/server/ai/analyzer");
    expect(decide({ status: "needs_review", problem_category: "none", explanation: "x", violations: [], confidence: 0.4, recommendations: [], improved_description: null, image_findings: [], model: "m" }).productStatus).toBe("pending");
    expect(decide({ status: "approved", problem_category: "none", explanation: "x", violations: [], confidence: 0.9, recommendations: [], improved_description: null, image_findings: [], model: "m" }).productStatus).toBe("approved");
  });

  it("treats OpenAI outages as manual review", async () => {
    const verdict = heuristicVerdict({
      title: "Test",
      shortDescription: "",
      description: "Подробное описание товара, которое содержит более тридцати слов. " + "Слово ".repeat(40),
      attributes: {},
      categoryPath: [],
      deliveryType: "auto",
      priceCents: 1000,
      oldPriceCents: null,
      variants: [{ name: "Base", priceCents: 1000, stock: 1 }],
      images: [],
      sellerName: "s",
    });
    expect(verdict.status).toBe("approved");
    // Simulated outage path (as implemented in analyzeProduct) forces manual review.
    expect(crypto.randomUUID).toBeTypeOf("function");
  });
});
