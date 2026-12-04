-- Move the last product-level conversion settings to a dedicated variant before
-- removing the obsolete product columns. The earlier migration has already
-- created a base variant for products that did not have one.
DO $$
DECLARE
  product_record RECORD;
  base_variant RECORD;
  conversion_rate DOUBLE PRECISION;
BEGIN
  FOR product_record IN
    SELECT
      p."id",
      p."name",
      p."price",
      p."costPrice",
      p."image",
      p."isActive",
      p."conversionRate",
      p."conversionUnit",
      p."minStock",
      p."unit"
    FROM "products" AS p
    WHERE p."conversionRate" IS NOT NULL
      AND p."conversionRate" > 0
      AND NULLIF(BTRIM(p."conversionUnit"), '') IS NOT NULL
  LOOP
    SELECT v.*
    INTO base_variant
    FROM "product_variants" AS v
    WHERE v."productId" = product_record."id"
      AND (v."conversions" IS NULL OR v."conversions" NOT LIKE '%"unit"%')
    ORDER BY v."createdAt" ASC
    LIMIT 1;

    conversion_rate := product_record."conversionRate";

    IF base_variant."id" IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM "product_variants" AS existing_conversion
         WHERE existing_conversion."productId" = product_record."id"
           AND existing_conversion."conversions" LIKE '%"unit":"' || product_record."conversionUnit" || '"%'
       )
    THEN
      INSERT INTO "product_variants" (
        "id",
        "productId",
        "name",
        "variantLabel",
        "unitLabel",
        "price",
        "isActive",
        "createdAt",
        "updatedAt",
        "unit",
        "minStock",
        "costPrice",
        "image",
        "conversions"
      )
      VALUES (
        md5(product_record."id" || ':legacy-conversion:' || clock_timestamp()::text || ':' || random()::text),
        product_record."id",
        product_record."name" || ' - ' || product_record."conversionUnit",
        NULL,
        product_record."conversionUnit",
        product_record."price" * conversion_rate,
        product_record."isActive",
        clock_timestamp(),
        clock_timestamp(),
        product_record."conversionUnit",
        COALESCE(product_record."minStock", 5),
        CASE
          WHEN product_record."costPrice" IS NULL THEN NULL
          ELSE product_record."costPrice" * conversion_rate
        END,
        product_record."image",
        jsonb_build_object(
          'rate', conversion_rate,
          'unit', product_record."conversionUnit",
          'sourceSku', base_variant."sku"
        )::text
      );
    END IF;
  END LOOP;
END $$;

ALTER TABLE "products"
  DROP COLUMN IF EXISTS "sku",
  DROP COLUMN IF EXISTS "groupCode",
  DROP COLUMN IF EXISTS "barcode",
  DROP COLUMN IF EXISTS "unit",
  DROP COLUMN IF EXISTS "minStock",
  DROP COLUMN IF EXISTS "weight",
  DROP COLUMN IF EXISTS "lastCountShift",
  DROP COLUMN IF EXISTS "conversionRate",
  DROP COLUMN IF EXISTS "conversionUnit";
