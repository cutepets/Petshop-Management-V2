import { Prisma, PrismaClient } from '@prisma/client';

const db = new PrismaClient();

async function readWorkspaceContext(workspaceId: string) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT set_config('app.workspace_id', ${workspaceId}, true)`);
    const rows = await tx.$queryRaw<Array<{ workspaceId: string | null }>>(
      Prisma.sql`SELECT current_setting('app.workspace_id', true) AS "workspaceId"`,
    );
    const visibleRows = await tx.$queryRaw<Array<{ count: bigint }>>(
      Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "customers" WHERE "workspaceId" = current_setting('app.workspace_id', true)`,
    );

    return {
      workspaceId: rows[0]?.workspaceId ?? null,
      visibleCustomerCount: Number(visibleRows[0]?.count ?? 0),
    };
  });
}

async function main() {
  const workspaces = await db.workspace.findMany({
    select: { id: true },
    orderBy: { id: 'asc' },
    take: 2,
  });
  if (workspaces.length < 1) throw new Error('RLS pilot requires at least one workspace');

  const first = workspaces[0].id;
  const second = workspaces[1]?.id ?? `${first}:pilot-second`;
  const [firstResult, secondResult] = await Promise.all([
    readWorkspaceContext(first),
    readWorkspaceContext(second),
  ]);

  if (firstResult.workspaceId !== first)
    throw new Error('First transaction lost its workspace context');
  if (secondResult.workspaceId !== second)
    throw new Error('Second transaction lost its workspace context');

  const outsideRows = await db.$queryRaw<Array<{ workspaceId: string | null }>>(
    Prisma.sql`SELECT current_setting('app.workspace_id', true) AS "workspaceId"`,
  );
  const outsideWorkspaceId = outsideRows[0]?.workspaceId ?? null;
  if (outsideWorkspaceId)
    throw new Error(
      `Workspace context leaked outside the transaction: ${JSON.stringify(outsideRows)}`,
    );

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        checks: [
          'transaction-local workspace setting',
          'parallel transaction isolation',
          'pooled connection context reset',
        ],
        transactions: {
          first: firstResult,
          second: secondResult,
        },
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
