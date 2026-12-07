import { BadRequestException } from '@nestjs/common';
import { SettingsService } from './settings.service';

describe('SettingsService google auth config', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('scopes payment method reads to the actor workspace', async () => {
    const db = {
      paymentMethod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cash-a',
          code: 'SYS_CASH',
          isSystem: true,
          type: 'CASH',
          isActive: true,
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as any;
    const service = new SettingsService(db);

    await service.findAllPaymentMethods({ workspaceId: 'workspace-a' });

    expect(db.paymentMethod.findFirst).toHaveBeenCalledWith({
      where: { code: 'SYS_CASH', workspaceId: 'workspace-a' },
    });
    expect(db.paymentMethod.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: 'workspace-a' } }),
    );
  });

  it('returns branch Sapo location IDs from external entity mapping', async () => {
    const db = {
      branch: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'branch-1', code: 'TH', name: 'Tô Hiếu' },
          { id: 'branch-2', code: 'Q1', name: 'Cầu Giấy' },
        ]),
      },
      externalEntityMap: {
        findMany: jest.fn().mockResolvedValue([{ localId: 'branch-1', externalId: '54943' }]),
      },
    } as any;
    const service = new SettingsService(db);

    const result = await service.findAllBranches('workspace-a');

    expect(db.externalEntityMap.findMany).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace-a',
        provider: 'SAPO',
        entityType: 'LOCATION',
        localId: { in: ['branch-1', 'branch-2'] },
      },
    });
    expect(result.data).toEqual([
      expect.objectContaining({ id: 'branch-1', sapoLocationId: '54943' }),
      expect.objectContaining({ id: 'branch-2', sapoLocationId: null }),
    ]);
  });

  it('Cập nhật bản đồ vị trí nhánh Sapo mà không lưu trữ trên nhánh.', async () => {
    const db = {
      branch: {
        findUnique: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'TH', name: 'Tô Hiếu' }),
        update: jest.fn(async ({ data }) => ({ id: 'branch-1', code: 'TH', ...data })),
      },
      externalEntityMap: {
        deleteMany: jest.fn(),
        upsert: jest.fn(),
      },
    } as any;
    const service = new SettingsService(db);

    await service.updateBranch('branch-1', {
      name: 'Tô Hiếu',
      sapoLocationId: ' 54943 ',
    });

    expect(db.branch.update).toHaveBeenCalledWith({
      where: { id: 'branch-1' },
      data: {
        name: 'Tô Hiếu',
      },
    });
    expect(db.externalEntityMap.upsert).not.toHaveBeenCalled();
  });

  it('normalizes allowed Google domain when a root URL is pasted', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }) => ({ id: 'config-1', ...data })),
      },
    } as any;
    const service = new SettingsService(db);

    const result = await service.updateConfigs({
      googleAuthAllowedDomain: 'https://app.petshophanoi.com/',
    });

    expect(db.systemConfig.create).toHaveBeenCalledWith({
      data: {
        googleAuthAllowedDomain: 'app.petshophanoi.com',
      },
    });
    expect((result.data as any).googleAuthAllowedDomain).toBe('app.petshophanoi.com');
  });

  it('rejects allowed Google domain values with URL paths', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn(),
      },
    } as any;
    const service = new SettingsService(db);

    await expect(
      service.updateConfigs({
        googleAuthAllowedDomain: 'https://app.petshophanoi.com/login',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.systemConfig.update).not.toHaveBeenCalled();
  });

  it('saves a valid order return window in days', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn(async ({ data }) => ({ id: 'config-1', ...data })),
      },
    } as any;
    const service = new SettingsService(db);

    const result = await service.updateConfigs({
      orderReturnWindowDays: 7,
    });

    expect(db.systemConfig.update).toHaveBeenCalledWith({
      where: { id: 'config-1' },
      data: {
        orderReturnWindowDays: 7,
      },
    });
    expect((result.data as any).orderReturnWindowDays).toBe(7);
  });

  it('rejects negative order return window days', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn(),
      },
    } as any;
    const service = new SettingsService(db);

    await expect(
      service.updateConfigs({
        orderReturnWindowDays: -1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.systemConfig.update).not.toHaveBeenCalled();
  });

  it('rejects non-integer order return window days', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn(),
      },
    } as any;
    const service = new SettingsService(db);

    await expect(
      service.updateConfigs({
        orderReturnWindowDays: 1.5,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.systemConfig.update).not.toHaveBeenCalled();
  });

  it('saves loyalty exclusion config and normalizes non-negative numeric fields', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn(async ({ data }) => ({ id: 'config-1', ...data })),
      },
    } as any;
    const service = new SettingsService(db);

    const result = await service.updateConfigs({
      loyaltySpendPerPoint: 10000,
      loyaltyPointValue: 100,
      loyaltyPointExpiryMonths: 6,
      loyaltyTierRetentionMonths: 6,
      loyaltyExcludeDiscountedItems: true,
    });

    expect(db.systemConfig.update).toHaveBeenCalledWith({
      where: { id: 'config-1' },
      data: {
        loyaltySpendPerPoint: 10000,
        loyaltyPointValue: 100,
        loyaltyPointExpiryMonths: 6,
        loyaltyTierRetentionMonths: 6,
        loyaltyExcludeDiscountedItems: true,
      },
    });
    expect((result.data as any).loyaltyExcludeDiscountedItems).toBe(true);
  });

  it('rejects negative loyalty config values', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn(),
      },
    } as any;
    const service = new SettingsService(db);

    await expect(
      service.updateConfigs({
        loyaltySpendPerPoint: -1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.systemConfig.update).not.toHaveBeenCalled();
  });

  it('creates a Google Drive OAuth URL with offline Drive consent', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({
          googleAuthEnabled: true,
          googleAuthClientId: 'google-client-id',
          googleAuthClientSecretEnc: 'encrypted-secret',
        }),
      },
    } as any;
    const service = new SettingsService(db);
    jest
      .spyOn(require('../../common/utils/secret-box.util.js'), 'decryptSecret')
      .mockReturnValue('google-client-secret');
    jest.spyOn(service as any, 'getApiBaseUrl').mockReturnValue('http://localhost:3001');
    jest.spyOn(service as any, 'createGoogleDriveOAuthClient').mockResolvedValue({
      client: {
        generateAuthUrl: jest.fn().mockReturnValue('https://accounts.google.test/oauth'),
      },
    });

    const result = await service.createGoogleDriveOAuthUrl('state-1');

    expect(result).toBe('https://accounts.google.test/oauth');
    expect((service as any).createGoogleDriveOAuthClient).toHaveBeenCalledWith();
  });

  it('saves Google Drive OAuth refresh token and email', async () => {
    const previousEncryptionKey = process.env['APP_SECRET_ENCRYPTION_KEY'];
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'settings-service-test-key';
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn().mockResolvedValue({ id: 'config-1' }),
      },
    } as any;
    const service = new SettingsService(db);
    jest.spyOn(service as any, 'createGoogleDriveOAuthClient').mockResolvedValue({
      client: {
        getToken: jest.fn().mockResolvedValue({
          tokens: {
            refresh_token: 'refresh-token-1',
            id_token: 'id-token-1',
          },
        }),
        verifyIdToken: jest.fn().mockResolvedValue({
          getPayload: () => ({
            email: 'owner@gmail.com',
            email_verified: true,
          }),
        }),
      },
      config: { clientId: 'google-client-id' },
    });

    await service.connectGoogleDriveOAuthWithCode('code-1');

    expect(db.systemConfig.update).toHaveBeenCalledWith({
      where: { id: 'config-1' },
      data: {
        googleDriveAuthMode: 'OAUTH',
        googleDriveOAuthRefreshTokenEnc: expect.any(String),
        googleDriveOAuthEmail: 'owner@gmail.com',
        googleDriveClientEmail: 'owner@gmail.com',
      },
    });
    if (previousEncryptionKey === undefined) {
      delete process.env['APP_SECRET_ENCRYPTION_KEY'];
    } else {
      process.env['APP_SECRET_ENCRYPTION_KEY'] = previousEncryptionKey;
    }
  });

  it('rejects Google Drive OAuth callback without a refresh token', async () => {
    const service = new SettingsService({} as any);
    jest.spyOn(service as any, 'createGoogleDriveOAuthClient').mockResolvedValue({
      client: {
        getToken: jest.fn().mockResolvedValue({
          tokens: {
            id_token: 'id-token-1',
          },
        }),
      },
      config: { clientId: 'google-client-id' },
    });

    await expect(service.connectGoogleDriveOAuthWithCode('code-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('disconnects Google Drive OAuth credentials', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({ id: 'config-1' }),
        update: jest.fn().mockResolvedValue({ id: 'config-1' }),
      },
    } as any;
    const service = new SettingsService(db);

    await service.disconnectGoogleDriveOAuth();

    expect(db.systemConfig.update).toHaveBeenCalledWith({
      where: { id: 'config-1' },
      data: {
        googleDriveOAuthRefreshTokenEnc: null,
        googleDriveOAuthEmail: null,
        googleDriveClientEmail: null,
      },
    });
  });
});

describe('Xây dựng thương hiệu công khai của SettingService', () => {
  it('Chỉ trả về các trường thông tin thương hiệu công khai an toàn từ cấu hình hệ thống', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({
          shopName: 'Cutepets',
          shopLogo: 'https://cdn.example/logo.png',
          googleAuthClientSecretEnc: 'secret',
        }),
      },
    } as any;
    const service = new SettingsService(db);

    await expect(service.getPublicBranding()).resolves.toEqual({
      success: true,
      data: {
        shopName: 'Cutepets',
        shopLogo: 'https://cdn.example/logo.png',
      },
    });
    expect(db.systemConfig.findFirst).toHaveBeenCalledWith({
      select: {
        shopName: true,
        shopLogo: true,
      },
    });
  });

  it('Khi thương hiệu công khai không có thông tin, hệ thống sẽ chuyển về tên ShopName', async () => {
    const db = {
      systemConfig: {
        findFirst: jest.fn().mockResolvedValue({
          shopName: '   ',
          shopLogo: '',
        }),
      },
    } as any;
    const service = new SettingsService(db);

    await expect(service.getPublicBranding()).resolves.toEqual({
      success: true,
      data: {
        shopName: 'PetShop',
        shopLogo: null,
      },
    });
  });
});
