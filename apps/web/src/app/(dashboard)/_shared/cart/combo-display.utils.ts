export type ComboDisplayComponent = {
  key: string;
  name: string;
  quantity: number;
  totalQuantity: number;
  unit?: string;
  sku?: string;
};

export function resolveComboComponents(item: any): ComboDisplayComponent[] {
  const source = Array.isArray(item?.components)
    ? item.components
    : Array.isArray(item?.comboComponents)
      ? item.comboComponents
      : [];

  return source
    .map((component: any, index: number) => {
      const product = component.product ?? {};
      const variant = component.productVariant ?? {};
      const productName = String(
        component.productNameSnapshot ?? product.name ?? component.name ?? '',
      ).trim();
      const variantName = String(component.variantNameSnapshot ?? variant.name ?? '').trim();
      const name = [productName, variantName && variantName !== productName ? variantName : '']
        .filter(Boolean)
        .join(' - ');
      const quantity = Number(component.quantityPerCombo ?? component.quantity ?? 0);
      const totalQuantity = Number(component.quantity ?? quantity);

      return {
        key: String(component.id ?? `${name}-${index}`),
        name: String(name).trim(),
        quantity: Number.isFinite(quantity) ? quantity : 0,
        totalQuantity: Number.isFinite(totalQuantity) ? totalQuantity : 0,
        unit: component.unitSnapshot ?? variant.unit ?? variant.unitLabel ?? undefined,
        sku: component.skuSnapshot ?? variant.sku ?? undefined,
      };
    })
    .filter((component: ComboDisplayComponent) => component.name && component.quantity > 0);
}
