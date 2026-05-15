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
import { SapoService } from './sapo.service.js';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('Sapo Integration')
@Controller('sapo')
export class SapoController {
  private readonly logger = new Logger(SapoController.name);

  constructor(private readonly sapoService: SapoService) {}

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
