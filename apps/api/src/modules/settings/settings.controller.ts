import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { memoryStorage } from 'multer';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { getActorContext } from '../../common/security/actor-context.js';
import {
  createMemoryUploadOptions,
  deleteUploadedFile,
  DOCUMENT_UPLOAD_EXTENSIONS,
  DOCUMENT_UPLOAD_MIME_TYPES,
  IMAGE_UPLOAD_EXTENSIONS,
  IMAGE_UPLOAD_MIME_TYPES,
  validateUploadedFile,
} from '../../common/utils/upload.util.js';
import type { Request, Response } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { PaymentWebhookService } from '../orders/payment-webhook.service.js';
import { QueueService } from '../queue/queue.service';
import { StorageService } from '../storage/storage.service.js';
import { BackupService } from './backup/backup.service.js';
import {
  APP_BACKUP_EXTENSION,
  APP_BACKUP_MIME_TYPE,
  CreateBackupDto,
  InspectBackupDto,
  RestoreBackupDto,
} from './backup/backup.types.js';
import {
  CreateBranchDto,
  CreateBankTransferAccountDto,
  CreateCashbookCategoryDto,
  CreatePaymentMethodDto,
  CreatePaymentWebhookSecretDto,
  SettingsService,
  TestPaymentWebhookDto,
  UpdateBankTransferAccountDto,
  UpdateBranchDto,
  UpdateCashbookCategoryDto,
  UpdateConfigDto,
  UpdatePaymentMethodDto,
  UpdatePaymentOptionsDto,
  UpdatePrintTemplateDto,
} from './settings.service';

const DOCUMENT_UPLOAD_PREFIX = '/uploads/files/';
const GOOGLE_DRIVE_OAUTH_STATE_COOKIE = 'petshop_google_drive_oauth_state';
type GoogleDriveOAuthStatePayload = {
  nonce: string;
  exp: number;
};
type SettingsRequest = Request & { user?: JwtPayload };

@ApiTags('Settings')
@Controller()
export class PublicSettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('public/branding')
  @ApiOperation({ summary: 'Lấy branding công khai cho metadata và màn đăng nhập' })
  getPublicBranding() {
    return this.settingsService.getPublicBranding();
  }
}

@ApiTags('Settings')
@Controller()
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
@ApiBearerAuth()
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly paymentWebhookService: PaymentWebhookService,
    private readonly queueService: QueueService,
    private readonly storageService: StorageService,
    private readonly backupService: BackupService,
  ) {}

  private getOAuthCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env['NODE_ENV'] === 'production',
      path: '/',
      maxAge: 10 * 60_000,
    };
  }

  private getOAuthClearCookieOptions() {
    return {
      sameSite: 'lax' as const,
      secure: process.env['NODE_ENV'] === 'production',
      path: '/',
    };
  }

  private getCookieValue(req: Request, name: string): string | null {
    const rawCookie = req.headers.cookie;
    if (!rawCookie) return null;

    const cookie = rawCookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`));

    return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : null;
  }

  private getGoogleDriveOAuthStateSecret() {
    const secret =
      process.env['GOOGLE_DRIVE_OAUTH_STATE_SECRET']?.trim() ||
      process.env['APP_SECRET_ENCRYPTION_KEY']?.trim() ||
      process.env['JWT_SECRET']?.trim();

    if (!secret) {
      throw new InternalServerErrorException(
        'Missing required OAuth state secret (set GOOGLE_DRIVE_OAUTH_STATE_SECRET, APP_SECRET_ENCRYPTION_KEY, or JWT_SECRET)',
      );
    }

    return secret;
  }

  private signGoogleDriveOAuthStatePayload(encodedPayload: string) {
    return createHmac('sha256', this.getGoogleDriveOAuthStateSecret())
      .update(encodedPayload)
      .digest('base64url');
  }

  private createGoogleDriveOAuthState(nonce: string) {
    const payload: GoogleDriveOAuthStatePayload = {
      nonce,
      exp: Date.now() + 10 * 60_000,
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    return `${encodedPayload}.${this.signGoogleDriveOAuthStatePayload(encodedPayload)}`;
  }

  private verifyGoogleDriveOAuthState(state: string | undefined): string | null {
    if (!state) return null;

    const [encodedPayload, signature] = state.split('.');
    if (!encodedPayload || !signature) return null;

    const expectedSignature = this.signGoogleDriveOAuthStatePayload(encodedPayload);
    const signatureBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (
      signatureBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(signatureBuffer, expectedBuffer)
    ) {
      return null;
    }

    try {
      const payload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      ) as Partial<GoogleDriveOAuthStatePayload>;
      const nonce = String(payload.nonce ?? '').trim();
      const exp = Number(payload.exp ?? 0);
      if (!nonce || !Number.isFinite(exp) || exp < Date.now()) {
        return null;
      }
      return nonce;
    } catch {
      return null;
    }
  }

  private buildGoogleDriveOAuthRedirect(status: 'success' | 'error', message?: string) {
    const target = new URL('/settings', this.settingsService.getWebAppBaseUrl());
    target.searchParams.set('google_drive', status);
    if (message) {
      target.searchParams.set('message', message);
    }
    return target.toString();
  }

  private parseBackupModules(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.flatMap((entry) => this.parseBackupModules(entry));
    }

    const raw = String(value ?? '').trim();
    if (!raw) {
      return [];
    }

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((entry) => String(entry ?? '').trim()).filter(Boolean);
      }
    } catch {
      // Ignore JSON parse failures and fall back to comma-separated values.
    }

    return raw
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  @Get('settings/configs')
  @ApiOperation({ summary: 'Lấy cấu hình hệ thống' })
  getConfigs(@Req() req: SettingsRequest) {
    return this.settingsService.getConfigs(req.user);
  }

  @Put('settings/configs')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Cập nhật cấu hình hệ thống' })
  updateConfigs(@Body() dto: UpdateConfigDto, @Req() req: SettingsRequest) {
    return this.settingsService.updateConfigs(dto, req.user);
  }

  @Post('settings/google-drive/test')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Kiem tra ket noi Google Drive dung chung' })
  testGoogleDriveConnection() {
    return this.storageService.testGoogleDriveConnection();
  }

  @Get('settings/google-drive/oauth/start')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Bat dau ket noi Google Drive bang tài khoản Google' })
  async startGoogleDriveOAuth(@Res() res: Response) {
    try {
      const nonce = randomUUID();
      const state = this.createGoogleDriveOAuthState(nonce);
      res.cookie(GOOGLE_DRIVE_OAUTH_STATE_COOKIE, nonce, this.getOAuthCookieOptions());
      const url = await this.settingsService.createGoogleDriveOAuthUrl(state);
      return res.redirect(url);
    } catch (error: any) {
      res.clearCookie(GOOGLE_DRIVE_OAUTH_STATE_COOKIE, this.getOAuthClearCookieOptions());
      return res.redirect(
        this.buildGoogleDriveOAuthRedirect(
          'error',
          error?.message ? String(error.message) : 'Google Drive OAuth failed',
        ),
      );
    }
  }

  @Get('settings/google-drive/oauth/callback')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Google Drive OAuth callback' })
  async googleDriveOAuthCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const expectedState = this.getCookieValue(req, GOOGLE_DRIVE_OAUTH_STATE_COOKIE);
    const stateNonce = this.verifyGoogleDriveOAuthState(state);
    const isLegacyCookieStateValid = Boolean(expectedState && state && expectedState === state);
    res.clearCookie(GOOGLE_DRIVE_OAUTH_STATE_COOKIE, this.getOAuthClearCookieOptions());

    if (
      !isLegacyCookieStateValid &&
      (!stateNonce || (expectedState && expectedState !== stateNonce))
    ) {
      return res.redirect(
        this.buildGoogleDriveOAuthRedirect('error', 'Google Drive OAuth state mismatch'),
      );
    }

    if (!code) {
      return res.redirect(
        this.buildGoogleDriveOAuthRedirect('error', 'Google Drive OAuth missing code'),
      );
    }

    try {
      await this.settingsService.connectGoogleDriveOAuthWithCode(code);
      return res.redirect(this.buildGoogleDriveOAuthRedirect('success'));
    } catch (error: any) {
      return res.redirect(
        this.buildGoogleDriveOAuthRedirect(
          'error',
          error?.message ? String(error.message) : 'Google Drive OAuth failed',
        ),
      );
    }
  }

  @Post('settings/google-drive/oauth/disconnect')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Ngat ket noi Google Drive OAuth' })
  disconnectGoogleDriveOAuth() {
    return this.settingsService.disconnectGoogleDriveOAuth();
  }

  @Get('settings/backups/catalog')
  @Permissions('settings.app.read')
  @ApiOperation({ summary: 'Lay danh sach module backup hien co' })
  getBackupCatalog() {
    return this.backupService.getCatalog();
  }

  @Post('settings/backups/export')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Tao backup mot-file dang .appbak' })
  async exportBackup(
    @Body() dto: CreateBackupDto,
    @Req() req: SettingsRequest,
    @Res() res: Response,
  ) {
    const result = await this.backupService.exportBackup(
      dto,
      req.user?.userId ?? null,
      req.user?.workspaceId,
    );

    if (result.kind === 'download') {
      res.setHeader('Content-Type', APP_BACKUP_MIME_TYPE);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
      );
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
      return;
    }

    res.json({
      success: true,
      data: result.data,
    });
  }

  @Post('settings/backups/inspect')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Doc thong tin file backup .appbak' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 100 * 1024 * 1024 },
    }),
  )
  inspectBackup(@UploadedFile() file: Express.Multer.File, @Body() dto: InspectBackupDto) {
    if (!file) {
      throw new BadRequestException('Không tim thay file backup');
    }

    if (
      !String(file.originalname ?? '')
        .toLowerCase()
        .endsWith(APP_BACKUP_EXTENSION)
    ) {
      throw new BadRequestException('Chi chap nhan file backup .appbak');
    }

    return this.backupService.inspectBackup(file.buffer, dto.password);
  }

  @Post('settings/backups/restore')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Khoi phuc dữ liệu tu file backup .appbak' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 100 * 1024 * 1024 },
    }),
  )
  restoreBackup(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: RestoreBackupDto,
    @Req() req: SettingsRequest,
  ) {
    if (!file) {
      throw new BadRequestException('Không tim thay file backup');
    }

    if (
      !String(file.originalname ?? '')
        .toLowerCase()
        .endsWith(APP_BACKUP_EXTENSION)
    ) {
      throw new BadRequestException('Chi chap nhan file backup .appbak');
    }

    return this.backupService.restoreBackup(
      file.buffer,
      dto.password,
      this.parseBackupModules(dto.modules),
      dto.strategy ?? 'replace_selected',
      req.user?.workspaceId,
    );
  }

  @Get('settings/print-templates')
  @Permissions('settings.app.read')
  @ApiOperation({ summary: 'Lấy cấu hình mẫu in' })
  getPrintTemplates(@Req() req: SettingsRequest) {
    return this.settingsService.findAllPrintTemplates(req.user);
  }

  @Get('settings/print-templates/:type')
  @Permissions('settings.app.read')
  @ApiOperation({ summary: 'Lấy chi tiết mẫu in theo type' })
  getPrintTemplateByType(@Param('type') type: string, @Req() req: SettingsRequest) {
    return this.settingsService.getPrintTemplate(type, req.user);
  }

  @Put('settings/print-templates/:type')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Cập nhật cấu hình mẫu in' })
  updatePrintTemplate(
    @Param('type') type: string,
    @Body() dto: UpdatePrintTemplateDto,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.updatePrintTemplate(type, dto, req.user);
  }

  @Get('settings/cashbook-categories')
  @Permissions('report.cashbook')
  @ApiOperation({ summary: 'Danh sach danh mục sổ quỹ' })
  findAllCashbookCategories(@Query('type') type: string | undefined, @Req() req: SettingsRequest) {
    return this.settingsService.findAllCashbookCategories(type, req.user);
  }

  @Post('settings/cashbook-categories')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Tao danh mục sổ quỹ' })
  createCashbookCategory(@Body() dto: CreateCashbookCategoryDto, @Req() req: SettingsRequest) {
    return this.settingsService.createCashbookCategory(dto, req.user);
  }

  @Put('settings/cashbook-categories/:id')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Cập nhật danh mục sổ quỹ' })
  updateCashbookCategory(
    @Param('id') id: string,
    @Body() dto: UpdateCashbookCategoryDto,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.updateCashbookCategory(id, dto, req.user);
  }

  @Delete('settings/cashbook-categories/:id')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Xóa danh mục sổ quỹ' })
  removeCashbookCategory(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.settingsService.removeCashbookCategory(id, req.user);
  }

  @Get('settings/payment-methods')
  @Permissions(
    'settings.payment.manage',
    'report.cashbook',
    'order.create',
    'order.read.all',
    'order.read.assigned',
    'order.update',
    'order.pay',
    'sales_channel.pos',
  )
  @ApiOperation({ summary: 'Danh sach phương thức thanh toán' })
  findAllPaymentMethods(@Req() req: SettingsRequest) {
    return this.settingsService.findAllPaymentMethods(req.user);
  }

  @Get('settings/payment-options')
  @Permissions(
    'settings.payment.manage',
    'order.create',
    'order.read.all',
    'order.read.assigned',
    'order.update',
    'order.pay',
    'sales_channel.pos',
  )
  @ApiOperation({ summary: 'Cấu hình hành vi thanh toán' })
  getPaymentOptions(@Req() req: SettingsRequest) {
    return this.settingsService.getPaymentOptions(req.user);
  }

  @Put('settings/payment-options')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Cập nhật cấu hình hành vi thanh toán' })
  updatePaymentOptions(@Body() dto: UpdatePaymentOptionsDto, @Req() req: SettingsRequest) {
    return this.settingsService.updatePaymentOptions(dto, req.user);
  }

  @Get('settings/payment-webhook-secrets')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Danh sach key webhook chuyển khoản' })
  findAllPaymentWebhookSecrets(@Req() req: SettingsRequest) {
    return this.settingsService.findAllPaymentWebhookSecrets(req.user);
  }

  @Post('settings/payment-webhook-secrets')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Tao key webhook chuyển khoản' })
  createPaymentWebhookSecret(
    @Body() dto: CreatePaymentWebhookSecretDto,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.createPaymentWebhookSecret(dto, req.user);
  }

  @Delete('settings/payment-webhook-secrets/:id')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Thu hoi key webhook chuyển khoản' })
  removePaymentWebhookSecret(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.settingsService.removePaymentWebhookSecret(id, req.user);
  }

  @Post('settings/payment-webhook-secrets/test')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Test webhook va ghi vao hang doi giao dich ngan hang' })
  testPaymentWebhook(@Body() dto: TestPaymentWebhookDto, @Req() req: SettingsRequest) {
    return this.paymentWebhookService.testBankTransferWebhook(
      dto.provider,
      dto.payload,
      req.user?.workspaceId,
    );
  }

  @Get('settings/bank-transactions')
  @Permissions('settings.payment.manage', 'report.cashbook')
  @ApiOperation({ summary: 'Danh sach giao dich ngan hang da nhan' })
  listBankTransactions(
    @Req() req: SettingsRequest,
    @Query('scope') scope?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    const params: {
      scope?: string;
      status?: string;
      search?: string;
      workspaceId?: string | null;
    } = {};
    if (scope !== undefined) params.scope = scope;
    if (status !== undefined) params.status = status;
    if (search !== undefined) params.search = search;
    params.workspaceId = req.user?.workspaceId;
    return this.paymentWebhookService.listBankTransactions(params);
  }

  @Delete('settings/bank-transactions/:id')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Xóa dữ liệu test webhook trong hàng đợi giao dịch ngân hàng' })
  removeBankTransaction(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.paymentWebhookService.removeTestBankTransaction(id, req.user?.workspaceId);
  }

  @Post('settings/payment-methods')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Tao phương thức thanh toán' })
  createPaymentMethod(@Body() dto: CreatePaymentMethodDto, @Req() req: SettingsRequest) {
    return this.settingsService.createPaymentMethod(dto, req.user);
  }

  @Put('settings/payment-methods/:id')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Cập nhật phương thức thanh toán' })
  updatePaymentMethod(
    @Param('id') id: string,
    @Body() dto: UpdatePaymentMethodDto,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.updatePaymentMethod(id, dto, req.user);
  }

  @Delete('settings/payment-methods/:id')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Xóa phương thức thanh toán' })
  removePaymentMethod(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.settingsService.removePaymentMethod(id, req.user);
  }

  @Get('settings/bank-transfer-accounts')
  @Permissions(
    'settings.payment.manage',
    'report.cashbook',
    'order.create',
    'order.read.all',
    'order.read.assigned',
    'order.update',
    'order.pay',
    'sales_channel.pos',
  )
  @ApiOperation({ summary: 'Danh sach tài khoản chuyển khoản' })
  findAllBankTransferAccounts(@Req() req: SettingsRequest) {
    return this.settingsService.findAllBankTransferAccounts(req.user);
  }

  @Post('settings/bank-transfer-accounts')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Tao tài khoản chuyển khoản' })
  createBankTransferAccount(
    @Body() dto: CreateBankTransferAccountDto,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.createBankTransferAccount(dto, req.user);
  }

  @Put('settings/bank-transfer-accounts/:id')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Cập nhật tài khoản chuyển khoản' })
  updateBankTransferAccount(
    @Param('id') id: string,
    @Body() dto: UpdateBankTransferAccountDto,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.updateBankTransferAccount(id, dto, req.user);
  }

  @Delete('settings/bank-transfer-accounts/:id')
  @Permissions('settings.payment.manage')
  @ApiOperation({ summary: 'Xóa tài khoản chuyển khoản' })
  removeBankTransferAccount(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.settingsService.removeBankTransferAccount(id, req.user);
  }

  @Get('settings/branches')
  @Permissions('branch.read')
  @ApiOperation({ summary: 'Danh sách chi nhánh' })
  findAllBranches(@Req() req: SettingsRequest) {
    return this.settingsService.findAllBranches(req.user?.workspaceId);
  }

  @Post('settings/branches')
  @Permissions('branch.create')
  @ApiOperation({ summary: 'Tạo chi nhánh mới' })
  createBranch(@Body() dto: CreateBranchDto, @Req() req: SettingsRequest) {
    return this.settingsService.createBranch(dto, req.user?.workspaceId);
  }

  @Put('settings/branches/:id')
  @Permissions('branch.update')
  @ApiOperation({ summary: 'Cập nhật chi nhánh' })
  updateBranch(@Param('id') id: string, @Body() dto: UpdateBranchDto, @Req() req: SettingsRequest) {
    return this.settingsService.updateBranch(id, dto, req.user?.workspaceId);
  }

  @Delete('settings/branches/:id')
  @Permissions('branch.delete')
  @ApiOperation({ summary: 'Xóa chi nhánh' })
  removeBranch(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.settingsService.removeBranch(id, req.user?.workspaceId);
  }

  @Get('customer-groups')
  @Permissions('settings.app.read')
  @ApiOperation({ summary: 'Danh sách nhóm khách hàng' })
  findAllCustomerGroups(@Req() req: SettingsRequest) {
    return this.settingsService.findAllCustomerGroups(req.user);
  }

  @Post('customer-groups')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Tạo nhóm khách hàng mới' })
  createCustomerGroup(@Body() dto: any, @Req() req: SettingsRequest) {
    return this.settingsService.createCustomerGroup(dto, req.user);
  }

  @Put('customer-groups/:id')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Cập nhật nhóm khách hàng' })
  updateCustomerGroup(@Param('id') id: string, @Body() dto: any, @Req() req: SettingsRequest) {
    return this.settingsService.updateCustomerGroup(id, dto, req.user);
  }

  @Delete('customer-groups/:id')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Xóa nhóm khách hàng' })
  removeCustomerGroup(@Param('id') id: string, @Req() req: SettingsRequest) {
    return this.settingsService.removeCustomerGroup(id, req.user);
  }

  @Get('activity-logs')
  @Permissions('settings.audit_log.read')
  @ApiOperation({ summary: 'Danh sách nhật ký thao tác' })
  findActivityLogs(@Query() query: any): any {
    return this.settingsService.findActivityLogs(query);
  }

  @Get('activity-logs/stats')
  @Permissions('settings.audit_log.read')
  @ApiOperation({ summary: 'Thống kê nhật ký thao tác' })
  getActivityLogStats() {
    return this.settingsService.getActivityLogStats();
  }

  @Post('upload/image')
  @Permissions('settings.app.update', 'supplier.create', 'supplier.update')
  @ApiOperation({ summary: 'Upload ảnh' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor(
      'image',
      createMemoryUploadOptions({
        destination: 'uploads/images',
        allowedMimeTypes: IMAGE_UPLOAD_MIME_TYPES,
        allowedExtensions: IMAGE_UPLOAD_EXTENSIONS,
        maxFileSize: 50 * 1024 * 1024,
        errorMessage: 'Chỉ chấp nhận file ảnh (jpg, png, webp, gif, svg)',
      }),
    ),
  )
  async uploadImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: SettingsRequest,
    @Body('scope') scope?: any,
    @Body('ownerType') ownerType?: string,
    @Body('ownerId') ownerId?: string,
    @Body('fieldName') fieldName?: string,
    @Body('displayName') displayName?: string,
  ) {
    if (!file) return { success: false, message: 'Không tìm thấy file ảnh' };
    validateUploadedFile(file, {
      allowedMimeTypes: IMAGE_UPLOAD_MIME_TYPES,
      allowedExtensions: IMAGE_UPLOAD_EXTENSIONS,
      maxFileSize: 50 * 1024 * 1024,
      errorMessage: 'Chi chap nhan file anh (jpg, png, webp, gif, svg)',
    });

    const asset = await this.storageService.uploadAsset({
      category: 'image',
      workspaceId: req.user?.workspaceId,
      scope: scope || null,
      ownerType: ownerType || null,
      ownerId: ownerId || null,
      fieldName: fieldName || null,
      displayName: displayName || ownerId || null,
      uploadedById: req.user?.userId ?? null,
      file: {
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      },
    });

    return {
      success: true,
      url: asset.url,
      assetId: asset.id,
      reused: Boolean((asset as any).reused),
      name: asset.originalName,
    };
  }

  @Post('upload/file')
  @Permissions('settings.app.update', 'supplier.create', 'supplier.update')
  @ApiOperation({ summary: 'Upload tài liệu' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor(
      'file',
      createMemoryUploadOptions({
        destination: 'uploads/files',
        allowedMimeTypes: DOCUMENT_UPLOAD_MIME_TYPES,
        allowedExtensions: DOCUMENT_UPLOAD_EXTENSIONS,
        maxFileSize: 50 * 1024 * 1024,
        errorMessage: 'Chỉ chấp nhận pdf, doc, docx, xls, xlsx hoặc ảnh',
      }),
    ),
  )
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: SettingsRequest,
    @Body('scope') scope?: any,
    @Body('ownerType') ownerType?: string,
    @Body('ownerId') ownerId?: string,
    @Body('fieldName') fieldName?: string,
    @Body('displayName') displayName?: string,
  ) {
    if (!file) return { success: false, message: 'Không tìm thấy file tài liệu' };
    validateUploadedFile(file, {
      allowedMimeTypes: DOCUMENT_UPLOAD_MIME_TYPES,
      allowedExtensions: DOCUMENT_UPLOAD_EXTENSIONS,
      maxFileSize: 50 * 1024 * 1024,
      errorMessage: 'Chi chap nhan pdf, doc, docx, xls, xlsx hoac anh',
    });

    const asset = await this.storageService.uploadAsset({
      category: 'document',
      workspaceId: req.user?.workspaceId,
      scope: scope || null,
      ownerType: ownerType || null,
      ownerId: ownerId || null,
      fieldName: fieldName || null,
      displayName: displayName || ownerId || null,
      uploadedById: req.user?.userId ?? null,
      file: {
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      },
    });

    return {
      success: true,
      url: asset.url,
      assetId: asset.id,
      reused: Boolean((asset as any).reused),
      name: asset.originalName,
    };
  }

  @Delete('upload/file')
  @Permissions('settings.app.update', 'supplier.create', 'supplier.update')
  @ApiOperation({ summary: 'Xóa tài liệu đã upload' })
  async deleteFile(@Body('url') url: string, @Req() req: SettingsRequest) {
    const actor = getActorContext(req as any);
    await this.queueService.enqueueUploadCleanup(
      {
        url,
        reason: 'settings.upload.delete',
      },
      actor,
    );

    const deletedAsset = await this.storageService.deleteAssetByUrl({ url });
    if (!deletedAsset) {
      await deleteUploadedFile(url, {
        publicPrefix: DOCUMENT_UPLOAD_PREFIX,
        rootDir: 'uploads/files',
      });
    }

    return { success: true };
  }

  @Get('settings/storage/assets')
  @Permissions('settings.app.read')
  @ApiOperation({ summary: 'Danh sach file upload trong DB/Driver' })
  listStorageAssets(@Query() query: any, @Req() req: SettingsRequest) {
    return this.storageService.listAssets({
      workspaceId: req.user?.workspaceId,
      status: query.status,
      category: query.category,
      provider: query.provider,
      q: query.q,
      page: Number(query.page ?? 1),
      limit: Number(query.limit ?? 25),
    });
  }

  @Post('settings/storage/assets/scan')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Quet va dong bo reference file dang được su dung' })
  scanStorageAssets(@Body('dryRun') dryRun?: boolean, @Req() req?: SettingsRequest) {
    return this.storageService.scanAssetReferences({ dryRun: Boolean(dryRun) });
  }

  @Post('settings/storage/assets/cleanup')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Don file orphan qua han giu lai' })
  cleanupStorageAssets(
    @Body('retentionDays') retentionDays?: number,
    @Req() req?: SettingsRequest,
  ) {
    const actor = getActorContext(req as any);
    return this.queueService.enqueueStorageOrphanCleanup(
      { retentionDays: Number(retentionDays ?? 30), limit: 100 },
      actor,
    );
  }

  @Post('settings/storage/assets/bulk-delete')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Xóa vĩnh viễn nhiều file upload theo ID' })
  bulkDeleteStorageAssets(@Body('ids') ids?: string[], @Req() req?: SettingsRequest) {
    return this.storageService.bulkDeleteAssets(
      Array.isArray(ids) ? ids : [],
      req?.user?.workspaceId,
    );
  }

  @Post('settings/storage/assets/orphan')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Danh dau file không con ket noi' })
  markStorageAssetOrphaned(@Body('url') url: string, @Req() req?: SettingsRequest) {
    return this.storageService.markAssetOrphaned(url, req?.user?.workspaceId);
  }

  @Post('settings/storage/assets/:id/orphan')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Danh dau file không con ket noi theo ID' })
  markStorageAssetOrphanedById(@Param('id') id: string, @Req() req?: SettingsRequest) {
    return this.storageService.markAssetOrphanedById(id, req?.user?.workspaceId);
  }

  @Post('settings/storage/assets/:id/restore')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Gan lai file vao entity/field' })
  restoreStorageAsset(
    @Param('id') id: string,
    @Body() body: { entityType?: string; entityId?: string; fieldName?: string },
    @Req() req?: SettingsRequest,
  ) {
    return this.storageService.restoreAssetReference(
      id,
      {
        entityType: String(body.entityType ?? '').trim(),
        entityId: String(body.entityId ?? '').trim(),
        fieldName: String(body.fieldName ?? '').trim(),
      },
      req?.user?.workspaceId,
    );
  }

  @Delete('settings/storage/assets')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Xóa vĩnh viễn file upload' })
  deleteStorageAsset(@Body('url') url: string, @Req() req?: SettingsRequest) {
    return this.storageService.deleteAssetByUrl({ url, workspaceId: req?.user?.workspaceId });
  }

  @Delete('settings/storage/assets/:id')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Xóa vĩnh viễn file upload theo ID' })
  deleteStorageAssetById(@Param('id') id: string, @Req() req?: SettingsRequest) {
    return this.storageService.deleteAssetById(id, req?.user?.workspaceId);
  }

  // ─── Module Config ──────────────────────────────────────────────────────────

  @Get('settings/modules')
  @ApiOperation({ summary: 'Lấy danh sách module' })
  async getModules(@Req() req: SettingsRequest) {
    return this.settingsService.getModules(req.user);
  }

  @Patch('settings/modules/:key')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Bật/tắt module' })
  async toggleModule(
    @Param('key') key: string,
    @Body('isActive') isActive: boolean,
    @Req() req: SettingsRequest,
  ) {
    return this.settingsService.toggleModule(key, isActive, req.user);
  }

  // ─── About ──────────────────────────────────────────────────────────────────

  @Get('settings/features/promotions')
  @Permissions('settings.app.read', 'promotions.read')
  @ApiOperation({ summary: 'Lay trang thai module khuyen mai' })
  async getPromotionsFeature(@Req() req: SettingsRequest) {
    const active = await this.settingsService.isModuleActive('promotions', req.user);
    return { success: true, data: { enabled: active } };
  }

  @Patch('settings/features/promotions')
  @Permissions('settings.app.update', 'promotions.manage')
  @ApiOperation({ summary: 'Bat/tat module khuyen mai' })
  async togglePromotionsFeature(@Body('enabled') enabled: boolean, @Req() req: SettingsRequest) {
    return this.settingsService.toggleModule('promotions', Boolean(enabled), req.user);
  }

  @Get('settings/about')
  @ApiOperation({ summary: 'Thong tin phien ban hệ thống' })
  getAbout() {
    const meta = this.backupService.getAppMetadata();
    return {
      success: true,
      data: {
        appId: meta.appId,
        version: meta.appVersion,
        nodeEnv: process.env['NODE_ENV'] ?? 'development',
        buildNumber: meta.buildNumber,
        gitSha: meta.gitSha,
        buildDate: meta.buildDate,
      },
    };
  }

  // ─── Purge (Data Reset) ─────────────────────────────────────────────────────

  @Delete('settings/purge')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Xóa toàn bộ dữ liệu hệ thống sau khi xác thực mật khẩu SUPER_ADMIN' })
  async purgeData(
    @Body() dto: { superAdminPassword: string },
    @Req() req: Request & { user?: { userId?: string } },
  ) {
    const result = await this.backupService.purgeAllDataWithSuperAdminPassword(
      req.user?.userId ?? null,
      dto.superAdminPassword,
    );

    return { success: true, data: result };
  }
}
