'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, ExternalLink, FileText, ReceiptText } from 'lucide-react';
import { stockApi } from '@/lib/api/stock.api';
import type { FinanceTransaction } from '@/lib/api/finance.api';
import { AppDialog } from '@/components/ui/app-dialog';
import { FormGrid, FormSection, uiButtonSecondaryClass } from '@/components/ui/form-layout';

interface FinanceReceiptReconciliationModalProps {
  transaction: FinanceTransaction | null;
  onClose: () => void;
}

function formatCurrency(value: number | null | undefined) {
  return `${Math.round(Number(value ?? 0)).toLocaleString('vi-VN')}đ`;
}

function formatDateTime(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ReconcileMetric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="border-border bg-background-base min-w-0 rounded-lg border p-3">
      <div className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
        {label}
      </div>
      <div className="text-foreground-base mt-1 truncate text-[15px] font-bold tabular-nums">
        {value}
      </div>
      {hint ? (
        <div className="text-foreground-muted mt-0.5 truncate text-[11.5px]">{hint}</div>
      ) : null}
    </div>
  );
}

export function FinanceReceiptReconciliationModal({
  transaction,
  onClose,
}: FinanceReceiptReconciliationModalProps) {
  const receiptRef = transaction?.refNumber || transaction?.refId;
  const linkedReceiptQuery = useQuery({
    queryKey: ['finance', 'linked-receipt', receiptRef],
    queryFn: async () => {
      if (!receiptRef) return null;
      const response = await stockApi.getReceipt(receiptRef);
      return response.data?.data ?? null;
    },
    enabled: transaction?.refType === 'STOCK_RECEIPT' && Boolean(receiptRef),
  });

  const receipt = linkedReceiptQuery.data;

  const receiptPayments = useMemo(() => {
    const allocations = Array.isArray(receipt?.paymentAllocations)
      ? receipt.paymentAllocations
      : [];
    return allocations
      .map((allocation: any) => ({
        id: allocation.id,
        amount: Number(allocation.amount ?? 0),
        paymentNumber:
          allocation.payment?.paymentNumber ?? allocation.payment?.transactionId ?? allocation.id,
        paymentMethod: allocation.payment?.paymentMethod ?? 'BANK',
        paidAt: allocation.payment?.paidAt ?? null,
        notes: allocation.payment?.notes ?? null,
      }))
      .sort(
        (left: any, right: any) =>
          new Date(right.paidAt ?? 0).getTime() - new Date(left.paidAt ?? 0).getTime(),
      );
  }, [receipt?.paymentAllocations]);

  return (
    <AppDialog
      open={Boolean(transaction)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      eyebrow="Đối chiếu chứng từ"
      title={transaction?.voucherNumber ?? ''}
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <ArrowRightLeft size={17} />
        </div>
      }
      maxWidth="3xl"
      contentClassName="max-w-5xl"
      footer={
        <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
          Đóng
        </button>
      }
    >
      {transaction ? (
        <FormGrid cols={2} className="gap-4">
          <FormSection title="Phiếu thu chi trên sổ quỹ" icon={<ReceiptText size={15} />}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <ReconcileMetric label="Số phiếu" value={transaction.voucherNumber} />
                <ReconcileMetric
                  label="Số tiền"
                  value={formatCurrency(transaction.amount)}
                  hint={transaction.type === 'INCOME' ? 'Phiếu thu' : 'Phiếu chi'}
                />
                <ReconcileMetric label="Ngày giao dịch" value={formatDateTime(transaction.date)} />
                <ReconcileMetric label="Hình thức" value={transaction.paymentMethod || '-'} />
              </div>

              <div className="border-border bg-background-base rounded-lg border p-3 text-[13px]">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="text-foreground-muted text-[11.5px]">Loại tham chiếu</div>
                    <div className="text-foreground-base mt-0.5 font-medium">
                      {transaction.refType || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-foreground-muted text-[11.5px]">Mã tham chiếu</div>
                    <div className="text-foreground-base mt-0.5 font-medium">
                      {transaction.refNumber || transaction.refId || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-foreground-muted text-[11.5px]">Người nộp/nhận</div>
                    <div className="text-foreground-base mt-0.5 font-medium">
                      {transaction.payerName || 'Nội bộ'}
                    </div>
                  </div>
                  <div>
                    <div className="text-foreground-muted text-[11.5px]">Chi nhánh</div>
                    <div className="text-foreground-base mt-0.5 font-medium">
                      {transaction.branchName || transaction.branchId || 'Toàn hệ thống'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-border bg-background-base rounded-lg border p-3 text-[13px]">
                <div className="text-foreground-muted text-[11.5px]">Mô tả</div>
                <div className="text-foreground-base mt-0.5">{transaction.description}</div>
                <div className="text-foreground-muted mt-3 text-[11.5px]">Ghi chú</div>
                <div className="text-foreground-base mt-0.5">
                  {transaction.notes || 'Không có ghi chú'}
                </div>
              </div>
            </div>
          </FormSection>

          <FormSection
            title="Phiếu nhập liên kết"
            icon={<FileText size={15} />}
            actions={
              transaction.refType === 'STOCK_RECEIPT' && receiptRef ? (
                <Link
                  href={`/inventory/receipts/${receiptRef}`}
                  className="border-input-border bg-background-base text-foreground-secondary hover:border-primary-500/50 hover:text-foreground-base inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors"
                >
                  Mở phiếu nhập
                  <ExternalLink size={12} />
                </Link>
              ) : undefined
            }
          >
            {linkedReceiptQuery.isLoading ? (
              <div className="border-border bg-background-base text-foreground-muted rounded-lg border p-4 text-[13px]">
                Đang tải phiếu nhập liên kết...
              </div>
            ) : receipt ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <ReconcileMetric label="Số phiếu nhập" value={receipt.receiptNumber} />
                  <ReconcileMetric label="Nhà cung cấp" value={receipt.supplier?.name || '-'} />
                  <ReconcileMetric
                    label="Giá trị nhận"
                    value={formatCurrency(receipt.totalReceivedAmount ?? receipt.totalAmount)}
                  />
                  <ReconcileMetric label="Còn nợ" value={formatCurrency(receipt.debtAmount)} />
                </div>

                <div className="border-border bg-background-base rounded-lg border p-3 text-[13px]">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="text-foreground-muted text-[11.5px]">Trạng thái nhập</div>
                      <div className="text-foreground-base mt-0.5 font-medium">
                        {receipt.receiptStatus || receipt.status || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-foreground-muted text-[11.5px]">
                        Trạng thái thanh toán
                      </div>
                      <div className="text-foreground-base mt-0.5 font-medium">
                        {receipt.paymentStatus || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-foreground-muted text-[11.5px]">Tạo đơn</div>
                      <div className="text-foreground-base mt-0.5 font-medium">
                        {formatDateTime(receipt.createdAt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-foreground-muted text-[11.5px]">Nhập gần nhất</div>
                      <div className="text-foreground-base mt-0.5 font-medium">
                        {formatDateTime(receipt.receivedAt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-foreground-muted text-[11.5px]">Thanh toán gần nhất</div>
                      <div className="text-foreground-base mt-0.5 font-medium">
                        {formatDateTime(receipt.paymentDate)}
                      </div>
                    </div>
                    <div>
                      <div className="text-foreground-muted text-[11.5px]">Hoàn tất</div>
                      <div className="text-foreground-base mt-0.5 font-medium">
                        {formatDateTime(receipt.completedAt)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="border-border bg-background-base rounded-lg border p-3">
                  <div className="text-foreground-base text-[13px] font-semibold">
                    Lịch sử thanh toán liên kết
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {receiptPayments.length > 0 ? (
                      receiptPayments.map((payment: any) => (
                        <div
                          key={payment.id}
                          className="border-border bg-background-secondary flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-[13px]"
                        >
                          <div className="min-w-0">
                            <div className="text-foreground-base truncate font-medium">
                              {payment.paymentNumber}
                            </div>
                            <div className="text-foreground-muted text-[11.5px]">
                              {formatDateTime(payment.paidAt)} • {payment.paymentMethod}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                              {formatCurrency(payment.amount)}
                            </div>
                            {payment.notes ? (
                              <div className="text-foreground-muted text-[11.5px]">
                                {payment.notes}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-foreground-muted text-[13px]">
                        Chưa có dòng thanh toán liên kết.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="border-border bg-background-base text-foreground-muted rounded-lg border border-dashed p-4 text-[13px]">
                Giao dịch này chưa gắn với phiếu nhập NCC hoặc không có dữ liệu liên kết để đối
                chiếu.
              </div>
            )}
          </FormSection>
        </FormGrid>
      ) : null}
    </AppDialog>
  );
}
