UPDATE "ai_definitions"
SET "workspaceId" = 'workspace_default'
WHERE "workspaceId" IS NULL;
