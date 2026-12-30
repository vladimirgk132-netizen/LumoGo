import { describe, expect, it } from "vitest";
import { computeCommission, discountForProduct, lineTotal, subtotalOf } from "@/server/pricing";
import { heuristicVerdict } from "@/server/ai/analyzer";

describe("pricing", () => {
  it("computes the platform commission and the seller share", () => {
    const { commissionCents, sellerCents } = computeCommission(299000, 10);
    expect(commissionCents).toBe(29900);
    expect(sellerCents).toBe(269100);
  });

  it("keeps commission stable for a custom seller rate", () => {
    const { commissionCents, sellerCents } = computeCommission(100000, 15);
    expect(commissionCents).toBe(15000);
    expect(sellerCents).toBe(85000);
  });

  it("sums cart lines correctly", () => {
    const lines = [
      { productId: 1, sellerId: 1, unitPriceCents: 50000, quantity: 2, title: "a" },
      { productId: 2, sellerId: 1, unitPriceCents: 19900, quantity: 1, title: "b" },
    ];
    expect(lineTotal(lines[0])).toBe(100000);
    expect(subtotalOf(lines)).toBe(119900);
  });

  it("derives discount percentage from old price", () => {
    expect(discountForProduct({ priceCents: 75000, oldPriceCents: 100000 })).toBe(25);
    expect(discountForProduct({ priceCents: 100000, oldPriceCents: 90000 })).toBe(0);
  });
});

describe("lumogo ai offline analyzer", () => {
  const base = {
    title: "Neon UI kit",
    shortDescription: "Design kit",
    description:
      "Готовый дизайн-кит для интерфейсов Telegram Mini Apps. В комплекте 120 компонентов, токены для тёмной и светлой темы, набор иконок и примеры экранов. Лицензия коммерческая для одного проекта, поддержка 6 месяцев, выдача файлом после оплаты.",
    attributes: {},
    categoryPath: ["Design"],
    deliveryType: "auto",
    priceCents: 100000,
    oldPriceCents: null,
    variants: [{ name: "Standard", priceCents: 100000, stock: 5 }],
    images: [],
    sellerName: "Pixel Studio",
  };

  it("approves a clean, detailed listing", () => {
    const verdict = heuristicVerdict(base);
    expect(verdict.status).toBe("approved");
    expect(verdict.violations).toHaveLength(0);
  });

  it("rejects stolen accounts and credentials", () => {
    const verdict = heuristicVerdict({ ...base, title: "Украденный аккаунт", description: "Логин и пароль от аккаунта с играми. Украденный аккаунт, взлом." });
    expect(verdict.status).toBe("rejected");
    expect(verdict.problem_category).toBe("prohibited_goods");
  });

  it("flags malware as prohibited", () => {
    const verdict = heuristicVerdict({ ...base, description: `${base.description} stealer trojan malware builder` });
    expect(["rejected", "needs_review"]).toContain(verdict.status);
  });

  it("requires a longer description for quality issues", () => {
    const verdict = heuristicVerdict({ ...base, description: "Короткое описание" });
    expect(verdict.status).toBe("needs_edit");
    expect(verdict.recommendations.length).toBeGreaterThan(0);
  });

  it("never approves when the price is missing", () => {
    const verdict = heuristicVerdict({ ...base, priceCents: 0 });
    expect(verdict.status).not.toBe("approved");
  });
});
