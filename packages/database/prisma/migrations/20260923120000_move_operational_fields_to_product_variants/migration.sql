ALTER TABLE "product_variants"
  ADD COLUMN IF NOT EXISTS "unit" TEXT,
  ADD COLUMN IF NOT EXISTS "weight" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "minStock" INTEGER,
  ADD COLUMN IF NOT EXISTS "lastCountShift" "StockCountShift";

UPDATE "product_variants" AS variant
SET
  "unit" = COALESCE(variant."unit", product."unit"),
  "weight" = COALESCE(variant."weight", product."weight"),
  "minStock" = COALESCE(variant."minStock", product."minStock", 5),
  "lastCountShift" = COALESCE(variant."lastCountShift", product."lastCountShift")
FROM "products" AS product
WHERE product."id" = variant."productId";

UPDATE "product_variants"
SET "minStock" = 5
WHERE "minStock" IS NULL;

ALTER TABLE "product_variants"
  ALTER COLUMN "minStock" SET DEFAULT 5,
  ALTER COLUMN "minStock" SET NOT NULL;

INSERT INTO "product_variants" (
  "id",
  "productId",
  "name",
  "sku",
  "price",
  "isActive",
  "createdAt",
  "updatedAt",
  "barcode",
  "unit",
  "weight",
  "minStock",
  "lastCountShift",
  "costPrice",
  "image"
)
SELECT
  md5(product."id" || ':' || clock_timestamp()::text || ':' || random()::text),
  product."id",
  product."name",
  CASE
    WHEN product."sku" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "product_variants" AS existing WHERE existing."sku" = product."sku"
      )
    THEN product."sku"
    ELSE NULL
  END,
  product."price",
  product."isActive",
  product."createdAt",
  product."updatedAt",
  product."barcode",
  product."unit",
  product."weight",
  product."minStock",
  product."lastCountShift",
  product."costPrice",
  product."image"
FROM "products" AS product
WHERE NOT EXISTS (
  SELECT 1 FROM "product_variants" AS existing WHERE existing."productId" = product."id"
);
