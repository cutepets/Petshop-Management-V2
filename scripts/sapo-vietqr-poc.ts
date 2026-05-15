import crypto from 'crypto';

// ==========================================
// THÔNG SỐ CẤU HÌNH TỪ SAPO
// ==========================================
const SAPO_DOMAIN = 'cutepets-pk.mysapogo.com';
const ACCESS_TOKEN = process.env.SAPO_ACCESS_TOKEN || 'your_access_token_here';
const API_KEY = process.env.SAPO_API_KEY || 'your_api_key_here'; // Dùng để mã hóa HMAC
const LOCATION_ID = 54943; // ID chi nhánh của cửa hàng

const SAPO_API_URL = `https://${SAPO_DOMAIN}/admin`;

// ==========================================
// 1. TẠO ĐƠN VÀ LẤY MÃ QR
// ==========================================
export async function createVietQrPaymentRequest(amount: number, orderNote: string) {
  try {
    console.log(`[1] Đang tạo đơn hàng tạm trên Sapo với số tiền ${amount}...`);
    // BƯỚC 1: TẠO ĐƠN HÀNG (Dùng OpenAPI)
    const createOrderResponse = await fetch(
      `${SAPO_API_URL}/orders.json`,
      {
        method: 'POST',
        headers: {
          'X-Sapo-Access-Token': ACCESS_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          order: {
            note: orderNote,
            location_id: LOCATION_ID,
            // Đơn mồi, tạo line item giả có giá trị bằng amount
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
      }
    );

    if (!createOrderResponse.ok) {
      const errorText = await createOrderResponse.text();
      throw new Error(`Sapo API Error: ${errorText}`);
    }

    const { order: orderData } = await createOrderResponse.json() as any;
    const orderId = orderData.id;
    // Giả sử prepayment đầu tiên là VietQR
    const paymentId = orderData.prepayments[0]?.id;

    if (!paymentId) throw new Error('Không tìm thấy prepayment ID trong response');

    console.log(`[2] Tạo đơn thành công! OrderID: ${orderId}, PaymentID: ${paymentId}. Đang lấy chuỗi QR...`);

    // BƯỚC 2: GỌI API ĐỂ LẤY CHUỖI QR TỪ ORDER_ID & PAYMENT_ID
    const qrResponse = await fetch(
      `${SAPO_API_URL}/orders/${orderId}/prepayments/${paymentId}/qr_code.json`,
      {
        headers: {
          'X-Sapo-Access-Token': ACCESS_TOKEN,
        },
      }
    );

    if (!qrResponse.ok) {
      const errorText = await qrResponse.text();
      throw new Error(`Sapo QR API Error: ${errorText}`);
    }

    const qrData = await qrResponse.json() as any;
    console.log('[3] Thành công lấy mã QR!');
    
    return {
      success: true,
      orderId,
      paymentId,
      qrUrl: qrData.qr_url,          // Chuỗi "000201010212..." hoặc URL
      bankAccount: qrData.bank_account,
      bankName: qrData.bank_name,
      transferContent: qrData.transfer_content, // Nội dung chuyển khoản theo chuẩn Sapo sinh ra
    };

  } catch (error: any) {
    console.error('Lỗi khi tạo Payment Request:', error.message);
    return { success: false, error: error.message };
  }
}

// ==========================================
// 2. LẤY DANH SÁCH ĐƠN ĐÃ THANH TOÁN (BULK)
// ==========================================
/**
 * Lấy danh sách đơn hàng mồi đã thanh toán thành công từ Sapo.
 * Filter bằng tag "App_Payment" để tách biệt khỏi đơn POS thật.
 *
 * @param sinceDate - Lấy từ ngày này trở đi (ISO 8601), mặc định hôm nay
 * @param limit     - Số lượng tối đa mỗi trang (max 250)
 */
export async function listPaidOrders(sinceDate?: string, limit = 50) {
  const fromDate = sinceDate ?? new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const params = new URLSearchParams({
    financial_status: 'paid',
    tag: 'App_Payment',         // Chỉ lấy đơn mồi do App tạo
    created_at_min: fromDate,
    limit: String(limit),
    fields: 'id,financial_status,total_price,note,prepayments,created_at,tags',
  });

  const response = await fetch(`${SAPO_API_URL}/orders.json?${params}`, {
    headers: { 'X-Sapo-Access-Token': ACCESS_TOKEN },
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Sapo listPaidOrders Error: ${err}`);
  }

  const { orders } = await response.json() as any;
  console.log(`[listPaidOrders] Tìm thấy ${orders.length} đơn đã thanh toán từ ${fromDate}`);

  // Map lại thông tin cần thiết
  return orders.map((o: any) => ({
    orderId: o.id,
    amount: o.total_price,
    note: o.note,
    paidAt: o.prepayments?.[0]?.updated_at,
    financialStatus: o.financial_status,
    createdAt: o.created_at,
  }));
}

// ==========================================
// 3. CHECK TRẠNG THÁI 1 PAYMENT (POLLING)
//    Đây là API anh đã thấy trong curl — chỉ dùng khi cần poll đơn lẻ
// ==========================================
/**
 * Poll trạng thái 1 payment cụ thể — dùng khi hiển thị màn hình chờ QR.
 * Nếu `financial_status === 'paid'` → thanh toán xong.
 */
export async function checkSinglePayment(orderId: number, paymentId: number) {
  const response = await fetch(
    `${SAPO_API_URL}/orders/${orderId}/prepayments/${paymentId}.json?check_cancel_order=true`,
    { headers: { 'X-Sapo-Access-Token': ACCESS_TOKEN } }
  );

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Sapo checkPayment Error: ${err}`);
  }

  const data = await response.json() as any;
  const prepayment = data.prepayment;

  return {
    orderId,
    paymentId,
    status: prepayment?.status,            // "pending" | "paid" | "cancelled"
    amount: prepayment?.amount,
    paidAmount: prepayment?.paid_amount,
    isPaid: prepayment?.status === 'paid',
  };
}

// ==========================================
// 4. XÁC THỰC WEBHOOK HMAC TỪ SAPO
// ==========================================
export function verifySapoWebhook(rawBody: string, sapoHmacHeader: string): boolean {
  // Sapo dùng Secret Key (ở đây là API Key / Shared Secret) để hash chuẩn sha256 base64
  const generatedSignature = crypto
    .createHmac('sha256', API_KEY)
    .update(rawBody)
    .digest('base64');

  // Khớp với Header từ Sapo đẩy sang (X-Sapo-Hmac-Sha256)
  return generatedSignature === sapoHmacHeader;
}

// ==========================================
// EXPRESS.JS CONTROLLER EXAMPLE (Webhook Listener)
// ==========================================
/*
app.post('/webhook/sapo-vietqr', express.text({ type: 'application/json' }), async (req, res) => {
  const hmacHeader = req.headers['x-sapo-hmac-sha256'] as string;
  const rawBody = req.body; // Phải lấy raw body dạng string chuẩn chưa parse object

  if (!verifySapoWebhook(rawBody, hmacHeader)) {
    console.error('Cảnh báo: Phát hiện gọi giả mạo Webhook, HMAC không khớp!');
    return res.status(401).send('Unauthorized');
  }

  const payload = JSON.parse(rawBody);
  const orderId = payload.id;
  const financialStatus = payload.financial_status; // "paid"

  if (financialStatus === 'paid') {
    console.log(`[WEBHOOK] Tiền đã vào tài khoản Sapo cho đơn hàng ${orderId}! Cập nhật dữ liệu bên App...`);
    // => TODO: Lấy orderId tra cứu trong DB của hệ thống và cộng tiền / active tính năng cho User.
  }

  // Sapo yêu cầu phản hồi 200 OK ngay lập tức để không bị retry
  return res.status(200).send('OK');
});
*/
