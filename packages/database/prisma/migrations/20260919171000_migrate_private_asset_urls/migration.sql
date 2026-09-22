UPDATE "stored_assets"
SET "url" = regexp_replace(
  "url",
  '/api/storage/assets/([^/]+)/content$',
  '/api/storage/assets/private/\\1/content'
)
WHERE "visibility" = 'PRIVATE'
  AND "url" NOT LIKE '%/api/storage/assets/private/%';
