CREATE TYPE "ComboVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "ComboPriceMode" AS ENUM ('FIXED', 'FIXED_PLUS_ADJUSTMENT');

CREATE TABLE "combos" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "image" TEXT,
    "categoryId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "combos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "combos_workspaceId_code_key" ON "combos"("workspaceId", "code");
CREATE INDEX "combos_workspaceId_isActive_idx" ON "combos"("workspaceId", "isActive");
CREATE INDEX "combos_workspaceId_deletedAt_idx" ON "combos"("workspaceId", "deletedAt");

CREATE TABLE "combo_versions" (
    "id" TEXT NOT NULL,
    "comboId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ComboVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "priceMode" "ComboPriceMode" NOT NULL DEFAULT 'FIXED',
    "basePrice" DOUBLE PRECISION NOT NULL,
    "vat" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "publishedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "combo_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "combo_versions_comboId_version_key" ON "combo_versions"("comboId", "version");
CREATE INDEX "combo_versions_comboId_status_idx" ON "combo_versions"("comboId", "status");
CREATE UNIQUE INDEX "combo_versions_one_published_per_combo_idx"
  ON "combo_versions"("comboId")
  WHERE "status" = 'PUBLISHED';

CREATE TABLE "combo_components" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "quantity" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "combo_components_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "combo_components_versionId_sortOrder_idx" ON "combo_components"("versionId", "sortOrder");
CREATE INDEX "combo_components_productId_idx" ON "combo_components"("productId");
CREATE INDEX "combo_components_productVariantId_idx" ON "combo_components"("productVariantId");

CREATE TABLE "combo_option_groups" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minSelections" INTEGER NOT NULL DEFAULT 0,
    "maxSelections" INTEGER NOT NULL DEFAULT 1,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "combo_option_groups_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "combo_option_groups_versionId_sortOrder_idx" ON "combo_option_groups"("versionId", "sortOrder");

CREATE TABLE "combo_options" (
    "id" TEXT NOT NULL,
    "optionGroupId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "priceAdjustment" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "combo_options_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "combo_options_optionGroupId_sortOrder_idx" ON "combo_options"("optionGroupId", "sortOrder");
CREATE INDEX "combo_options_productId_idx" ON "combo_options"("productId");
CREATE INDEX "combo_options_productVariantId_idx" ON "combo_options"("productVariantId");

ALTER TABLE "order_items"
  ADD COLUMN "comboId" TEXT,
  ADD COLUMN "comboVersionId" TEXT;

CREATE INDEX "order_items_comboId_idx" ON "order_items"("comboId");
CREATE INDEX "order_items_comboVersionId_idx" ON "order_items"("comboVersionId");

CREATE TABLE "order_item_components" (
    "id" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "comboId" TEXT NOT NULL,
    "comboVersionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "quantityPerCombo" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "productNameSnapshot" TEXT NOT NULL,
    "variantNameSnapshot" TEXT,
    "skuSnapshot" TEXT,
    "unitSnapshot" TEXT,
    "unitCostSnapshot" DOUBLE PRECISION,
    "selectionSnapshot" JSONB,
    "stockExportedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_item_components_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "order_item_components_orderItemId_idx" ON "order_item_components"("orderItemId");
CREATE INDEX "order_item_components_comboId_comboVersionId_idx" ON "order_item_components"("comboId", "comboVersionId");
CREATE INDEX "order_item_components_productId_productVariantId_idx" ON "order_item_components"("productId", "productVariantId");
CREATE INDEX "order_item_components_stockExportedAt_idx" ON "order_item_components"("stockExportedAt");

ALTER TABLE "combos"
  ADD CONSTRAINT "combos_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "combo_versions"
  ADD CONSTRAINT "combo_versions_comboId_fkey"
  FOREIGN KEY ("comboId") REFERENCES "combos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "combo_components"
  ADD CONSTRAINT "combo_components_versionId_fkey"
  FOREIGN KEY ("versionId") REFERENCES "combo_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "combo_components_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "combo_components_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "combo_option_groups"
  ADD CONSTRAINT "combo_option_groups_versionId_fkey"
  FOREIGN KEY ("versionId") REFERENCES "combo_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "combo_options"
  ADD CONSTRAINT "combo_options_optionGroupId_fkey"
  FOREIGN KEY ("optionGroupId") REFERENCES "combo_option_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "combo_options_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "combo_options_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_comboId_fkey"
  FOREIGN KEY ("comboId") REFERENCES "combos"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "order_items_comboVersionId_fkey"
  FOREIGN KEY ("comboVersionId") REFERENCES "combo_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_item_components"
  ADD CONSTRAINT "order_item_components_orderItemId_fkey"
  FOREIGN KEY ("orderItemId") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "order_item_components_comboId_fkey"
  FOREIGN KEY ("comboId") REFERENCES "combos"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "order_item_components_comboVersionId_fkey"
  FOREIGN KEY ("comboVersionId") REFERENCES "combo_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "order_item_components_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "order_item_components_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
