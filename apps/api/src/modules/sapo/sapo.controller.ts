import {
  Controller,
  Post,
  Req,
  Res,
  Headers,
  UnauthorizedException,
  Body,
  Logger,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import * as crypto from 'crypto';
import { SapoService } from './sapo.service.js';
import { SapoToCanonicalMapper } from './sapo.mapper.js';
import { SapoSyncService } from './sapo-sync.service.js';
import { SapoWebhookDispatcherService } from './sapo-webhook-dispatcher.service.js';
import { SapoReconciliationService } from './sapo-reconciliation.service.js';
import { DEFAULT_SAPO_WEBHOOK_TOPICS, SapoGatewayService } from './sapo-gateway.service.js';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';

@ApiTags('Sapo Integration')
@ApiBearerAuth()
@Controller('sapo')
export class SapoController {
  private readonly logger = new Logger(SapoController.name);

  constructor(
    private readonly sapoService: SapoService,
    private readonly sapoSyncService: SapoSyncService,
    private readonly sapoWebhookDispatcher: SapoWebhookDispatcherService,
    private readonly sapoReconciliationService: SapoReconciliationService,
    private readonly sapoGatewayService: SapoGatewayService,
  ) {}

  @Post('webhook')
  @ApiOperation({ summary: 'Webhook nhận thông báo thanh toán từ Sapo' })
  async handleSapoWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Res() res: Response,
    @Headers('x-sapo-hmac-sha256') hmacHeader: string,
    @Body() payload: any,
  ) {
    if (!hmacHeader) {
      this.logger.warn('Webhook request missing HMAC header');
      throw new UnauthorizedException('Missing HMAC header');
    }

    // Lấy raw body dạng string để verify HMAC
    const rawBodyStr = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(payload);

    if (!this.sapoService.verifySapoWebhook(rawBodyStr, hmacHeader)) {
      this.logger.error('Cảnh báo: Phát hiện gọi giả mạo Webhook, HMAC không khớp!');
      throw new UnauthorizedException('Invalid HMAC signature');
    }

    const topic = req.header('x-sapo-topic') ?? 'unknown';
    const tenantDomain = req.header('x-sapo-tenant-domain') ?? 'unknown';
    const connection = await this.sapoSyncService.findConnectionForTenant(tenantDomain);
    if (!connection) {
      throw new UnauthorizedException('Sapo tenant is not mapped to exactly one workspace');
    }
    const externalEventId = `${tenantDomain}:${topic}:${payload.id ?? cryptoHash(rawBodyStr)}`;

    const event = await this.sapoSyncService.recordSyncEvent({
      workspaceId: connection.workspaceId,
      externalEventId,
      topic,
      payload,
    });

    if (event.status !== 'DUPLICATE') {
      void this.sapoWebhookDispatcher
        .dispatch({ eventId: externalEventId, workspaceId: connection.workspaceId, topic, payload })
        .catch((error) =>
          this.logger.error(`Sapo webhook dispatch failed: ${error?.message ?? error}`),
        );
    }

    const orderId = payload.id;
    const financialStatus = payload.financial_status; // "paid"

    if (financialStatus === 'paid') {
      this.logger.log(`[WEBHOOK] Tiền đã vào tài khoản Sapo cho đơn hàng ${orderId}!`);
      // => TODO: Lấy orderId tra cứu trong DB của hệ thống và cộng tiền / active tính năng cho User.
      // Emit event hoặc gọi service tương ứng để xử lý
    }

    // Sapo yêu cầu phản hồi 200 OK ngay lập tức
    return res.status(200).send('OK');
  }

  @Post('sync/locations')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Import chi nhánh/location từ Sapo vào tenant sạch' })
  async syncLocations(@Req() req: Request & RequestWithActor) {
    const actor = getActorContext(req);
    const locations = await this.sapoService.listLocations(actor.workspaceId);
    const imported = [];
    for (const location of locations) {
      imported.push(
        await this.sapoSyncService.importLocation(
          SapoToCanonicalMapper.locationToCanonical(location),
          actor.workspaceId,
        ),
      );
    }

    return { success: true, count: imported.length };
  }

  @Get('connection')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Trạng thái kết nối và chế độ chạy Sapo' })
  async getConnection(@Req() req: Request & RequestWithActor) {
    return this.sapoSyncService.getConnection(getActorContext(req).workspaceId);
  }

  @Post('webhook/gateway')
  @ApiOperation({ summary: 'Webhook forwarded from Webhook-SAPO gateway' })
  async handleGatewayWebhook(
    @Res() res: Response,
    @Headers('x-gateway-signature') gatewaySignature: string,
    @Body() payload: any,
  ) {
    if (!gatewaySignature) {
      this.logger.warn('Gateway webhook request missing signature header');
      throw new UnauthorizedException('Missing gateway signature');
    }

    const connection = await this.sapoSyncService.findConnectionByGatewaySecret(gatewaySignature);
    if (!connection) {
      throw new UnauthorizedException('Gateway secret is not mapped to a workspace');
    }
    const forwardSecret = await this.sapoSyncService.getGatewayForwardSecret(
      connection.workspaceId,
    );
    const bodyText = JSON.stringify(payload);
    if (!forwardSecret || !verifyGatewaySignature(bodyText, gatewaySignature, forwardSecret)) {
      this.logger.warn('Gateway webhook signature verification failed');
      throw new UnauthorizedException('Invalid gateway signature');
    }

    const topic = String(payload.topic ?? 'unknown');
    const externalEventId = `gateway:${topic}:${payload.event_id ?? payload.id ?? cryptoHash(bodyText)}`;
    const event = await this.sapoSyncService.recordSyncEvent({
      workspaceId: connection.workspaceId,
      externalEventId,
      topic,
      payload,
    });

    if (event.status !== 'DUPLICATE') {
      void this.sapoWebhookDispatcher
        .dispatch({ eventId: externalEventId, workspaceId: connection.workspaceId, topic, payload })
        .catch((error) =>
          this.logger.error(`Webhook-SAPO dispatch failed: ${error?.message ?? error}`),
        );
    }

    return res.status(200).send('OK');
  }

  @Post('connection')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Lưu cấu hình chế độ chạy Sapo' })
  async upsertConnection(
    @Req() req: Request & RequestWithActor,
    @Body()
    body: {
      tenantDomain: string;
      mode: 'INDEPENDENT' | 'SAPO_LINKED';
      accessTokenEnc?: string | null;
      refreshTokenEnc?: string | null;
      scopes?: string[];
      metadata?: Record<string, unknown>;
    },
  ) {
    return this.sapoSyncService.upsertConnection({
      ...body,
      workspaceId: getActorContext(req).workspaceId,
    });
  }

  @Get('gateway/defaults')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Default Webhook-SAPO gateway URLs and topics' })
  async getGatewayDefaults(@Query('gatewayBaseUrl') gatewayBaseUrl?: string) {
    return {
      webhookUrl: gatewayBaseUrl ? this.sapoGatewayService.defaultWebhookUrl(gatewayBaseUrl) : '',
      forwardUrl: this.sapoGatewayService.defaultForwardUrl(),
      topics: DEFAULT_SAPO_WEBHOOK_TOPICS,
    };
  }

  @Post('gateway/configure')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Configure Webhook-SAPO gateway for automatic sync' })
  async configureGateway(
    @Req() req: Request & RequestWithActor,
    @Body()
    body: {
      tenantDomain: string;
      mode: 'INDEPENDENT' | 'SAPO_LINKED';
      gatewayBaseUrl: string;
      subdomain: string;
      apiKey?: string;
      accessToken?: string;
      secretKey?: string;
      locationId?: string;
      webhookUrl?: string;
      forwardUrl?: string;
      forwardSecret?: string;
      topics?: string[];
      retentionDays?: number;
      concurrency?: number;
      rateDelayMs?: number;
      maxBatchSize?: number;
    },
  ) {
    const actor = getActorContext(req);
    const gatewayBaseUrl = body.gatewayBaseUrl.trim().replace(/\/+$/, '');
    const webhookUrl =
      body.webhookUrl?.trim() || this.sapoGatewayService.defaultWebhookUrl(gatewayBaseUrl);
    const forwardUrl = body.forwardUrl?.trim() || this.sapoGatewayService.defaultForwardUrl();
    const topics = body.topics?.length ? body.topics : [...DEFAULT_SAPO_WEBHOOK_TOPICS];
    const existingConnection = await this.sapoSyncService.getConnection(actor.workspaceId);
    const existingGateway = ((existingConnection?.metadata as any)?.gateway ?? {}) as Record<
      string,
      any
    >;
    const forwardSecretForMetadata = body.forwardSecret ?? existingGateway.forwardSecret;

    const gatewayResult = await this.sapoGatewayService.configureGateway({
      gatewayBaseUrl,
      subdomain: body.subdomain,
      apiKey: body.apiKey,
      accessToken: body.accessToken,
      secretKey: body.secretKey,
      locationId: body.locationId,
      webhookUrl,
      forwardUrl,
      forwardSecret: body.forwardSecret,
      retentionDays: body.retentionDays,
      concurrency: body.concurrency,
      rateDelayMs: body.rateDelayMs,
      maxBatchSize: body.maxBatchSize,
    });

    const connection = await this.sapoSyncService.upsertConnection({
      workspaceId: actor.workspaceId,
      tenantDomain: body.tenantDomain,
      mode: body.mode,
      accessTokenEnc: body.accessToken,
      metadata: this.sapoSyncService.buildGatewayMetadata({
        gatewayBaseUrl,
        subdomain: body.subdomain,
        locationId: body.locationId,
        webhookUrl,
        forwardUrl,
        forwardSecret: forwardSecretForMetadata,
        topics,
        retentionDays: body.retentionDays,
        concurrency: body.concurrency,
        rateDelayMs: body.rateDelayMs,
        maxBatchSize: body.maxBatchSize,
        hasAccessToken: Boolean(body.accessToken) || Boolean(existingGateway.hasAccessToken),
        hasSecretKey: Boolean(body.secretKey) || Boolean(existingGateway.hasSecretKey),
      }),
    });

    return { success: true, connection, gateway: gatewayResult };
  }

  @Post('gateway/test')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Test Webhook-SAPO gateway and Sapo credentials' })
  async testGateway(
    @Body() body: { gatewayBaseUrl: string; subdomain: string; accessToken?: string },
  ) {
    return this.sapoGatewayService.testSapoConnection(body);
  }

  @Post('gateway/register')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Register default Sapo webhook topics through Webhook-SAPO' })
  async registerGatewayWebhooks(
    @Body() body: { gatewayBaseUrl: string; webhookUrl?: string; topics?: string[] },
  ) {
    return this.sapoGatewayService.registerWebhooks(body);
  }

  @Get('sync/events')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Danh sách event đồng bộ Sapo' })
  async listSyncEvents(
    @Query('status') status?: string,
    @Query('topic') topic?: string,
    @Query('limit') limit?: string,
    @Req() req?: Request & RequestWithActor,
  ) {
    return this.sapoSyncService.listSyncEvents(getActorContext(req!).workspaceId, {
      status,
      topic,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('sync/conflicts')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Danh sách conflict đồng bộ Sapo' })
  async listSyncConflicts(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Req() req?: Request & RequestWithActor,
  ) {
    return this.sapoSyncService.listConflicts(getActorContext(req!).workspaceId, {
      status,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Post('sync/reconcile')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Đối soát mapping Sapo với dữ liệu local' })
  async reconcileMappings(@Req() req: Request & RequestWithActor) {
    return this.sapoReconciliationService.reconcileMappings(getActorContext(req).workspaceId);
  }

  @Post('sync/products')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Import sản phẩm, biến thể và tồn kho từ Sapo' })
  async syncProducts(@Req() req: Request & RequestWithActor) {
    const actor = getActorContext(req);
    const products = await this.sapoService.listProducts(actor.workspaceId);
    const imported = [];
    for (const product of products) {
      imported.push(
        await this.sapoSyncService.importCatalogProduct(
          SapoToCanonicalMapper.productToCatalog(product),
          actor.workspaceId,
        ),
      );
    }

    return { success: true, count: imported.length };
  }

  @Post('sync/orders')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Import mirror đơn hàng từ Sapo theo khoảng thời gian' })
  async syncOrders(
    @Body() body: { createdAtMin?: string; createdAtMax?: string; limit?: number } = {},
    @Req() req: Request & RequestWithActor,
  ) {
    const actor = getActorContext(req);
    const orders = await this.sapoService.listOrders(actor.workspaceId, body);
    const imported = [];
    for (const order of orders) {
      imported.push(
        await this.sapoSyncService.recordOrderMirror(
          SapoToCanonicalMapper.orderToCommerce(order),
          actor.workspaceId,
        ),
      );
    }

    return { success: true, count: imported.length };
  }

  @Get('test-qr')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Test tạo mã QR (Dùng để kiểm thử)' })
  async testCreateQr(
    @Query('amount') amount: string = '2000',
    @Query('note') note: string = 'Test QR Payment',
    @Req() req: Request & RequestWithActor,
  ) {
    const numAmount = parseInt(amount, 10) || 2000;
    return this.sapoService.createVietQrPaymentRequest(
      numAmount,
      note,
      getActorContext(req).workspaceId,
    );
  }
}

function cryptoHash(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function verifyGatewaySignature(rawBody: string, signatureHeader: string, secret: string): boolean {
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, 'hex'),
      Buffer.from(signatureHeader, 'hex'),
    );
  } catch {
    return false;
  }
}
