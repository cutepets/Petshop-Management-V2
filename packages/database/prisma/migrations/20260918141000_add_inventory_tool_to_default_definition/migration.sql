-- Make the new canonical inventory tool available to existing general assistants.
UPDATE "ai_definitions"
SET
  "allowedToolNames" = CASE
    WHEN "allowedToolNames" @> '["get_product_inventory"]'::jsonb THEN "allowedToolNames"
    ELSE "allowedToolNames" || '["get_product_inventory"]'::jsonb
  END,
  "systemPrompt" = CASE
    WHEN "systemPrompt" LIKE '%get_product_inventory%' THEN "systemPrompt"
    ELSE "systemPrompt" || ' For stock questions always use get_product_inventory, identify the exact product or variant and branch, and distinguish on-hand, reserved, sellable available, and incoming quantities.'
  END,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'assistant.general' AND "source" = 'SYSTEM';
