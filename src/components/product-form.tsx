"use client";

import { useEffect, useState } from "react";
import { api, useI18n, useToast } from "@/components/providers";
import { Button, Card, Input, Label, Select, Textarea } from "@/components/ui";

export type ProductFormValue = {
  title: string;
  shortDescription: string;
  description: string;
  categoryId: string;
  deliveryType: string;
  priceCents: string;
  oldPriceCents: string;
  saleTerms: string;
  images: string;
  deliveryItems: string;
  variants: { name: string; priceCents: string; stock: string }[];
  attributes: { key: string; value: string }[];
};

const EMPTY: ProductFormValue = {
  title: "",
  shortDescription: "",
  description: "",
  categoryId: "",
  deliveryType: "auto",
  priceCents: "",
  oldPriceCents: "",
  saleTerms: "",
  images: "",
  deliveryItems: "",
  variants: [],
  attributes: [],
};

export function ProductForm({ productId, onSaved }: { productId?: number; onSaved?: (id: number) => void }) {
  const { t } = useI18n();
  const { push } = useToast();
  const [value, setValue] = useState<ProductFormValue>(EMPTY);
  const [categories, setCategories] = useState<{ id: number; nameRu: string; nameEn: string; children: { id: number; nameRu: string }[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{ status: string; violations: string[]; recommendations: string[]; explanation: string; improvedDescription: string | null } | null>(null);

  useEffect(() => {
    api<{ categories: { id: number; nameRu: string; nameEn: string; children: { id: number; nameRu: string }[] }[] }>("/categories")
      .then((res) => setCategories(res.categories))
      .catch(() => setCategories([]));
    if (productId) {
      api<Record<string, unknown>>(`/products/${productId}`)
        .then((product) => {
          const attrs = (product.attributes ?? {}) as Record<string, string>;
          setValue({
            title: String(product.title ?? ""),
            shortDescription: String(product.shortDescription ?? ""),
            description: String(product.description ?? ""),
            categoryId: String((product.category as { id?: number } | null)?.id ?? ""),
            deliveryType: String(product.deliveryType ?? "auto"),
            priceCents: String(product.priceCents ?? 0),
            oldPriceCents: String(product.oldPriceCents ?? ""),
            saleTerms: String(product.saleTerms ?? ""),
            images: ((product.images ?? []) as string[]).join("\n"),
            deliveryItems: "",
            variants: ((product.variants ?? []) as { name: string; priceCents: number; stock: number }[]).map((v) => ({
              name: v.name,
              priceCents: String(v.priceCents),
              stock: String(v.stock),
            })),
            attributes: Object.entries(attrs).map(([key, val]) => ({ key, value: val })),
          });
        })
        .catch((e) => push(e instanceof Error ? e.message : "error", "error"));
    }
  }, [productId]);

  const submit = async (publish?: boolean) => {
    setBusy(true);
    try {
      const payload = {
        title: value.title,
        shortDescription: value.shortDescription,
        description: value.description,
        categoryId: value.categoryId ? Number(value.categoryId) : null,
        deliveryType: value.deliveryType,
        priceCents: Number(value.priceCents || 0),
        oldPriceCents: value.oldPriceCents ? Number(value.oldPriceCents) : null,
        saleTerms: value.saleTerms || null,
        attributes: Object.fromEntries(value.attributes.filter((a) => a.key).map((a) => [a.key, a.value])),
        images: value.images.split("\n").map((line) => line.trim()).filter(Boolean),
        variants: value.variants
          .filter((v) => v.name)
          .map((v) => ({ name: v.name, priceCents: Number(v.priceCents || 0), stock: Number(v.stock || 0), attributes: {} })),
        deliveryItems: value.deliveryItems ? value.deliveryItems.split("\n").map((l) => l.trim()).filter(Boolean) : undefined,
      };
      let id = productId;
      if (id) {
        await api("/products", { method: "PATCH", body: JSON.stringify({ id, ...payload }) });
      } else {
        const res = await api<{ product: { id: number } }>("/products", { method: "POST", body: JSON.stringify(payload) });
        id = res.product.id;
      }
      if (publish && id) {
        const run = await api<{ status: string; violations: string[]; recommendations: string[]; explanation: string; improvedDescription: string | null }>(
          `/products/${id}`,
          { method: "POST", body: JSON.stringify({ action: "publish" }) },
        );
        setAiResult(run);
      }
      push(t("common.success"), "success");
      onSaved?.(id!);
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div>
          <Label>{t("seller.form.title")}</Label>
          <Input value={value.title} onChange={(event) => setValue({ ...value, title: event.target.value })} />
        </div>
        <div>
          <Label>{t("seller.form.short")}</Label>
          <Input value={value.shortDescription} onChange={(event) => setValue({ ...value, shortDescription: event.target.value })} />
        </div>
        <div>
          <Label>{t("seller.form.description")}</Label>
          <Textarea rows={7} value={value.description} onChange={(event) => setValue({ ...value, description: event.target.value })} />
          <p className="mt-1 text-[11px] text-muted">Минимум 30 слов — требование LumoGo AI.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>{t("seller.form.category")}</Label>
            <Select value={value.categoryId} onChange={(event) => setValue({ ...value, categoryId: event.target.value })}>
              <option value="">—</option>
              {categories.map((category) => (
                <optgroup key={category.id} label={category.nameRu}>
                  <option value={category.id}>{category.nameRu}</option>
                  {category.children.map((child) => (
                    <option key={child.id} value={child.id}>— {child.nameRu}</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("seller.form.deliveryType")}</Label>
            <Select value={value.deliveryType} onChange={(event) => setValue({ ...value, deliveryType: event.target.value })}>
              <option value="auto">{t("delivery.auto")}</option>
              <option value="code">{t("delivery.code")}</option>
              <option value="file">{t("delivery.file")}</option>
              <option value="manual">{t("delivery.manual")}</option>
              <option value="service">{t("delivery.service")}</option>
            </Select>
          </div>
          <div>
            <Label>{t("seller.form.price")}</Label>
            <Input value={value.priceCents} inputMode="numeric" onChange={(event) => setValue({ ...value, priceCents: event.target.value })} />
          </div>
          <div>
            <Label>{t("seller.form.oldPrice")}</Label>
            <Input value={value.oldPriceCents} inputMode="numeric" onChange={(event) => setValue({ ...value, oldPriceCents: event.target.value })} />
          </div>
        </div>
        <div>
          <Label>{t("seller.form.attributes")}</Label>
          <div className="space-y-2">
            {value.attributes.map((attr, index) => (
              <div key={index} className="flex gap-2">
                <Input value={attr.key} placeholder="Ключ" onChange={(event) => {
                  const next = [...value.attributes];
                  next[index] = { ...next[index], key: event.target.value };
                  setValue({ ...value, attributes: next });
                }} />
                <Input value={attr.value} placeholder="Значение" onChange={(event) => {
                  const next = [...value.attributes];
                  next[index] = { ...next[index], value: event.target.value };
                  setValue({ ...value, attributes: next });
                }} />
                <Button variant="ghost" onClick={() => setValue({ ...value, attributes: value.attributes.filter((_, i) => i !== index) })}>✕</Button>
              </div>
            ))}
          </div>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setValue({ ...value, attributes: [...value.attributes, { key: "", value: "" }] })}>
            + {t("common.create")}
          </Button>
        </div>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("seller.form.images")}</h2>
        <Textarea rows={3} value={value.images} onChange={(event) => setValue({ ...value, images: event.target.value })} placeholder="https://…" />
        <h2 className="text-sm font-semibold">{t("seller.form.variants")}</h2>
        <div className="space-y-2">
          {value.variants.map((variant, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <Input value={variant.name} placeholder="Название" onChange={(event) => {
                const next = [...value.variants];
                next[index] = { ...next[index], name: event.target.value };
                setValue({ ...value, variants: next });
              }} />
              <Input value={variant.priceCents} placeholder="Цена (коп.)" onChange={(event) => {
                const next = [...value.variants];
                next[index] = { ...next[index], priceCents: event.target.value };
                setValue({ ...value, variants: next });
              }} />
              <Input value={variant.stock} placeholder="Остаток" onChange={(event) => {
                const next = [...value.variants];
                next[index] = { ...next[index], stock: event.target.value };
                setValue({ ...value, variants: next });
              }} />
              <Button variant="ghost" onClick={() => setValue({ ...value, variants: value.variants.filter((_, i) => i !== index) })}>✕</Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => setValue({ ...value, variants: [...value.variants, { name: "", priceCents: "", stock: "" }] })}>
          + {t("seller.form.variants")}
        </Button>
        <h2 className="text-sm font-semibold">{t("seller.form.deliveryItems")}</h2>
        <Textarea rows={3} value={value.deliveryItems} onChange={(event) => setValue({ ...value, deliveryItems: event.target.value })} placeholder="KEY-0001" />
        <div>
          <Label>{t("seller.deliveryFileUrl")}</Label>
          <Input value={value.saleTerms} onChange={(event) => setValue({ ...value, saleTerms: event.target.value })} placeholder="https://…/file.zip" />
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button loading={busy} onClick={() => void submit(false)}>{t("common.save")}</Button>
        <Button variant="accent2" loading={busy} onClick={() => void submit(true)}>{t("seller.publish")}</Button>
      </div>

      {aiResult && (
        <Card className="space-y-2">
          <h2 className="text-sm font-semibold">{t("ai.title")}: {t(`ai.status${aiResult.status.slice(1).replace(/^./, (c) => c.toUpperCase())}`)}</h2>
          <p className="text-xs text-muted">{aiResult.explanation}</p>
          {aiResult.violations.length > 0 && (
            <div>
              <p className="text-xs font-medium">{t("ai.violations")}</p>
              <ul className="ml-4 list-disc text-xs text-muted">
                {aiResult.violations.map((violation, index) => (
                  <li key={index}>{violation}</li>
                ))}
              </ul>
            </div>
          )}
          {aiResult.recommendations.length > 0 && (
            <div>
              <p className="text-xs font-medium">{t("ai.recommendations")}</p>
              <ul className="ml-4 list-disc text-xs text-muted">
                {aiResult.recommendations.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <Button size="sm" variant="outline" loading={busy} onClick={() => void submit(false)}>{t("seller.retryAi")}</Button>
        </Card>
      )}
    </div>
  );
}
