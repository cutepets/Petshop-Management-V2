import { PrismaClient } from '@prisma/client';

type WorkspaceOwnedTable = {
  table: string;
  model: string;
  required?: boolean;
};

type AuditIssue = {
  model: string;
  table: string;
  count: number;
  detail: string;
};

const prisma = new PrismaClient();

const workspaceOwnedTables: WorkspaceOwnedTable[] = [
  { model: 'CustomerGroup', table: 'customer_groups' },
  { model: 'Product', table: 'products' },
  { model: 'Service', table: 'services' },
  { model: 'Promotion', table: 'promotions' },
  { model: 'Supplier', table: 'suppliers' },
  { model: 'PaymentMethod', table: 'payment_methods' },
  { model: 'AiDefinition', table: 'ai_definitions' },
  { model: 'AiConversation', table: 'ai_conversations' },
  { model: 'AiRun', table: 'ai_runs' },
  { model: 'AiToolTrace', table: 'ai_tool_traces' },
  { model: 'AiMutationExecution', table: 'ai_mutation_executions' },
  { model: 'SystemConfig', table: 'system_configs' },
  { model: 'StoredAsset', table: 'stored_assets' },
  { model: 'Category', table: 'categories' },
  { model: 'Brand', table: 'brands' },
  { model: 'Unit', table: 'units' },
  { model: 'PriceBook', table: 'price_books' },
  { model: 'ExternalConnection', table: 'external_connections' },
  { model: 'ExternalEntityMap', table: 'external_entity_maps' },
  { model: 'ExternalSyncEvent', table: 'external_sync_events' },
  { model: 'ExternalSyncConflict', table: 'external_sync_conflicts' },
  // Activity logs can be system-level during bootstrap; report them separately.
  { model: 'ActivityLog', table: 'activity_logs', required: false },
];

const pendingTenantTables = [
  { model: 'CashbookCategory', table: 'cashbook_categories' },
  { model: 'BankTransferAccount', table: 'bank_transfer_accounts' },
  { model: 'PaymentWebhookSecret', table: 'payment_webhook_secrets' },
  { model: 'PrintTemplate', table: 'print_templates' },
  { model: 'ModuleConfig', table: 'module_configs' },
];

const branchOwnedTables = [
  ['Customer', 'customers'],
  ['Pet', 'pets'],
  ['Order', 'orders'],
  ['StockReceipt', 'stock_receipts'],
  ['GroomingSession', 'grooming_sessions'],
  ['HotelStay', 'hotel_stays'],
  ['Transaction', 'transactions'],
  ['ServicePrepayment', 'service_prepayments'],
  ['SupplierPayment', 'supplier_payments'],
  ['SupplierReturn', 'supplier_returns'],
  ['SupplierReturnRefund', 'supplier_return_refunds'],
  ['ProductSalesDaily', 'product_sales_daily'],
  ['PaymentIntent', 'payment_intents'],
  ['StockTransaction', 'stock_transactions'],
  ['Equipment', 'equipments'],
] as const;

const businessKeys = [
  ['Product', 'products', 'sku'],
  ['Product', 'products', 'groupCode'],
  ['Product', 'products', 'barcode'],
  ['Service', 'services', 'code'],
  ['Promotion', 'promotions', 'code'],
  ['PaymentMethod', 'payment_methods', 'code'],
  ['ExternalConnection', 'external_connections', 'tenantDomain'],
] as const;

async function tableExists(table: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = '${table}'
     ) AS exists`,
  );
  return Boolean(rows[0]?.exists);
}

async function columnExists(table: string, column: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
     ) AS exists`,
  );
  return Boolean(rows[0]?.exists);
}

async function count(sql: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ count: bigint | number | string }>>(sql);
  return Number(rows[0]?.count ?? 0);
}

async function run() {
  const workspaceCount = await count('SELECT COUNT(*) FROM "workspaces"');
  const workspaceIssues: AuditIssue[] = [];
  const branchIssues: AuditIssue[] = [];
  const duplicateIssues: AuditIssue[] = [];
  const crossWorkspaceIssues: AuditIssue[] = [];
  const pending = [] as Array<{ model: string; table: string; rows: number; reason: string }>;

  for (const item of workspaceOwnedTables) {
    if (!(await tableExists(item.table))) continue;

    const nullCount = await count(
      `SELECT COUNT(*) FROM "${item.table}" WHERE "workspaceId" IS NULL`,
    );
    const orphanCount = await count(`
      SELECT COUNT(*)
      FROM "${item.table}" AS records
      LEFT JOIN "workspaces" AS workspaces ON workspaces.id = records."workspaceId"
      WHERE records."workspaceId" IS NOT NULL AND workspaces.id IS NULL
    `);

    if (nullCount > 0) {
      workspaceIssues.push({
        model: item.model,
        table: item.table,
        count: nullCount,
        detail:
          item.required === false
            ? 'workspaceId is nullable by contract'
            : 'records still need tenant backfill',
      });
    }
    if (orphanCount > 0) {
      workspaceIssues.push({
        model: item.model,
        table: item.table,
        count: orphanCount,
        detail: 'workspaceId references a missing workspace',
      });
    }
  }

  for (const [model, table, field] of businessKeys) {
    if (!(await tableExists(table)) || !(await columnExists(table, field))) continue;
    const duplicateCount = await count(`
      SELECT COUNT(*)
      FROM (
        SELECT "workspaceId", "${field}"
        FROM "${table}"
        WHERE "workspaceId" IS NOT NULL
          AND "${field}" IS NOT NULL
          AND BTRIM("${field}"::text) <> ''
        GROUP BY "workspaceId", "${field}"
        HAVING COUNT(*) > 1
      ) AS duplicates
    `);
    if (duplicateCount > 0)
      duplicateIssues.push({
        model,
        table,
        count: duplicateCount,
        detail: `duplicate ${field} values inside a workspace`,
      });
  }

  for (const [model, table] of branchOwnedTables) {
    if (!(await tableExists(table)) || !(await columnExists(table, 'branchId'))) continue;
    const orphanCount = await count(`
      SELECT COUNT(*)
      FROM "${table}" AS records
      LEFT JOIN "branches" AS branches ON branches.id = records."branchId"
      WHERE records."branchId" IS NOT NULL AND branches.id IS NULL
    `);
    if (orphanCount > 0)
      branchIssues.push({
        model,
        table,
        count: orphanCount,
        detail: 'branchId references a missing branch',
      });
  }

  const relationChecks = [
    {
      model: 'AiRun',
      table: 'ai_runs',
      detail: 'conversation workspace differs from run workspace',
      sql: `SELECT COUNT(*) FROM "ai_runs" AS runs
        JOIN "ai_conversations" AS conversations ON conversations.id = runs."conversationId"
        WHERE runs."workspaceId" IS DISTINCT FROM conversations."workspaceId"`,
    },
    {
      model: 'AiToolTrace',
      table: 'ai_tool_traces',
      detail: 'run workspace differs from trace workspace',
      sql: `SELECT COUNT(*) FROM "ai_tool_traces" AS traces
        JOIN "ai_runs" AS runs ON runs.id = traces."runId"
        WHERE traces."workspaceId" IS DISTINCT FROM runs."workspaceId"`,
    },
    {
      model: 'PaymentIntent',
      table: 'payment_intents',
      detail: 'branch workspace differs from payment method workspace',
      sql: `SELECT COUNT(*) FROM "payment_intents" AS intents
        JOIN "branches" AS branches ON branches.id = intents."branchId"
        JOIN "payment_methods" AS methods ON methods.id = intents."paymentMethodId"
        WHERE methods."workspaceId" IS DISTINCT FROM branches."workspaceId"`,
    },
  ];

  for (const check of relationChecks) {
    if (!(await tableExists(check.table))) continue;
    const relationCount = await count(check.sql);
    if (relationCount > 0)
      crossWorkspaceIssues.push({
        model: check.model,
        table: check.table,
        count: relationCount,
        detail: check.detail,
      });
  }

  for (const item of pendingTenantTables) {
    if (!(await tableExists(item.table))) continue;
    const rows = await count(`SELECT COUNT(*) FROM "${item.table}"`);
    const hasWorkspaceId = await columnExists(item.table, 'workspaceId');
    if (!hasWorkspaceId)
      pending.push({
        model: item.model,
        table: item.table,
        rows,
        reason: 'table has no workspaceId column',
      });
  }

  const report = {
    generatedAt: new Date().toISOString(),
    workspaceCount,
    workspaceOwned: workspaceIssues,
    branchOwned: branchIssues,
    duplicateBusinessKeys: duplicateIssues,
    crossWorkspace: crossWorkspaceIssues,
    pendingTenantTables: pending,
    summary: {
      dataIssues:
        workspaceIssues.filter(
          (item) => item.count > 0 && !item.detail.includes('nullable by contract'),
        ).length +
        branchIssues.length +
        duplicateIssues.length +
        crossWorkspaceIssues.length,
      pendingSchemaItems: pending.length,
    },
  };

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('Tenant scope audit');
    console.log(JSON.stringify(report, null, 2));
  }

  if (
    report.summary.dataIssues > 0 ||
    (process.argv.includes('--strict') && report.summary.pendingSchemaItems > 0)
  ) {
    process.exitCode = 1;
  }
}

run()
  .catch((error) => {
    console.error('Tenant scope audit failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
