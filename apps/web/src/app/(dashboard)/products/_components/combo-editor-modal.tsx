'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Minus, PackagePlus, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { uploadApi } from '@/lib/api';
import {
  comboApi,
  type ComboComponentPayload,
  type ComboVersionPayload,
} from '@/lib/api/combo.api';
import { inventoryApi } from '@/lib/api/inventory.api';
import { extractPriceBooks, PRICE_BOOK_QUERY_KEY } from '@/lib/price-books';
import { ImageCell } from './product-list.cells';

type DraftComponent = ComboComponentPayload & {
  key: string;
  product?: any;
  productVariant?: any;
};

type ProductChoice = {
  key: string;
  product: any;
  variant?: any;
  productId: string;
  productVariantId?: string;
};

type ComboEditorModalProps = {
  isOpen: boolean;
  mode: 'create' | 'edit';
  combo?: any;
  onClose: () => void;
  onSaved?: () => void;
};

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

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

function extractProducts(response: any): any[] {
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.items)) return response.items;
  return Array.isArray(response) ? response : [];
}

function productPrice(product: any, variantId?: string, priceBookId?: string) {
  const variant = product?.variants?.find((item: any) => item.id === variantId);
  const source = variant ?? product;
  const priceBooks = parsePriceBookPrices(source?.priceBookPrices);
  const price = priceBookId ? priceBooks[priceBookId] : undefined;
  return Number(price ?? source?.price ?? source?.basePrice ?? product?.price ?? 0);
}

function productLabel(product: any) {
  return [product?.name, product?.sku].filter(Boolean).join(' · ');
}

function choiceLabel(choice: ProductChoice) {
  if (!choice.variant) return productLabel(choice.product);
  return [
    choice.product?.name,
    choice.variant.name || choice.variant.variantLabel || choice.variant.sku,
  ]
    .filter(Boolean)
    .join(' · ');
}

function choiceSearchText(choice: ProductChoice) {
  return [
    choice.product?.name,
    choice.product?.sku,
    choice.product?.barcode,
    choice.variant?.name,
    choice.variant?.variantLabel,
    choice.variant?.sku,
    choice.variant?.barcode,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function ProductSearchBox({
  choices,
  onSelect,
}: {
  choices: ProductChoice[];
  onSelect: (choice: ProductChoice) => void;
}) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? choices.filter((choice) => choiceSearchText(choice).includes(normalizedQuery)).slice(0, 10)
    : [];

  return (
    <div className="relative">
      <Search
        size={16}
        className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
      />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Tìm và chọn phiên bản cuối..."
        className={`${uiInputClass} pl-9 pr-3`}
      />
      {matches.length > 0 && (
        <div className="border-border bg-background-secondary absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-72 overflow-y-auto rounded-lg border p-1 shadow-xl">
          {matches.map((choice) => (
            <button
              type="button"
              key={choice.key}
              onClick={() => {
                onSelect(choice);
                setQuery('');
              }}
              className="hover:bg-background flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{choiceLabel(choice)}</span>
                <span className="text-foreground-muted block truncate text-xs">
                  {choice.variant?.sku || choice.product?.sku || 'Không có SKU'} ·{' '}
                  {choice.variant?.unitLabel || choice.product?.unit || 'cái'}
                </span>
              </span>
              <span className="text-foreground-muted shrink-0 text-xs">
                {formatMoney(productPrice(choice.product, choice.productVariantId))}
              </span>
            </button>
          ))}
        </div>
      )}
      {normalizedQuery && matches.length === 0 && (
        <div className="border-border bg-background-secondary text-foreground-muted absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-lg border p-3 text-xs shadow-xl">
          Không tìm thấy phiên bản sản phẩm đang bán.
        </div>
      )}
    </div>
  );
}

export function ComboEditorModal({ isOpen, mode, combo, onClose, onSaved }: ComboEditorModalProps) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [fallbackPrice, setFallbackPrice] = useState('');
  const [priceBookPrices, setPriceBookPrices] = useState<Record<string, number>>({});
  const [image, setImage] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [components, setComponents] = useState<DraftComponent[]>([]);

  const productsQuery = useQuery({
    queryKey: ['combo-product-options'],
    queryFn: () => inventoryApi.getProducts({ limit: 200, saleStatus: 'active' }),
    enabled: isOpen,
  });
  const priceBooksQuery = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
    enabled: isOpen,
  });

  const products = useMemo(() => extractProducts(productsQuery.data), [productsQuery.data]);
  const productChoices = useMemo<ProductChoice[]>(
    () =>
      products.flatMap((product) => {
        const variants = (product.variants ?? []).filter(
          (variant: any) => variant.isActive !== false && !variant.deletedAt,
        );
        if (variants.length === 0)
          return [{ key: `${product.id}:base`, product, productId: product.id }];
        return variants.map((variant: any) => ({
          key: `${product.id}:${variant.id}`,
          product,
          variant,
          productId: product.id,
          productVariantId: variant.id,
        }));
      }),
    [products],
  );
  const priceBooks = useMemo(
    () =>
      extractPriceBooks(priceBooksQuery.data).filter(
        (priceBook: any) => priceBook.isActive !== false,
      ),
    [priceBooksQuery.data],
  );
  const retailPriceBook =
    priceBooks.find((priceBook: any) => /lẻ|retail/i.test(priceBook.name ?? '')) ?? priceBooks[0];
  const latestVersion = combo?.versions?.[0];

  useEffect(() => {
    if (!isOpen) return;
    setCode(combo?.code ?? '');
    setName(combo?.name ?? '');
    setDescription(combo?.description ?? '');
    setIsActive(combo?.isActive !== false);
    setImage(combo?.image ?? '');
    setFallbackPrice(latestVersion ? String(latestVersion.basePrice ?? 0) : '');
    setPriceBookPrices(parsePriceBookPrices(latestVersion?.priceBookPrices));
    setComponents(
      (latestVersion?.components ?? []).map((component: any, index: number) => ({
        key: `component-${component.id ?? index}`,
        productId: component.productId,
        productVariantId: component.productVariantId ?? undefined,
        quantity: Number(component.quantity ?? 1),
        sortOrder: index,
        product: component.product,
        productVariant: component.productVariant,
      })),
    );
  }, [
    isOpen,
    combo?.id,
    combo?.code,
    combo?.name,
    combo?.description,
    combo?.image,
    combo?.isActive,
    latestVersion,
    mode,
  ]);

  useEffect(() => {
    if (priceBooks.length === 0) return;
    setPriceBookPrices((current) => {
      const next = { ...current };
      let changed = false;
      for (const priceBook of priceBooks) {
        if (next[priceBook.id] === undefined) {
          next[priceBook.id] = 0;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [priceBooks]);

  const addComponent = (choice: ProductChoice) => {
    setComponents((current) => {
      const existing = current.find(
        (component) =>
          component.productId === choice.productId &&
          component.productVariantId === choice.productVariantId,
      );
      if (existing)
        return current.map((component) =>
          component.key === existing.key
            ? { ...component, quantity: component.quantity + 1 }
            : component,
        );
      return [
        ...current,
        {
          key: `component-${Date.now()}-${choice.key}`,
          productId: choice.productId,
          productVariantId: choice.productVariantId,
          quantity: 1,
        },
      ];
    });
  };

  const updateComponent = (key: string, patch: Partial<DraftComponent>) =>
    setComponents((current) =>
      current.map((component) => (component.key === key ? { ...component, ...patch } : component)),
    );
  const fixedTotal = useMemo(
    () =>
      components.reduce((total, component) => {
        const product =
          productChoices.find(
            (choice) =>
              choice.productId === component.productId &&
              choice.productVariantId === component.productVariantId,
          )?.product ?? component.product;
        return (
          total +
          productPrice(product, component.productVariantId, retailPriceBook?.id) *
            Number(component.quantity || 0)
        );
      }, 0),
    [components, productChoices, retailPriceBook?.id],
  );
  const comboPrice = retailPriceBook
    ? Number(priceBookPrices[retailPriceBook.id] ?? 0)
    : Number(fallbackPrice || 0);
  const priceDifference = comboPrice - fixedTotal;
  const hasValidPrices =
    priceBooks.length > 0
      ? priceBooks.every(
          (priceBook: any) =>
            Number.isFinite(Number(priceBookPrices[priceBook.id])) &&
            Number(priceBookPrices[priceBook.id]) >= 0,
        )
      : Number.isFinite(Number(fallbackPrice)) && Number(fallbackPrice) >= 0;
  const totalComponentQuantity = components.reduce(
    (total, component) => total + Number(component.quantity || 0),
    0,
  );
  const meetsMinimumComponentQuantity = mode !== 'create' || totalComponentQuantity >= 2;
  const canSave = Boolean(
    code.trim() &&
      name.trim() &&
      components.length > 0 &&
      hasValidPrices &&
      meetsMinimumComponentQuantity &&
      components.every((component) => component.productId && component.quantity > 0),
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const basePrice = retailPriceBook
        ? Number(priceBookPrices[retailPriceBook.id] ?? 0)
        : Number(fallbackPrice);
      const versionPayload: ComboVersionPayload = {
        basePrice,
        priceBookPrices: priceBooks.length > 0 ? JSON.stringify(priceBookPrices) : undefined,
        components: components.map(
          ({ key: _key, product: _product, productVariant: _variant, ...component }) => ({
            ...component,
            productVariantId: component.productVariantId || undefined,
          }),
        ),
      };
      const comboPayload = {
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || undefined,
        image: image || undefined,
        isActive,
      };
      if (mode === 'create') {
        const created = await comboApi.create(comboPayload);
        await comboApi.createVersion(created.id, versionPayload);
        return created;
      }

      await comboApi.update(combo.id, comboPayload);
      await comboApi.createVersion(combo.id, versionPayload);
      return combo;
    },
    onSuccess: () => {
      toast.success(mode === 'create' ? 'Đã tạo Combo' : 'Đã cập nhật Combo');
      queryClient.invalidateQueries({ queryKey: ['combos'] });
      queryClient.invalidateQueries({ queryKey: ['combo-detail', combo?.id] });
      queryClient.invalidateQueries({ queryKey: ['combo-availability', combo?.id] });
      onSaved?.();
      onClose();
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể lưu Combo'),
  });

  const uploadImage = async (file: File) => {
    setImageUploading(true);
    try {
      setImage(
        await uploadApi.uploadImage(file, {
          scope: 'combos',
          ownerType: 'COMBO',
          ownerId: combo?.id ?? 'new-combo',
          fieldName: 'image',
          displayName: name || 'combo',
        }),
      );
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải ảnh');
    } finally {
      setImageUploading(false);
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={mode === 'create' ? 'Tạo Combo' : 'Sửa Combo'}
      description="Cấu hình giá, ảnh và thành phần của gói."
      contentClassName="max-w-6xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            disabled={saveMutation.isPending || imageUploading || !canSave}
            onClick={() => saveMutation.mutate()}
            className={uiButtonPrimaryClass}
          >
            {saveMutation.isPending ? (
              <Loader2 className="animate-spin" size={15} />
            ) : (
              <PackagePlus size={15} />
            )}{' '}
            {mode === 'create' ? 'Lưu Combo' : 'Lưu thay đổi'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Mã Combo
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={`${uiInputClass} mt-1`}
              placeholder="COMBO-001"
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Tên Combo
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${uiInputClass} mt-1`}
              placeholder="Gói chăm sóc cơ bản"
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            Mô tả
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={`${uiTextareaClass} mt-1 min-h-20`}
              placeholder="Mô tả ngắn về gói Combo"
            />
          </label>
          <div className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            <span>Ảnh Combo</span>
            <div className="border-border bg-background-tertiary/50 mt-1 flex items-center gap-3 rounded-xl border border-dashed p-3">
              {image ? (
                <Image
                  src={image}
                  alt="Ảnh Combo"
                  width={72}
                  height={72}
                  unoptimized
                  className="h-[72px] w-[72px] rounded-lg object-cover"
                />
              ) : (
                <div className="bg-background-secondary text-foreground-muted flex h-[72px] w-[72px] items-center justify-center rounded-lg">
                  <ImagePlus size={24} />
                </div>
              )}
              <label className="border-border bg-background-secondary text-foreground-base hover:border-primary-500/60 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold">
                <ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={imageUploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadImage(file);
                  }}
                />
              </label>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-sm md:col-span-2">
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${isActive ? 'bg-primary-500' : 'bg-border'}`}
            >
              <input
                type="checkbox"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
                className="sr-only"
                role="switch"
                aria-checked={isActive}
              />
              <span
                aria-hidden
                className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${isActive ? 'translate-x-5' : ''}`}
              />
            </span>
            <span>
              <span className="text-foreground-base block font-medium">
                {isActive ? 'Có thể bán' : 'Ngừng bán'}
              </span>
              <span className="text-foreground-muted block text-xs">
                Cho phép Combo xuất hiện trong các luồng bán hàng.
              </span>
            </span>
          </label>
        </div>

        <div className="border-border border-t pt-4">
          <div className="mb-3">
            <h3 className="text-foreground-base text-[13.5px] font-semibold">Bảng giá Combo</h3>
            <p className="text-foreground-muted text-xs">
              Mỗi bảng giá có một giá riêng; giá bán cơ bản dùng bảng giá bán lẻ.
            </p>
          </div>
          {priceBooks.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-3">
              {priceBooks.map((priceBook: any) => (
                <label
                  key={priceBook.id}
                  className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold"
                >
                  {priceBook.name}
                  <input
                    type="number"
                    min="0"
                    value={priceBookPrices[priceBook.id] ?? 0}
                    onChange={(event) =>
                      setPriceBookPrices((current) => ({
                        ...current,
                        [priceBook.id]: Math.max(0, Number(event.target.value) || 0),
                      }))
                    }
                    className={`${uiInputClass} mt-1 tabular-nums`}
                  />
                </label>
              ))}
            </div>
          ) : (
            <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
              Giá bán cơ bản
              <input
                type="number"
                min="0"
                value={fallbackPrice}
                onChange={(event) => setFallbackPrice(event.target.value)}
                className={`${uiInputClass} mt-1 tabular-nums`}
              />
            </label>
          )}
        </div>

        <div className="border-border border-t pt-4">
          <div className="mb-3">
            <h3 className="text-foreground-base text-[13.5px] font-semibold">Chọn sản phẩm</h3>
          </div>
          <ProductSearchBox choices={productChoices} onSelect={addComponent} />
          {productsQuery.isLoading && (
            <p className="text-foreground-muted mt-2 text-xs">
              Đang tải danh sách phiên bản sản phẩm...
            </p>
          )}
          <div className="border-border bg-background-secondary mt-3 overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
              <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
                <tr className="h-9">
                  <th className="w-12 px-3 py-1.5 text-right">#</th>
                  <th className="min-w-[300px] px-3 py-1.5">Sản phẩm</th>
                  <th className="w-24 px-3 py-1.5">ĐVT</th>
                  <th className="w-36 px-3 py-1.5">Số lượng</th>
                  <th className="w-28 px-3 py-1.5 text-right">Đơn giá</th>
                  <th className="w-24 px-3 py-1.5 text-right">Chiết khấu</th>
                  <th className="w-32 px-3 py-1.5 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-border bg-background-secondary divide-y">
                {components.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-foreground-muted px-4 py-8 text-center text-xs">
                      Tìm và chọn phiên bản sản phẩm để thêm vào Combo.
                    </td>
                  </tr>
                ) : (
                  components.map((component, index) => {
                    const choice = productChoices.find(
                      (item) =>
                        item.productId === component.productId &&
                        item.productVariantId === component.productVariantId,
                    );
                    const product = choice?.product ?? component.product;
                    const variant = choice?.variant ?? component.productVariant;
                    const unitPrice = productPrice(
                      product,
                      component.productVariantId,
                      retailPriceBook?.id,
                    );
                    const lineTotal = unitPrice * Number(component.quantity || 0);
                    return (
                      <tr key={component.key} className="hover:bg-background-tertiary/40 h-10">
                        <td className="text-foreground-muted px-3 py-1.5 text-right tabular-nums">
                          {index + 1}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <ImageCell image={variant?.image ?? product?.image} size="sm" />
                            <div className="min-w-0">
                              <div className="text-foreground-base truncate font-semibold">
                                {choice
                                  ? choiceLabel(choice)
                                  : [product?.name, variant?.name].filter(Boolean).join(' · ') ||
                                    productLabel(product)}
                              </div>
                              <div className="text-foreground-muted truncate font-mono text-xs">
                                {variant?.sku || product?.sku || 'Không có SKU'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setComponents((current) =>
                                  current.filter((item) => item.key !== component.key),
                                )
                              }
                              className="text-foreground-muted ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-red-500/10 hover:text-red-600"
                              title="Xóa sản phẩm"
                              aria-label="Xóa sản phẩm"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </td>
                        <td className="text-foreground-muted px-3 py-1.5">
                          {variant?.unitLabel || product?.unit || 'cái'}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="border-border bg-background-tertiary inline-flex h-8 items-center rounded-lg border">
                            <button
                              type="button"
                              onClick={() =>
                                updateComponent(component.key, {
                                  quantity: Math.max(1, component.quantity - 1),
                                })
                              }
                              className="text-foreground-muted hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center"
                              title="Giảm số lượng"
                              aria-label="Giảm số lượng"
                            >
                              <Minus size={13} />
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={component.quantity}
                              onChange={(event) =>
                                updateComponent(component.key, {
                                  quantity: Math.max(1, Number(event.target.value) || 1),
                                })
                              }
                              className="border-border h-7 w-12 border-x bg-transparent text-center text-[13px] font-semibold tabular-nums outline-none"
                              aria-label="Số lượng"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateComponent(component.key, {
                                  quantity: component.quantity + 1,
                                })
                              }
                              className="text-foreground-muted hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center"
                              title="Tăng số lượng"
                              aria-label="Tăng số lượng"
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                          {formatMoney(unitPrice)}
                        </td>
                        <td className="text-foreground-muted px-3 py-1.5 text-right">-</td>
                        <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                          {formatMoney(lineTotal)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="border-border grid gap-3 border-t pt-4 md:grid-cols-3">
          <div className="border-border bg-background-tertiary/60 rounded-xl border p-3">
            <div className="text-foreground-muted text-xs">Tổng giá thành phần</div>
            <div className="text-foreground-base mt-1 text-base font-semibold tabular-nums">
              {formatMoney(fixedTotal)}
            </div>
          </div>
          <div className="border-border bg-background-tertiary/60 rounded-xl border p-3">
            <div className="text-foreground-muted text-xs">Giá Combo</div>
            <div className="text-foreground-base mt-1 text-base font-semibold tabular-nums">
              {formatMoney(comboPrice)}
            </div>
          </div>
          <div className="border-border bg-background-tertiary/60 rounded-xl border p-3">
            <div className="text-foreground-muted text-xs">Chênh lệch so với thành phần</div>
            <div
              className={`mt-1 text-base font-semibold tabular-nums ${priceDifference < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}
            >
              {priceDifference >= 0 ? '+' : ''}
              {formatMoney(priceDifference)}
            </div>
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
