import { vi } from 'vitest';
vi.mock('../../common/utils/upload.util.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../common/utils/upload.util.js')>();
  return {
    ...actual,
    createDiskUploadOptions: vi.fn(() => ({})),
    createMemoryUploadOptions: vi.fn(() => ({})),
    validateUploadedFile: vi.fn(),
    deleteUploadedFile: vi.fn(),
  };
});

import { PetController } from './pet.controller';
import { validateUploadedFile } from '../../common/utils/upload.util.js';

const mockedValidateUploadedFile = vi.mocked(validateUploadedFile);
const makeStorageService = () => ({
  uploadAsset: vi.fn().mockResolvedValue({
    id: 'asset-1',
    url: 'http://localhost:3001/api/storage/assets/asset-1/content',
    reused: false,
  }),
  unbindAssetReference: vi.fn(),
});

const makeActor = () => ({
  userId: 'user-1',
  role: 'STAFF',
  permissions: ['pet.update'],
  branchId: 'branch-1',
  authorizedBranchIds: ['branch-1'],
});

describe('PetController uploads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispatches UpdatePetAvatarCommand after validating the uploaded avatar', async () => {
    const commandBus = {
      execute: vi.fn().mockResolvedValue({ success: true, data: { id: 'pet-1' } }),
    };
    const queryBus = { execute: vi.fn() };
    const storageService = makeStorageService();
    const controller = new PetController(commandBus as any, queryBus as any, storageService as any);
    const file = {
      filename: 'avatar.png',
      originalname: 'avatar.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('avatar'),
    } as Express.Multer.File;

    const result = await controller.uploadAvatar('pet-1', { user: makeActor() } as any, file);

    expect(mockedValidateUploadedFile).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ maxFileSize: 5 * 1024 * 1024 }),
    );
    expect(storageService.uploadAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'image',
        scope: 'pets',
        ownerType: 'PET',
        ownerId: 'pet-1',
        fieldName: 'avatar',
      }),
    );
    expect(commandBus.execute).toHaveBeenCalledTimes(1);
    expect(
      (commandBus.execute.mock.calls[0]?.[0] as { avatarUrl: string } | undefined)?.avatarUrl,
    ).toBe('http://localhost:3001/api/storage/assets/asset-1/content');
    expect(result.success).toBe(true);
  });

  it('unbinds the uploaded avatar asset when the command fails', async () => {
    const commandError = new Error('command failed');
    const commandBus = { execute: vi.fn().mockRejectedValue(commandError) };
    const queryBus = { execute: vi.fn() };
    const storageService = makeStorageService();
    const controller = new PetController(commandBus as any, queryBus as any, storageService as any);
    const file = {
      filename: 'avatar.png',
      originalname: 'avatar.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('avatar'),
    } as Express.Multer.File;

    await expect(
      controller.uploadAvatar('pet-1', { user: makeActor() } as any, file),
    ).rejects.toThrow(commandError);

    expect(storageService.unbindAssetReference).toHaveBeenCalledWith({
      assetUrl: 'http://localhost:3001/api/storage/assets/asset-1/content',
      entityType: 'PET',
      entityId: 'pet-1',
      fieldName: 'avatar',
    });
  });

  it('returns vaccine photo url after validation', async () => {
    const storageService = makeStorageService();
    const controller = new PetController(
      { execute: vi.fn() } as any,
      { execute: vi.fn() } as any,
      storageService as any,
    );
    const file = {
      filename: 'vaccine.png',
      originalname: 'vaccine.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('vaccine'),
    } as Express.Multer.File;

    const result = await controller.uploadVaccinePhoto('pet-1', file);

    expect(mockedValidateUploadedFile).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ maxFileSize: 5 * 1024 * 1024 }),
    );
    expect(result).toEqual({
      photoUrl: 'http://localhost:3001/api/storage/assets/asset-1/content',
      assetId: 'asset-1',
      reused: false,
    });
  });

  it('replaces shared vaccination book photos and returns all uploaded urls', async () => {
    const storageService = makeStorageService();
    storageService.uploadAsset
      .mockResolvedValueOnce({
        id: 'asset-1',
        url: 'http://localhost:3001/api/storage/assets/asset-1/content',
        reused: false,
      })
      .mockResolvedValueOnce({
        id: 'asset-2',
        url: 'http://localhost:3001/api/storage/assets/asset-2/content',
        reused: false,
      });

    const commandBus = {
      execute: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'pet-1',
          vaccinationBookPhotos: [
            'http://localhost:3001/api/storage/assets/asset-1/content',
            'http://localhost:3001/api/storage/assets/asset-2/content',
          ],
        },
      }),
    };
    const controller = new PetController(
      commandBus as any,
      { execute: vi.fn() } as any,
      storageService as any,
    );
    const files = [
      {
        filename: 'book-1.png',
        originalname: 'book-1.png',
        mimetype: 'image/png',
        size: 1024,
        buffer: Buffer.from('book-1'),
      },
      {
        filename: 'book-2.png',
        originalname: 'book-2.png',
        mimetype: 'image/png',
        size: 1024,
        buffer: Buffer.from('book-2'),
      },
    ] as Express.Multer.File[];

    const result = await (controller as any).uploadVaccinationBookPhotos(
      'pet-1',
      { user: makeActor() } as any,
      files,
    );

    expect(mockedValidateUploadedFile).toHaveBeenCalledTimes(2);
    expect(storageService.uploadAsset).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        scope: 'vaccines',
        ownerType: 'PET',
        ownerId: 'pet-1',
        fieldName: 'vaccinationBookPhotos',
      }),
    );
    expect(commandBus.execute).toHaveBeenCalledTimes(1);
    expect(result.data.vaccinationBookPhotos).toEqual([
      'http://localhost:3001/api/storage/assets/asset-1/content',
      'http://localhost:3001/api/storage/assets/asset-2/content',
    ]);
  });

  it('replaces shared vaccination book photo urls without uploading files', async () => {
    const storageService = makeStorageService();
    const existingPhotos = [
      'http://localhost:3001/api/storage/assets/asset-1/content',
      'http://localhost:3001/api/storage/assets/asset-2/content',
    ];
    const keptPhotos = ['http://localhost:3001/api/storage/assets/asset-2/content'];
    const commandBus = {
      execute: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'pet-1',
          vaccinationBookPhotos: keptPhotos,
        },
      }),
    };
    const queryBus = {
      execute: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'pet-1',
          vaccinationBookPhotos: existingPhotos,
        },
      }),
    };
    const controller = new PetController(commandBus as any, queryBus as any, storageService as any);

    const result = await (controller as any).replaceVaccinationBookPhotoUrls(
      'pet-1',
      { user: makeActor() } as any,
      { photoUrls: keptPhotos },
    );

    expect(commandBus.execute).toHaveBeenCalledTimes(1);
    expect(storageService.unbindAssetReference).toHaveBeenCalledWith({
      assetUrl: 'http://localhost:3001/api/storage/assets/asset-1/content',
      entityType: 'PET',
      entityId: 'pet-1',
      fieldName: 'vaccinationBookPhotos',
    });
    expect(result.data.vaccinationBookPhotos).toEqual(keptPhotos);
  });
});
