"use client";

import { useRouter } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { useI18n } from "@/components/providers";

export default function NewProductPage() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("seller.newProduct")}</h1>
      <ProductForm onSaved={(id) => router.push(`/seller/products/${id}`)} />
    </div>
  );
}
