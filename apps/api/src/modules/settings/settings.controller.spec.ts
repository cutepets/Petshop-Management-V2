import { vi } from 'vitest';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator.js';
import { PublicSettingsController, SettingsController } from './settings.controller';

describe('SettingsController permissions', () => {
  it('allows authenticated users to read app branding and module availability', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.getConfigs),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.getModules),
    ).toBeUndefined();
  });

  it('keeps app config and module mutations restricted to settings updates', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.updateConfigs),
    ).toEqual(['settings.app.update']);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.toggleModule)).toEqual(
      ['settings.app.update'],
    );
  });
});

describe('PublicSettingsController', () => {
  it('exposes branding without permissions metadata', async () => {
    const settingsService = {
      getPublicBranding: vi.fn().mockResolvedValue({
        success: true,
        data: { shopName: 'Cutepets Hanoi', shopLogo: null },
      }),
    } as any;

    const controller = new PublicSettingsController(settingsService);

    await expect(controller.getPublicBranding()).resolves.toEqual({
      success: true,
      data: { shopName: 'Cutepets Hanoi', shopLogo: null },
    });
    expect(settingsService.getPublicBranding).toHaveBeenCalledWith();
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, PublicSettingsController.prototype.getPublicBranding),
    ).toBeUndefined();
  });
});

describe('SettingsController Google Drive OAuth state secret', () => {
  const originalOAuthStateSecret = process.env['GOOGLE_DRIVE_OAUTH_STATE_SECRET'];
  const originalEncryptionKey = process.env['APP_SECRET_ENCRYPTION_KEY'];
  const originalJwtSecret = process.env['JWT_SECRET'];

  const createController = () =>
    new SettingsController({} as any, {} as any, {} as any, {} as any, {} as any);

  afterEach(() => {
    if (originalOAuthStateSecret === undefined)
      delete process.env['GOOGLE_DRIVE_OAUTH_STATE_SECRET'];
    else process.env['GOOGLE_DRIVE_OAUTH_STATE_SECRET'] = originalOAuthStateSecret;

    if (originalEncryptionKey === undefined) delete process.env['APP_SECRET_ENCRYPTION_KEY'];
    else process.env['APP_SECRET_ENCRYPTION_KEY'] = originalEncryptionKey;

    if (originalJwtSecret === undefined) delete process.env['JWT_SECRET'];
    else process.env['JWT_SECRET'] = originalJwtSecret;
  });

  it('fails fast when no OAuth state secret env variable is configured', () => {
    delete process.env['GOOGLE_DRIVE_OAUTH_STATE_SECRET'];
    delete process.env['APP_SECRET_ENCRYPTION_KEY'];
    delete process.env['JWT_SECRET'];

    const controller = createController() as any;

    expect(() => controller.createGoogleDriveOAuthState('nonce-1')).toThrow(
      /Missing required OAuth state secret/,
    );
  });

  it('signs and verifies OAuth state using configured environment secret', () => {
    process.env['GOOGLE_DRIVE_OAUTH_STATE_SECRET'] = 'test-oauth-state-secret-32-chars!!';
    delete process.env['APP_SECRET_ENCRYPTION_KEY'];
    delete process.env['JWT_SECRET'];

    const controller = createController() as any;
    const state = controller.createGoogleDriveOAuthState('nonce-123');

    expect(controller.verifyGoogleDriveOAuthState(state)).toBe('nonce-123');
  });
});
