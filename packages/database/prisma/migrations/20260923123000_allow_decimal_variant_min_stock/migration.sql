ALTER TABLE "product_variants"
  ALTER COLUMN "minStock" TYPE DOUBLE PRECISION
  USING "minStock"::double precision;
