'use client';

import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Boxes, History, Loader2, Package, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/PageLayout';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { uiButtonDangerClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { useAuthorization } from '@/hooks/useAuthorization';
import { comboApi } from '@/lib/api/combo.api';
import { inventoryApi } from '@/lib/api/inventory.api';
import { extractPriceBooks, PRICE_BOOK_QUERY_KEY } from '@/lib/price-books';

const ComboEditorModal = dynamic(
  () => import('../../../_components/combo-editor-modal').then((mod) => mod.ComboEditorModal),
  { ssr: false },
);

const COMBO_DETAIL_TABS: PageTabItem[] = [
  { id: 'components', label: 'Thành phần', icon: Boxes },
  { id: 'inventory', label: 'Tồn kho', icon: Package },
  { id: 'sales', label: 'Lịch sử bán', icon: History },
];

function parsePriceBookPrices(value: unknown): Record<string, number> {
  if (!value) return {};
  if (typeof value === 'object') return value as Record<string, number>;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

function orderStatusLabel(status?: string) {
  if (status === 'COMPLETED') return 'Hoàn tất';
  if (status === 'CANCELLED') return 'Đã hủy';
  if (status === 'PROCESSING') return 'Đang xử lý';
  return status || 'Đang xử lý';
}

function getPriceBookEntries(version: any, priceBooks: any[]) {
  const values = parsePriceBookPrices(version?.priceBookPrices);
  const knownEntries = priceBooks.map((priceBook) => ({
    id: priceBook.id,
    name: priceBook.name,
    value: Number(values[priceBook.id] ?? 0),
  }));
  if (knownEntries.length > 0) return knownEntries;
  return Object.entries(values).map(([id, value]) => ({ id, name: id, value: Number(value) }));
}

function getComponentPrice(component: any, priceBookId?: string) {
  const source = component.productVariant ?? component.product;
  const priceBooks = parsePriceBookPrices(source?.priceBookPrices);
  return Number(priceBooks[priceBookId ?? ''] ?? source?.price ?? component.product?.price ?? 0);
}

export function ComboDetailView({ comboId }: { comboId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization();
  const canRead = hasAnyPermission(['combo.read']);
  const canUpdate = hasAnyPermission(['combo.update']);
  const canDelete = hasAnyPermission(['combo.delete']);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'components' | 'inventory' | 'sales'>('components');

  const comboQuery = useQuery({
    queryKey: ['combo-detail', comboId],
    queryFn: () => comboApi.get(comboId),
    enabled: canRead,
  });
  const priceBooksQuery = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
    enabled: canRead,
  });
  const combo = comboQuery.data;
  const versions = Array.isArray(combo?.versions) ? combo.versions : [];
  const latestVersion = versions[0];
  const priceBooks = useMemo(
    () =>
      extractPriceBooks(priceBooksQuery.data).filter(
        (priceBook: any) => priceBook.isActive !== false,
      ),
    [priceBooksQuery.data],
  );
  const availabilityQuery = useQuery({
    queryKey: ['combo-availability', comboId, latestVersion?.id],
    queryFn: () => comboApi.availability(comboId),
    enabled: Boolean(latestVersion && combo?.isActive !== false),
  });

  useEffect(() => {
    if (!authLoading && !canRead) router.replace('/dashboard');
  }, [authLoading, canRead, router]);

  const handleDelete = async () => {
    if (!combo || !(await confirmDialog(`Xóa vĩnh viễn Combo "${combo.name}"?`))) return;
    try {
      await comboApi.archive(comboId);
      toast.success('Đã xóa Combo');
      queryClient.invalidateQueries({ queryKey: ['combos'] });
      router.push('/products/combos');
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? 'Không thể xóa Combo');
    }
  };

  if (authLoading || !canRead) return null;
  if (comboQuery.isLoading)
    return (
      <div className="text-foreground-muted flex h-40 items-center justify-center">
        <Loader2 className="animate-spin" size={22} />
      </div>
    );
  if (!combo) return <div className="text-error p-6 text-center">Không tìm thấy Combo</div>;

  const comboStatus = combo.isActive === false ? 'Ngừng bán' : 'Có thể bán';
  const priceEntries = getPriceBookEntries(latestVersion, priceBooks);

  return (
    <PageContainer maxWidth="full" className="min-w-0 gap-3 overflow-auto p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/products/combos"
          className="text-foreground-muted hover:text-primary-500 inline-flex items-center gap-2 text-sm transition-colors"
        >
          <ArrowLeft size={16} /> Combo
        </Link>
        <div className="flex items-center gap-2">
          {canUpdate && (
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              className={uiButtonSecondaryClass}
            >
              <Pencil size={15} /> Sửa
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className={uiButtonDangerClass}
            >
              <Trash2 size={15} /> Xóa
            </button>
          )}
        </div>
      </div>

      <div className="grid min-w-0 gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
        <section className="border-border bg-background-secondary flex items-center justify-center rounded-xl border p-3">
          <div className="border-border bg-background-tertiary flex aspect-square w-full max-w-[190px] items-center justify-center overflow-hidden rounded-xl border">
            {combo.image ? (
              <Image
                src={combo.image}
                alt={combo.name}
                width={360}
                height={360}
                unoptimized
                className="h-full w-full object-contain p-3"
              />
            ) : (
              <Boxes size={42} className="text-foreground-muted/50" />
            )}
          </div>
        </section>

        <section className="border-border bg-background-secondary min-w-0 rounded-xl border p-4">
          <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b pb-3.5">
            <div className="min-w-0">
              <h1 className="text-foreground-base truncate text-xl font-bold">
                {combo.name}
                {combo.code && (
                  <span className="text-foreground-muted font-mono text-sm font-normal">
                    {' '}
                    ({combo.code})
                  </span>
                )}
              </h1>
            </div>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${combo.isActive === false ? 'bg-background-tertiary text-foreground-muted' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}
            >
              {comboStatus}
            </span>
          </div>
          <h2 className="text-foreground-base mt-3 text-[15px] font-semibold">Thông tin Combo</h2>
          <div className="mt-3 grid gap-5 lg:grid-cols-[minmax(0,1fr)_250px]">
            <div>
              <div className="text-foreground-muted text-xs">Bảng giá Combo</div>
              <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-2 text-[13px] md:grid-cols-3">
                {priceEntries.length > 0 ? (
                  priceEntries.map((entry) => (
                    <span key={entry.id} className="whitespace-nowrap">
                      {entry.name}:{' '}
                      <strong className="tabular-nums">{formatMoney(entry.value)}</strong>
                    </span>
                  ))
                ) : (
                  <span className="text-foreground-muted">Chưa có bảng giá</span>
                )}
              </div>
            </div>
            <div className="grid gap-2 self-start">
              <InfoItem
                label="Tổng tồn kho"
                value={
                  latestVersion
                    ? availabilityQuery.isLoading
                      ? 'Đang tải...'
                      : `${availabilityQuery.data?.onHandCombos ?? 0}`
                    : '—'
                }
              />
              <InfoItem
                label="Có thể bán"
                value={
                  latestVersion
                    ? availabilityQuery.isLoading
                      ? 'Đang tải...'
                      : `${availabilityQuery.data?.availableCombos ?? 0}`
                    : '—'
                }
              />
            </div>
          </div>
          <div className="border-border mt-3 border-t pt-3">
            <div className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
              Mô tả
            </div>
            <p className="text-foreground-secondary mt-1.5 whitespace-pre-wrap text-[13px]">
              {combo.description || 'Chưa có mô tả'}
            </p>
          </div>
        </section>
      </div>

      <section className="border-border bg-background-secondary min-w-0 overflow-hidden rounded-xl border">
        <PageTabs
          tabs={COMBO_DETAIL_TABS}
          activeTab={activeTab}
          onChange={(tabId) => setActiveTab(tabId as 'components' | 'inventory' | 'sales')}
          sticky={false}
        />
        {activeTab === 'components' ? (
          <div className="p-4">
            <VersionCard version={latestVersion} priceBooks={priceBooks} />
          </div>
        ) : activeTab === 'inventory' ? (
          <ComboInventoryTab
            availability={availabilityQuery.data}
            isLoading={availabilityQuery.isLoading}
          />
        ) : (
          <SalesHistoryTab comboId={comboId} />
        )}
      </section>

      <ComboEditorModal
        isOpen={isEditOpen}
        mode="edit"
        combo={combo}
        onClose={() => setIsEditOpen(false)}
      />
    </PageContainer>
  );
}

function formatQuantity(value: unknown) {
  return Number(value ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
}

function ComboInventoryTab({
  availability,
  isLoading,
}: {
  availability?: any;
  isLoading: boolean;
}) {
  if (isLoading)
    return (
      <div className="text-foreground-muted flex h-48 items-center justify-center">
        <Loader2 className="animate-spin" size={20} />
      </div>
    );

  const branches = Array.isArray(availability?.branches) ? availability.branches : [];
  if (branches.length === 0) {
    return (
      <div className="text-foreground-muted flex h-48 items-center justify-center text-sm">
        Chưa có dữ liệu tồn kho theo chi nhánh.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
        <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
          <tr className="h-9">
            <th className="px-4 py-1.5">Chi nhánh</th>
            <th className="px-4 py-1.5 text-right">Tồn kho</th>
            <th className="px-4 py-1.5 text-right">Có thể bán</th>
            <th className="px-4 py-1.5 text-right">Đang giao dịch</th>
            <th className="px-4 py-1.5 text-right">Đang về</th>
          </tr>
        </thead>
        <tbody className="divide-border bg-background-secondary divide-y">
          {branches.map((branch: any) => (
            <tr key={branch.branchId} className="hover:bg-background-tertiary/50 h-9">
              <td className="text-foreground-base px-4 py-1.5 font-semibold">
                {branch.branchName ?? branch.branchCode ?? branch.branchId}
              </td>
              <td className="px-4 py-1.5 text-right font-semibold tabular-nums">
                {formatQuantity(branch.onHandCombos)}
              </td>
              <td className="px-4 py-1.5 text-right tabular-nums">
                {formatQuantity(branch.availableCombos)}
              </td>
              <td className="text-foreground-muted px-4 py-1.5 text-right tabular-nums">
                {formatQuantity(branch.reservedCombos)}
              </td>
              <td className="text-foreground-muted px-4 py-1.5 text-right tabular-nums">0</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function VersionCard({ version, priceBooks }: { version: any; priceBooks: any[] }) {
  if (!version)
    return (
      <div className="border-border text-foreground-muted rounded-xl border border-dashed p-8 text-center text-sm">
        Combo chưa có phiên bản cấu hình.
      </div>
    );
  const retailPriceBook =
    priceBooks.find((priceBook: any) => /lẻ|retail/i.test(priceBook.name ?? '')) ?? priceBooks[0];
  const components = Array.isArray(version.components) ? version.components : [];
  const totalQuantity = components.reduce(
    (total: number, component: any) => total + Number(component.quantity ?? 0),
    0,
  );
  const totalBasePrice = components.reduce(
    (total: number, component: any) =>
      total + getComponentPrice(component, retailPriceBook?.id) * Number(component.quantity ?? 0),
    0,
  );

  return (
    <section className="min-w-0">
      <div className="border-border overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
          <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
            <tr className="h-9">
              <th className="px-3 py-1.5 text-right">#</th>
              <th className="px-3 py-1.5">Sản phẩm</th>
              <th className="px-3 py-1.5">ĐVT</th>
              <th className="px-3 py-1.5 text-right">Số lượng</th>
              <th className="px-3 py-1.5 text-right">Đơn giá</th>
              <th className="px-3 py-1.5 text-right">Thành tiền</th>
            </tr>
          </thead>
          <tbody className="divide-border bg-background-secondary divide-y">
            {components.map((component: any, index: number) => {
              const productId = component.productId ?? component.product?.id;
              const productName = component.productVariant?.name ?? component.product?.name ?? '—';
              const sku = component.productVariant?.sku ?? component.product?.sku;
              const unitPrice = getComponentPrice(component, retailPriceBook?.id);
              const lineTotal = unitPrice * Number(component.quantity ?? 0);
              return (
                <tr key={component.id} className="hover:bg-background-tertiary/50 h-9">
                  <td className="text-foreground-muted px-3 py-1.5 text-right tabular-nums">
                    {index + 1}
                  </td>
                  <td className="px-3 py-1.5 font-medium">
                    <div className="flex flex-nowrap items-baseline gap-2 whitespace-nowrap">
                      {productId ? (
                        <Link
                          href={`/products/${productId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          {productName}
                        </Link>
                      ) : (
                        productName
                      )}
                      {sku && (
                        <span className="text-foreground-muted font-mono text-xs font-normal">
                          · {sku}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="text-foreground-muted px-3 py-1.5">
                    {component.productVariant?.unitLabel ?? component.product?.unit ?? 'cái'}
                  </td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                    {component.quantity}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(unitPrice)}</td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                    {formatMoney(lineTotal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-border bg-background-tertiary/60 border-t">
            <tr className="h-9">
              <td colSpan={3} className="px-3 py-1.5 text-right text-[13px] font-semibold">
                Tổng
              </td>
              <td className="px-3 py-1.5 text-right text-[13px] font-bold tabular-nums">
                {totalQuantity}
              </td>
              <td className="px-3 py-1.5 text-right text-[13px] font-semibold">Tổng giá gốc</td>
              <td className="px-3 py-1.5 text-right text-[13px] font-bold tabular-nums">
                {formatMoney(totalBasePrice)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function SalesHistoryTab({ comboId }: { comboId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['combo-sales-history', comboId],
    queryFn: () => comboApi.salesHistory(comboId, { page: 1, limit: 50 }),
  });
  const items = Array.isArray(data?.data) ? data.data : [];

  if (isLoading)
    return (
      <div className="text-foreground-muted flex h-48 items-center justify-center">
        <Loader2 className="animate-spin" size={20} />
      </div>
    );
  if (items.length === 0)
    return (
      <div className="text-foreground-muted flex h-48 flex-col items-center justify-center gap-2 text-sm">
        <History size={28} className="opacity-40" />
        Chưa có lịch sử bán Combo.
      </div>
    );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
        <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
          <tr className="h-9">
            <th className="px-4 py-1.5">Thời gian</th>
            <th className="px-4 py-1.5">Đơn hàng</th>
            <th className="px-4 py-1.5">Chi nhánh</th>
            <th className="px-4 py-1.5">Nhân viên</th>
            <th className="px-4 py-1.5 text-right">Số lượng</th>
            <th className="px-4 py-1.5 text-right">Đơn giá</th>
            <th className="px-4 py-1.5 text-right">Thành tiền</th>
            <th className="px-4 py-1.5">Trạng thái</th>
          </tr>
        </thead>
        <tbody className="divide-border bg-background-secondary divide-y">
          {items.map((item: any) => (
            <tr key={item.id} className="hover:bg-background-tertiary/50 h-9">
              <td className="text-foreground-muted px-4 py-1.5 tabular-nums">
                {new Date(item.order?.createdAt ?? item.createdAt).toLocaleString('vi-VN')}
              </td>
              <td className="px-4 py-1.5">
                {item.order?.id ? (
                  <Link
                    href={`/orders/${item.order.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary-600 dark:text-primary-400 font-semibold hover:underline"
                  >
                    {item.order.orderNumber}
                  </Link>
                ) : (
                  '—'
                )}
              </td>
              <td className="px-4 py-1.5">{item.order?.branch?.name ?? '—'}</td>
              <td className="px-4 py-1.5">{item.order?.staff?.fullName ?? '—'}</td>
              <td className="px-4 py-1.5 text-right font-semibold tabular-nums">{item.quantity}</td>
              <td className="px-4 py-1.5 text-right tabular-nums">
                {formatMoney(Number(item.unitPrice ?? 0))}
              </td>
              <td className="px-4 py-1.5 text-right font-semibold tabular-nums">
                {formatMoney(Number(item.subtotal ?? 0))}
              </td>
              <td className="px-4 py-1.5">
                <span className="bg-background-tertiary rounded-full px-2 py-0.5 text-xs font-semibold">
                  {orderStatusLabel(item.order?.status)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border/60 flex items-center justify-between gap-4 border-b py-1.5 last:border-b-0">
      <span className="text-foreground-muted text-xs">{label}</span>
      <strong className="text-base font-semibold tabular-nums">{value}</strong>
    </div>
  );
}
