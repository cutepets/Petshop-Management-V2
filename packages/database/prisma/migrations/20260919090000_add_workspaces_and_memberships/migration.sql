CREATE TABLE "workspaces" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "plan" TEXT NOT NULL DEFAULT 'STARTER',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "locale" TEXT NOT NULL DEFAULT 'vi-VN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces"("slug");
CREATE INDEX "workspaces_status_idx" ON "workspaces"("status");

CREATE TABLE "workspace_memberships" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isOwner" BOOLEAN NOT NULL DEFAULT false,
    "invitedAt" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "workspace_memberships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "workspace_memberships_workspaceId_userId_key"
    ON "workspace_memberships"("workspaceId", "userId");
CREATE INDEX "workspace_memberships_userId_status_idx"
    ON "workspace_memberships"("userId", "status");
CREATE INDEX "workspace_memberships_workspaceId_status_idx"
    ON "workspace_memberships"("workspaceId", "status");

INSERT INTO "workspaces" ("id", "slug", "name", "status", "plan", "timezone", "locale", "updatedAt")
VALUES ('workspace_default', 'default', 'Petshop Default', 'ACTIVE', 'STARTER', 'Asia/Ho_Chi_Minh', 'vi-VN', CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

ALTER TABLE "branches" ADD COLUMN "workspaceId" TEXT;
UPDATE "branches"
SET "workspaceId" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'default')
WHERE "workspaceId" IS NULL;
ALTER TABLE "branches" ALTER COLUMN "workspaceId" SET NOT NULL;

INSERT INTO "workspace_memberships" (
    "id", "workspaceId", "userId", "roleId", "status", "isOwner", "joinedAt", "createdAt", "updatedAt"
)
SELECT
    CONCAT('membership_', SUBSTRING(MD5(w."id" || ':' || u."id") FROM 1 FOR 24)),
    w."id",
    u."id",
    u."roleId",
    'ACTIVE',
    CASE WHEN u."role" = 'SUPER_ADMIN' OR r."code" = 'SUPER_ADMIN' THEN true ELSE false END,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "users" u
CROSS JOIN "workspaces" w
LEFT JOIN "roles" r ON r."id" = u."roleId"
WHERE w."slug" = 'default'
ON CONFLICT ("workspaceId", "userId") DO NOTHING;

ALTER TABLE "branches"
    ADD CONSTRAINT "branches_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "workspace_memberships"
    ADD CONSTRAINT "workspace_memberships_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_memberships"
    ADD CONSTRAINT "workspace_memberships_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_memberships"
    ADD CONSTRAINT "workspace_memberships_roleId_fkey"
    FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "branches_workspaceId_idx" ON "branches"("workspaceId");
