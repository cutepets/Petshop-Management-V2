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
} from '@nestjs/common';
import { Request, Response } from 'express';
import * as crypto from 'crypto';
import { SapoService } from './sapo.service.js';
import { SapoToCanonicalMapper } from './sapo.mapper.js';
import { SapoSyncService } from './sapo-sync.service.js';
import { SapoWebhookDispatcherService } from './sapo-webhook-dispatcher.service.js';
import { SapoReconciliationService } from './sapo-reconciliation.service.js';
import { DEFAULT_SAPO_WEBHOOK_TOPICS, SapoGatewayService } from './sapo-gateway.service.js';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('Sapo Integration')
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
    const externalEventId = `${tenantDomain}:${topic}:${payload.id ?? cryptoHash(rawBodyStr)}`;

    const event = await this.sapoSyncService.recordSyncEvent({
      externalEventId,
      topic,
      payload,
    });

    if (event.status !== 'DUPLICATE') {
      void this.sapoWebhookDispatcher
        .dispatch({ eventId: externalEventId, topic, payload })
        .catch((error) => this.logger.error(`Sapo webhook dispatch failed: ${error?.message ?? error}`));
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
  @ApiOperation({ summary: 'Import chi nhánh/location từ Sapo vào tenant sạch' })
  async syncLocations() {
    const locations = await this.sapoService.listLocations();
    const imported = [];
    for (const location of locations) {
      imported.push(await this.sapoSyncService.importLocation(SapoToCanonicalMapper.locationToCanonical(location)));
    }

    return { success: true, count: imported.length };
  }

  @Get('connection')
  @ApiOperation({ summary: 'Trạng thái kết nối và chế độ chạy Sapo' })
  async getConnection() {
    return this.sapoSyncService.getConnection();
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

    const forwardSecret = await this.sapoSyncService.getGatewayForwardSecret();
    const bodyText = JSON.stringify(payload);
    if (!forwardSecret || !verifyGatewaySignature(bodyText, gatewaySignature, forwardSecret)) {
      this.logger.warn('Gateway webhook signature verification failed');
      throw new UnauthorizedException('Invalid gateway signature');
    }

    const topic = String(payload.topic ?? 'unknown');
    const externalEventId = `gateway:${topic}:${payload.event_id ?? payload.id ?? cryptoHash(bodyText)}`;
    const event = await this.sapoSyncService.recordSyncEvent({
      externalEventId,
      topic,
      payload,
    });

    if (event.status !== 'DUPLICATE') {
      void this.sapoWebhookDispatcher
        .dispatch({ eventId: externalEventId, topic, payload })
        .catch((error) => this.logger.error(`Webhook-SAPO dispatch failed: ${error?.message ?? error}`));
    }

    return res.status(200).send('OK');
  }

  @Post('connection')
  @ApiOperation({ summary: 'Lưu cấu hình chế độ chạy Sapo' })
  async upsertConnection(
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
    return this.sapoSyncService.upsertConnection(body);
  }

  @Get('gateway/defaults')
  @ApiOperation({ summary: 'Default Webhook-SAPO gateway URLs and topics' })
  async getGatewayDefaults(@Query('gatewayBaseUrl') gatewayBaseUrl?: string) {
    return {
      webhookUrl: gatewayBaseUrl ? this.sapoGatewayService.defaultWebhookUrl(gatewayBaseUrl) : '',
      forwardUrl: this.sapoGatewayService.defaultForwardUrl(),
      topics: DEFAULT_SAPO_WEBHOOK_TOPICS,
    };
  }

  @Post('gateway/configure')
  @ApiOperation({ summary: 'Configure Webhook-SAPO gateway for automatic sync' })
  async configureGateway(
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
    const gatewayBaseUrl = body.gatewayBaseUrl.trim().replace(/\/+$/, '');
    const webhookUrl = body.webhookUrl?.trim() || this.sapoGatewayService.defaultWebhookUrl(gatewayBaseUrl);
    const forwardUrl = body.forwardUrl?.trim() || this.sapoGatewayService.defaultForwardUrl();
    const topics = body.topics?.length ? body.topics : [...DEFAULT_SAPO_WEBHOOK_TOPICS];
    const existingConnection = await this.sapoSyncService.getConnection();
    const existingGateway = ((existingConnection?.metadata as any)?.gateway ?? {}) as Record<string, any>;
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
  @ApiOperation({ summary: 'Test Webhook-SAPO gateway and Sapo credentials' })
  async testGateway(
    @Body() body: { gatewayBaseUrl: string; subdomain: string; accessToken?: string },
  ) {
    return this.sapoGatewayService.testSapoConnection(body);
  }

  @Post('gateway/register')
  @ApiOperation({ summary: 'Register default Sapo webhook topics through Webhook-SAPO' })
  async registerGatewayWebhooks(
    @Body() body: { gatewayBaseUrl: string; webhookUrl?: string; topics?: string[] },
  ) {
    return this.sapoGatewayService.registerWebhooks(body);
  }

  @Get('sync/events')
  @ApiOperation({ summary: 'Danh sách event đồng bộ Sapo' })
  async listSyncEvents(
    @Query('status') status?: string,
    @Query('topic') topic?: string,
    @Query('limit') limit?: string,
  ) {
    return this.sapoSyncService.listSyncEvents({
      status,
      topic,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('sync/conflicts')
  @ApiOperation({ summary: 'Danh sách conflict đồng bộ Sapo' })
  async listSyncConflicts(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    return this.sapoSyncService.listConflicts({
      status,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Post('sync/reconcile')
  @ApiOperation({ summary: 'Đối soát mapping Sapo với dữ liệu local' })
  async reconcileMappings() {
    return this.sapoReconciliationService.reconcileMappings();
  }

  @Post('sync/products')
  @ApiOperation({ summary: 'Import sản phẩm, biến thể và tồn kho từ Sapo' })
  async syncProducts() {
    const products = await this.sapoService.listProducts();
    const imported = [];
    for (const product of products) {
      imported.push(await this.sapoSyncService.importCatalogProduct(SapoToCanonicalMapper.productToCatalog(product)));
    }

    return { success: true, count: imported.length };
  }

  @Post('sync/orders')
  @ApiOperation({ summary: 'Import mirror đơn hàng từ Sapo theo khoảng thời gian' })
  async syncOrders(
    @Body() body: { createdAtMin?: string; createdAtMax?: string; limit?: number } = {},
  ) {
    const orders = await this.sapoService.listOrders(body);
    const imported = [];
    for (const order of orders) {
      imported.push(await this.sapoSyncService.recordOrderMirror(SapoToCanonicalMapper.orderToCommerce(order)));
    }

    return { success: true, count: imported.length };
  }

  @Get('test-qr')
  @ApiOperation({ summary: 'Test tạo mã QR (Dùng để kiểm thử)' })
  async testCreateQr(
    @Query('amount') amount: string = '2000',
    @Query('note') note: string = 'Test QR Payment',
  ) {
    const numAmount = parseInt(amount, 10) || 2000;
    return this.sapoService.createVietQrPaymentRequest(numAmount, note);
  }
}

function cryptoHash(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function verifyGatewaySignature(rawBody: string, signatureHeader: string, secret: string): boolean {
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signatureHeader, 'hex'));
  } catch {
    return false;
  }
}
