import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { DatabaseService } from '../../database/database.service.js';

@Injectable()
export class SapoService {
  private readonly logger = new Logger(SapoService.name);
  private readonly sapoDomain: string;
  private readonly accessToken: string | undefined;
  private readonly apiKey: string | undefined;
  private readonly locationId: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly db: DatabaseService,
  ) {
    this.sapoDomain = this.configService.get<string>('SAPO_DOMAIN', 'cutepets-pk.mysapogo.com');
    this.accessToken = this.configService.get<string>('SAPO_ACCESS_TOKEN');
    this.apiKey = this.configService.get<string>('SAPO_API_KEY');
    this.locationId = this.configService.get<number>('SAPO_LOCATION_ID', 54943);
  }

  async listLocations(workspaceId: string) {
    const response = await this.fetchAdminJson('/locations.json', workspaceId);
    return response.locations ?? [];
  }

  async listProducts(workspaceId: string) {
    const response = await this.fetchAdminJson('/products.json', workspaceId);
    return response.products ?? [];
  }

  async listOrders(
    workspaceId: string,
    params: { createdAtMin?: string; createdAtMax?: string; limit?: number } = {},
  ) {
    const query = new URLSearchParams();
    query.set('limit', String(params.limit ?? 250));
    if (params.createdAtMin) query.set('created_at_min', params.createdAtMin);
    if (params.createdAtMax) query.set('created_at_max', params.createdAtMax);

    const response = await this.fetchAdminJson(`/orders.json?${query.toString()}`, workspaceId);
    return response.orders ?? [];
  }

  async getProduct(productId: string | number, workspaceId: string) {
    const response = await this.fetchAdminJson(`/products/${productId}.json`, workspaceId);
    return response.product;
  }

  async getOrder(orderId: string | number, workspaceId: string) {
    const response = await this.fetchAdminJson(`/orders/${orderId}.json`, workspaceId);
    return response.order;
  }

  async fetchAdminJson(path: string, workspaceId: string) {
    const runtimeConfig = await this.getRuntimeSapoConfig(workspaceId);
    if (!runtimeConfig.accessToken) {
      throw new Error('SAPO_ACCESS_TOKEN is not configured');
    }

    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const response = await fetch(`https://${runtimeConfig.domain}/admin${normalizedPath}`, {
      headers: {
        'X-Sapo-Access-Token': runtimeConfig.accessToken,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Sapo API Error ${response.status}: ${errorText}`);
    }

    return response.json() as Promise<any>;
  }

  private async getRuntimeSapoConfig(workspaceId: string) {
    const connection = await (this.db as any)['externalConnection']?.findFirst?.({
      where: { provider: 'SAPO', workspaceId: workspaceId.trim(), isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (!connection)
      throw new ConflictException('Sapo connection is not configured for this workspace');

    return {
      domain: this.normalizeSapoDomain(connection?.tenantDomain ?? this.sapoDomain),
      accessToken: connection?.accessTokenEnc ?? this.accessToken,
    };
  }

  private normalizeSapoDomain(value: string) {
    return value.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }

  /**
   * Tạo đơn hàng mồi trên Sapo và lấy mã QR thanh toán (BIDV VietQR)
   * @param amount Số tiền thanh toán
   * @param orderNote Ghi chú đơn hàng
   * @returns Dữ liệu mã QR hoặc lỗi
   */
  async createVietQrPaymentRequest(amount: number, orderNote: string, workspaceId: string) {
    const runtimeConfig = await this.getRuntimeSapoConfig(workspaceId);
    if (!runtimeConfig.accessToken) {
      throw new Error('Sapo access token is not configured for this workspace');
    }

    const sapoApiUrl = `https://${runtimeConfig.domain}/admin`;

    try {
      this.logger.log(`[1] Đang tạo đơn hàng tạm trên Sapo với số tiền ${amount}...`);

      // BƯỚC 1: TẠO ĐƠN HÀNG (Dùng OpenAPI)
      const createOrderResponse = await fetch(`${sapoApiUrl}/orders.json`, {
        method: 'POST',
        headers: {
          'X-Sapo-Access-Token': runtimeConfig.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          order: {
            note: orderNote,
            location_id: this.locationId,
            tags: 'App_Payment', // Gắn tag để dễ lọc rác
            order_line_items: [
              {
                quantity: 1,
                price: amount,
                note: 'App Payment Request',
              },
            ],
            prepayments: [
              {
                payment_method_id: 3651010, // ID của BIDV VietQR
                payment_method_name: 'BIDV VietQR',
                amount: amount,
                paid_amount: amount,
              },
            ],
          },
        }),
      });

      if (!createOrderResponse.ok) {
        const errorText = await createOrderResponse.text();
        throw new Error(`Sapo API Error: ${errorText}`);
      }

      const orderDataResponse = (await createOrderResponse.json()) as any;
      const orderData = orderDataResponse.order;
      const orderId = orderData.id;
      const paymentId = orderData.prepayments[0]?.id;

      if (!paymentId) throw new Error('Không tìm thấy prepayment ID trong response');

      this.logger.log(
        `[2] Tạo đơn thành công! OrderID: ${orderId}, PaymentID: ${paymentId}. Đang lấy chuỗi QR...`,
      );

      // BƯỚC 2: GỌI API ĐỂ LẤY CHUỖI QR TỪ ORDER_ID & PAYMENT_ID
      const qrResponse = await fetch(
        `${sapoApiUrl}/orders/${orderId}/prepayments/${paymentId}/qr_code.json`,
        {
          headers: {
            'X-Sapo-Access-Token': runtimeConfig.accessToken,
          },
        },
      );

      if (!qrResponse.ok) {
        const errorText = await qrResponse.text();
        throw new Error(`Sapo QR API Error: ${errorText}`);
      }

      const qrData = (await qrResponse.json()) as any;
      this.logger.log('[3] Thành công lấy mã QR!');

      return {
        success: true,
        orderId,
        paymentId,
        qrUrl: qrData.qr_url, // Chuỗi "000201010212..." hoặc URL
        bankAccount: qrData.bank_account,
        bankName: qrData.bank_name,
        transferContent: qrData.transfer_content, // Nội dung chuyển khoản theo chuẩn Sapo sinh ra
      };
    } catch (error: any) {
      this.logger.error('Lỗi khi tạo Payment Request:', error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Xác thực chữ ký HMAC từ Webhook Sapo
   * @param rawBody Chuỗi raw body từ request
   * @param sapoHmacHeader Header X-Sapo-Hmac-Sha256
   */
  verifySapoWebhook(rawBody: string, sapoHmacHeader: string): boolean {
    if (!this.apiKey) {
      this.logger.warn('SAPO_API_KEY is not configured for HMAC verification');
      return false; // Phải có API KEY để verify an toàn
    }

    const generatedSignature = crypto
      .createHmac('sha256', this.apiKey)
      .update(rawBody)
      .digest('base64');

    return generatedSignature === sapoHmacHeader;
  }
}
