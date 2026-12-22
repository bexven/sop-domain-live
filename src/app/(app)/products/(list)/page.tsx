import { Suspense } from "react";
import { AddProductButton } from "@/components/research/add-product-button";
import { canAddProduct, canAddRunningProduct } from "@/lib/domain/resources";
import { getBrands } from "@/lib/server/queries/product";
import type { Metadata } from "next";
import { PackageIcon } from "lucide-react";
import type { ProductStage } from "@/generated/prisma/enums";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { ProductsTable } from "@/components/products/products-table";
import { ProductViewTabs } from "@/components/products/product-view-tabs";
import { STAGES } from "@/lib/domain/labels";
import { can } from "@/lib/domain/permissions";
import { requireUser } from "@/lib/server/auth/current-user";
import { db } from "@/lib/server/db";
import { listProducts } from "@/lib/server/queries/products";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const user = await requireUser();
  const [products, sp, people] = await Promise.all([
    listProducts(user),
    searchParams,
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, avatarColor: true, avatarAssetId: true }, orderBy: { name: "asc" } }),
  ]);
  const canCreate = canAddProduct(user);
  const brands = canCreate ? (await getBrands(user)).filter((b) => b.active) : [];
  const addButton = canCreate ? (
    <Suspense>
      <AddProductButton brands={brands} canResearch={can(user, "product.create")} canRunning={canAddRunningProduct(user)} />
    </Suspense>
  ) : null;
  const stage = typeof sp.stage === "string" && (STAGES as readonly string[]).includes(sp.stage) ? (sp.stage as ProductStage) : undefined;
  return (
    <>
      <PageHeader
        title="Products"
        description="Every product, including dropped ones. Search, filter, and click a row to open it."
        actions={addButton}
      />
      <ProductViewTabs current="list" count={products.length} />
      {products.length === 0 ? (
        <EmptyState
          icon={PackageIcon}
          title="No products yet"
          description={canCreate ? "Add the first product with “Add Product” to get the pipeline moving." : "Products appear here as soon as research starts on them."}
          action={addButton ?? undefined}
        />
      ) : (
        <ProductsTable rows={products} people={people} initialStage={stage} defaultMine={user.jobRole === "MEDIA_BUYER"} />
      )}
    </>
  );
}
