import { BadRequestException, ConflictException } from '@nestjs/common';
import { AiAssignmentService } from './ai-assignment.service';

const account = {
  id: 'account-1',
  username: 'staff.one',
  fullName: 'Staff One',
  email: 'staff@example.com',
  phone: '0900000000',
  status: 'WORKING',
  branch: { id: 'branch-1', name: 'Main' },
};

const assignment = (overrides: Record<string, unknown> = {}) => ({
  id: 'assignment-1',
  accountUserId: account.id,
  definitionId: 'definition-1',
  priority: 1,
  enabled: true,
  assignedBy: 'admin-1',
  definition: {
    id: 'definition-1',
    key: 'assistant.general',
    name: 'General',
    description: null,
    provider: 'mock',
    model: 'default',
    enabled: true,
    source: 'SYSTEM',
  },
  accountUser: account,
  ...overrides,
});

function buildService() {
  const db = {
    user: {
      findUnique: jest.fn().mockResolvedValue(account),
      findMany: jest.fn().mockResolvedValue([account]),
    },
    aiDefinition: {
      findUnique: jest.fn().mockResolvedValue({ id: 'definition-1', enabled: true }),
    },
    aiAccountAssignment: {
      findMany: jest.fn().mockResolvedValue([assignment()]),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(assignment()),
      update: jest.fn().mockResolvedValue(assignment()),
      delete: jest.fn().mockResolvedValue(undefined),
    },
    activityLog: { create: jest.fn().mockResolvedValue(undefined) },
    $transaction: jest.fn(async (callback) =>
      callback({
        aiAccountAssignment: {
          findMany: jest.fn().mockResolvedValue([]),
          update: jest.fn().mockResolvedValue(undefined),
          delete: jest.fn().mockResolvedValue(undefined),
        },
      }),
    ),
  };
  return { service: new AiAssignmentService(db as any), db };
}

describe('AiAssignmentService', () => {
  it('appends a new assignment after the current highest priority', async () => {
    const { service, db } = buildService();
    db.aiAccountAssignment.findFirst.mockResolvedValue({ priority: 2 });

    await service.create(
      { userId: 'admin-1' },
      { accountId: account.id, definitionId: 'definition-1' },
    );

    expect(db.aiAccountAssignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountUserId: account.id,
          priority: 3,
          assignedBy: 'admin-1',
        }),
      }),
    );
  });

  it('rejects duplicate assignments', async () => {
    const { service, db } = buildService();
    db.aiAccountAssignment.findUnique.mockResolvedValue(assignment());

    await expect(
      service.create(
        { userId: 'admin-1' },
        { accountId: account.id, definitionId: 'definition-1' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects an incomplete reorder payload', async () => {
    const { service, db } = buildService();
    db.aiAccountAssignment.findMany.mockResolvedValue([
      assignment(),
      assignment({ id: 'assignment-2', priority: 2 }),
    ]);

    await expect(
      service.reorder(
        { userId: 'admin-1' },
        { accountId: account.id, orderedAssignmentIds: ['assignment-1'] },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('searches accounts without exposing password fields', async () => {
    const { service, db } = buildService();

    const result = await service.searchAccounts('staff');

    expect(result).toEqual([account]);
    expect(db.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.not.objectContaining({ passwordHash: expect.anything() }),
      }),
    );
  });

  it('rejects inactive accounts before listing assignments', async () => {
    const { service, db } = buildService();
    db.user.findUnique.mockResolvedValue({ ...account, status: 'RESIGNED' });

    await expect(service.list(account.id)).rejects.toThrow('Inactive accounts');
  });
});
