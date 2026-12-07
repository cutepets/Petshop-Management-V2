import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

async function run() {
  const suffix = randomUUID().slice(0, 8);
  const workspaceA = `matrix-a-${suffix}`;
  const workspaceB = `matrix-b-${suffix}`;
  const sharedCode = `MATRIX-${suffix}`;

  await prisma.$transaction(async (tx) => {
    const [a, b] = await Promise.all([
      tx.workspace.create({
        data: { id: workspaceA, slug: workspaceA, name: 'Isolation Matrix A' },
      }),
      tx.workspace.create({
        data: { id: workspaceB, slug: workspaceB, name: 'Isolation Matrix B' },
      }),
    ]);

    const [branchA, branchB] = await Promise.all([
      tx.branch.create({
        data: { id: `branch-${workspaceA}`, workspaceId: a.id, code: 'MAIN', name: 'Main A' },
      }),
      tx.branch.create({
        data: { id: `branch-${workspaceB}`, workspaceId: b.id, code: 'MAIN', name: 'Main B' },
      }),
    ]);

    const [methodA, methodB] = await Promise.all([
      tx.paymentMethod.create({
        data: {
          id: `method-${workspaceA}`,
          workspaceId: a.id,
          code: sharedCode,
          name: 'Matrix A',
          type: 'CASH',
        },
      }),
      tx.paymentMethod.create({
        data: {
          id: `method-${workspaceB}`,
          workspaceId: b.id,
          code: sharedCode,
          name: 'Matrix B',
          type: 'CASH',
        },
      }),
    ]);

    const [moduleA, moduleB] = await Promise.all([
      tx.moduleConfig.create({
        data: {
          id: `module-${workspaceA}`,
          workspaceId: a.id,
          key: 'matrix',
          displayName: 'Matrix A',
        },
      }),
      tx.moduleConfig.create({
        data: {
          id: `module-${workspaceB}`,
          workspaceId: b.id,
          key: 'matrix',
          displayName: 'Matrix B',
        },
      }),
    ]);

    const [templateA, templateB] = await Promise.all([
      tx.printTemplate.create({
        data: {
          id: `template-${workspaceA}`,
          workspaceId: a.id,
          type: 'matrix',
          name: 'Matrix A',
          content: 'A',
          paperSize: 'A4',
        },
      }),
      tx.printTemplate.create({
        data: {
          id: `template-${workspaceB}`,
          workspaceId: b.id,
          type: 'matrix',
          name: 'Matrix B',
          content: 'B',
          paperSize: 'A4',
        },
      }),
    ]);

    const [categoryA, categoryB] = await Promise.all([
      tx.cashbookCategory.create({
        data: { id: `category-${workspaceA}`, workspaceId: a.id, type: 'INCOME', name: 'Matrix' },
      }),
      tx.cashbookCategory.create({
        data: { id: `category-${workspaceB}`, workspaceId: b.id, type: 'INCOME', name: 'Matrix' },
      }),
    ]);

    const [secretA, secretB] = await Promise.all([
      tx.paymentWebhookSecret.create({
        data: {
          id: `secret-${workspaceA}`,
          workspaceId: a.id,
          provider: 'matrix',
          name: 'default',
          secretHash: `hash-${workspaceA}`,
          secretPreview: 'A',
        },
      }),
      tx.paymentWebhookSecret.create({
        data: {
          id: `secret-${workspaceB}`,
          workspaceId: b.id,
          provider: 'matrix',
          name: 'default',
          secretHash: `hash-${workspaceB}`,
          secretPreview: 'B',
        },
      }),
    ]);

    const methodsForA = await tx.paymentMethod.findMany({ where: { workspaceId: a.id } });
    if (methodsForA.some((item) => item.id === methodB.id) || methodsForA.length !== 1) {
      throw new Error('workspace A read returned workspace B payment data');
    }

    const crossWorkspaceUpdates = await Promise.all([
      tx.paymentMethod.updateMany({
        where: { id: methodB.id, workspaceId: a.id },
        data: { name: 'should-not-update' },
      }),
      tx.moduleConfig.updateMany({
        where: { id: moduleB.id, workspaceId: a.id },
        data: { displayName: 'should-not-update' },
      }),
      tx.printTemplate.updateMany({
        where: { id: templateB.id, workspaceId: a.id },
        data: { content: 'should-not-update' },
      }),
      tx.cashbookCategory.updateMany({
        where: { id: categoryB.id, workspaceId: a.id },
        data: { name: 'should-not-update' },
      }),
      tx.paymentWebhookSecret.updateMany({
        where: { id: secretB.id, workspaceId: a.id },
        data: { secretPreview: 'should-not-update' },
      }),
    ]);
    if (crossWorkspaceUpdates.some((result) => result.count !== 0)) {
      throw new Error('cross-workspace update changed a record');
    }

    const crossWorkspaceDeletes = await Promise.all([
      tx.paymentMethod.deleteMany({ where: { id: methodB.id, workspaceId: a.id } }),
      tx.moduleConfig.deleteMany({ where: { id: moduleB.id, workspaceId: a.id } }),
      tx.printTemplate.deleteMany({ where: { id: templateB.id, workspaceId: a.id } }),
      tx.cashbookCategory.deleteMany({ where: { id: categoryB.id, workspaceId: a.id } }),
      tx.paymentWebhookSecret.deleteMany({ where: { id: secretB.id, workspaceId: a.id } }),
    ]);
    if (crossWorkspaceDeletes.some((result) => result.count !== 0)) {
      throw new Error('cross-workspace delete changed a record');
    }

    const [
      stillThereBranch,
      stillThereMethod,
      stillThereModule,
      stillThereTemplate,
      stillThereCategory,
      stillThereSecret,
    ] = await Promise.all([
      tx.branch.findUnique({ where: { id: branchB.id } }),
      tx.paymentMethod.findUnique({ where: { id: methodB.id } }),
      tx.moduleConfig.findUnique({ where: { id: moduleB.id } }),
      tx.printTemplate.findUnique({ where: { id: templateB.id } }),
      tx.cashbookCategory.findUnique({ where: { id: categoryB.id } }),
      tx.paymentWebhookSecret.findUnique({ where: { id: secretB.id } }),
    ]);
    if (
      !stillThereBranch ||
      !stillThereMethod ||
      !stillThereModule ||
      !stillThereTemplate ||
      !stillThereCategory ||
      !stillThereSecret
    ) {
      throw new Error('cross-workspace predicate test removed workspace B data');
    }

    await Promise.all([
      tx.paymentMethod.delete({ where: { id: methodA.id } }),
      tx.paymentMethod.delete({ where: { id: methodB.id } }),
      tx.moduleConfig.delete({ where: { id: moduleA.id } }),
      tx.moduleConfig.delete({ where: { id: moduleB.id } }),
      tx.printTemplate.delete({ where: { id: templateA.id } }),
      tx.printTemplate.delete({ where: { id: templateB.id } }),
      tx.cashbookCategory.delete({ where: { id: categoryA.id } }),
      tx.cashbookCategory.delete({ where: { id: categoryB.id } }),
      tx.paymentWebhookSecret.delete({ where: { id: secretA.id } }),
      tx.paymentWebhookSecret.delete({ where: { id: secretB.id } }),
      tx.branch.delete({ where: { id: branchA.id } }),
      tx.branch.delete({ where: { id: branchB.id } }),
      tx.workspace.delete({ where: { id: a.id } }),
      tx.workspace.delete({ where: { id: b.id } }),
    ]);
  });

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        checks: [
          'same business keys per workspace',
          'workspace-scoped reads',
          'cross-workspace update denial',
          'cross-workspace delete denial',
          'foreign-key cleanup',
        ],
      },
      null,
      2,
    ),
  );
}

run()
  .catch((error) => {
    console.error(
      'Tenant isolation matrix failed:',
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
