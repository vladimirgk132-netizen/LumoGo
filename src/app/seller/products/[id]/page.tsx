"use client";

import { useParams } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { useI18n } from "@/components/providers";

export default function EditProductPage() {
  const params = useParams<{ id: string }>();
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("common.edit")}</h1>
      <ProductForm productId={Number(params.id)} />
    </div>
  );
}
