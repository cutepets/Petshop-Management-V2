'use client';

import Image from 'next/image';
import { Copy, Landmark, QrCode, RefreshCw } from 'lucide-react';
import type { OrderPaymentIntent } from '@/lib/api/order.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { findVietQrBank } from '@/lib/constants/vietqr-banks';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass } from '@/components/ui/form-layout';

export interface QrPaymentModalProps {
  isOpen: boolean;
  intent: OrderPaymentIntent | null;
  onClose: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

function formatCurrency(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(value)} đ`;
}

export function QrPaymentModal({
  isOpen,
  intent,
  onClose,
  onRefresh,
  isRefreshing = false,
}: QrPaymentModalProps) {
  if (!intent) return null;

  const orderNumber = intent.order?.orderNumber ?? intent.code;
  const bankLabel = intent.paymentMethod.bankName || intent.paymentMethod.name;
  const bank = findVietQrBank(intent.paymentMethod.bankName ?? null);
  const bankLogo = bank?.logo ?? null;
  const isPaid = intent.status === 'PAID';

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isPaid ? 'Đã nhận thanh toán' : `Chờ thanh toán qua ${bankLabel}`}
      description={
        isPaid
          ? `Đơn hàng ${orderNumber} đã được đối soát thành công từ webhook.`
          : `Đơn hàng ${orderNumber} đã được tạo và giữ lại để đối soát thanh toán.`
      }
      icon={
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
            isPaid ? 'bg-success/15 text-success' : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
          }`}
        >
          <QrCode size={18} />
        </div>
      }
      maxWidth="3xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Đóng
          </button>
          {onRefresh && !isPaid ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="shadow-xs inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-60"
            >
              <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} />
              Làm mới QR
            </button>
          ) : null}
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
        <div className="rounded-2xl border border-sky-500/20 bg-sky-500/5 p-3">
          {intent.qrUrl ? (
            <div className="bg-background-secondary relative overflow-hidden rounded-xl border-2 border-sky-500/30 px-4 py-5">
              <div className="absolute right-0 top-0 h-20 w-20 overflow-hidden">
                <div className="absolute right-[-30px] top-[10px] w-[120px] rotate-45 border-y-2 border-rose-400 bg-white py-1 text-center text-[10px] font-black tracking-[0.2em] text-rose-500">
                  QR
                </div>
              </div>

              <div className="text-foreground-muted text-center text-[11px] font-semibold">
                Mở ứng dụng ngân hàng quét QR Code
              </div>

              <div className="mt-2.5 flex items-center justify-center gap-1.5">
                <span className="text-2xl font-black tracking-tight text-rose-500">VIET</span>
                <span className="text-foreground-base text-2xl font-black tracking-tight">QR</span>
              </div>

              <div className="mt-3 rounded-2xl bg-white p-3">
                <Image
                  src={intent.qrUrl}
                  alt={`QR ${intent.transferContent}`}
                  className="mx-auto h-48 w-48 max-w-full"
                  width={400}
                  height={400}
                  unoptimized
                />
              </div>

              <div className="mt-3 flex items-center justify-center gap-3">
                <div className="text-foreground-muted text-[10.5px] font-bold uppercase tracking-[0.18em]">
                  napas247
                </div>
                {bankLogo ? (
                  <Image
                    src={bankLogo}
                    alt={bankLabel}
                    className="h-5 object-contain"
                    width={400}
                    height={400}
                    unoptimized
                  />
                ) : null}
              </div>

              <div className="text-foreground-base mt-4 space-y-1.5 text-[12px]">
                <div className="grid grid-cols-[78px_1fr] gap-2">
                  <span className="text-foreground-muted font-medium">Số tiền:</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(intent.amount).replace(' đ', ' VND')}
                  </span>
                </div>
                <div className="grid grid-cols-[78px_1fr] gap-2">
                  <span className="text-foreground-muted font-medium">Nội dung CK:</span>
                  <span className="truncate font-bold">{intent.transferContent}</span>
                </div>
                <div className="grid grid-cols-[78px_1fr] gap-2">
                  <span className="text-foreground-muted font-medium">Tên chủ TK:</span>
                  <span className="truncate font-bold">{intent.paymentMethod.accountHolder}</span>
                </div>
                <div className="grid grid-cols-[78px_1fr] gap-2">
                  <span className="text-foreground-muted font-medium">Số QR đơn:</span>
                  <span className="truncate font-bold">{intent.code}</span>
                </div>
              </div>

              <div className="text-foreground-muted mt-4 text-center text-[10px]">
                Mẫu in nội bộ được render trong hệ thống
              </div>
            </div>
          ) : (
            <div className="bg-background-secondary text-foreground-muted flex h-64 items-center justify-center rounded-xl border border-dashed border-sky-500/30 text-[13px]">
              Không tạo được hình QR
            </div>
          )}
        </div>

        <div className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="border-border bg-background-base rounded-xl border p-3.5">
              <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
                Số tiền
              </div>
              <div className="text-foreground-base mt-1.5 text-[20px] font-bold tabular-nums">
                {formatCurrency(intent.amount)}
              </div>
              <div className="text-foreground-muted mt-1 text-[11.5px]">
                {isPaid
                  ? 'Số tiền đã được đối soát thành công'
                  : 'Áp dụng đúng số tiền cần thu của đơn hàng'}
              </div>
            </div>
            <div className="border-border bg-background-base rounded-xl border p-3.5">
              <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
                Trạng thái
              </div>
              <div
                className={`mt-1.5 text-[14px] font-bold ${isPaid ? 'text-success' : 'text-sky-500'}`}
              >
                {intent.status}
              </div>
              <div className="text-foreground-muted mt-1 text-[11.5px]">
                {isPaid
                  ? `Xác nhận lúc ${
                      intent.paidAt
                        ? new Date(intent.paidAt).toLocaleString('vi-VN')
                        : new Date().toLocaleString('vi-VN')
                    }`
                  : intent.expiresAt
                    ? `Hạn đến ${new Date(intent.expiresAt).toLocaleString('vi-VN')}`
                    : 'Không giới hạn'}
              </div>
            </div>
          </div>

          {isPaid ? (
            <div className="border-success/30 bg-success/10 rounded-xl border p-3.5">
              <div className="text-success text-[13px] font-semibold">Thanh toán thành công</div>
              <div className="text-success/85 mt-1 text-[12.5px] leading-relaxed">
                Hệ thống đã nhận biến động số dư, đối soát đúng mã đơn và đủ số tiền. Có thể đóng
                cửa sổ này để tiếp tục in biên lai hoặc thao tác tiếp.
              </div>
            </div>
          ) : null}

          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
              Nội dung chuyển khoản
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="border-border bg-background-secondary text-foreground-base truncate rounded-lg border px-3 py-1.5 font-mono text-[13px] font-bold">
                {intent.transferContent}
              </span>
              <button
                type="button"
                aria-label="Copy nội dung chuyển khoản"
                onClick={() => {
                  navigator.clipboard.writeText(intent.transferContent);
                  toast.success('Đã copy nội dung chuyển khoản');
                }}
                className="border-border bg-background-secondary text-foreground-muted hover:text-foreground-base inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors"
              >
                <Copy size={15} />
              </button>
            </div>
            <div className="text-foreground-muted mt-2 text-[11.5px]">
              Nội dung đã gồm: tiền tố, ID chi nhánh, mã đơn và tên tài khoản giao dịch rút gọn.
            </div>
          </div>

          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
              Tài khoản nhận
            </div>
            <div className="text-foreground-base mt-2 flex items-center gap-2 text-[13.5px] font-semibold">
              <Landmark size={15} className="text-sky-500" />
              <span>{bankLabel}</span>
            </div>
            {bankLogo ? (
              <Image
                src={bankLogo}
                alt={bankLabel}
                className="mt-2 h-6 object-contain"
                width={400}
                height={400}
                unoptimized
              />
            ) : null}
            <div className="text-foreground-secondary mt-1.5 font-mono text-[13px]">
              {intent.paymentMethod.accountNumber}
            </div>
            <div className="text-foreground-muted mt-0.5 text-[12px]">
              {intent.paymentMethod.accountHolder}
            </div>
          </div>

          <div className="border-warning/30 bg-warning/10 rounded-xl border p-3.5">
            <div className="text-warning text-[13px] font-semibold">
              {isPaid ? 'Kết quả đối soát' : 'Lưu ý'}
            </div>
            {isPaid ? (
              <div className="text-warning/85 mt-1 text-[12.5px]">
                Nếu backup webhook gửi thêm dữ liệu trùng, hệ thống sẽ bỏ qua và không tạo lập phiếu
                thu.
              </div>
            ) : (
              <ul className="text-warning/85 mt-1.5 list-disc space-y-1 pl-4 text-[12.5px]">
                <li>Mở ứng dụng ngân hàng và quét đúng mã QR này.</li>
                <li>Không sửa số tiền hoặc nội dung chuyển khoản.</li>
                <li>Hệ thống sẽ cập nhật trạng thái thanh toán bằng webhook riêng.</li>
              </ul>
            )}
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
