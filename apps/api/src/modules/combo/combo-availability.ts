import { isConversionVariant } from '@petshop/shared';

export type ComboStockComponent = {
  key: string;
  name: string;
  quantityPerCombo: number;
  stock: number;
  reservedStock?: number;
};

export type ComboAvailabilityComponent = ComboStockComponent & {
  availableStock: number;
  onHandCapacity: number;
  capacity: number;
};

export type ComboAvailabilityResult = {
  onHandCombos: number;
  availableCombos: number;
  limitingComponent: ComboAvailabilityComponent | null;
  components: ComboAvailabilityComponent[];
};

export type ComboBranchAvailabilityInput = {
  branchId: string;
  branchName?: string | null;
  branchCode?: string | null;
  components: readonly ComboStockComponent[];
};

export type ComboBranchAvailability = Omit<ComboBranchAvailabilityInput, 'components'> &
  ComboAvailabilityResult & {
    reservedCombos: number;
  };

export type ComboAvailabilityByBranchResult = ComboAvailabilityResult & {
  branches: ComboBranchAvailability[];
};

export type ComboStockComponentReference = {
  id: string;
  productId: string;
  productVariantId?: string | null;
};

export type ComboProductReference = {
  id: string;
  variants: readonly { id: string; conversions?: string | null }[];
};

export type ComboStockLookupPlan = {
  keys: Array<{ productId: string; productVariantId: string | null }>;
  mergeBaseStockComponentIds: ReadonlySet<string>;
};

export function getComboStockKey(
  branchId: string,
  productId: string,
  productVariantId?: string | null,
) {
  return `${branchId}:${productId}:${productVariantId ?? ''}`;
}

export function buildComboStockLookupPlan(
  components: readonly ComboStockComponentReference[],
  products: readonly ComboProductReference[],
): ComboStockLookupPlan {
  const productsById = new Map(products.map((product) => [product.id, product]));
  const mergeBaseStockComponentIds = new Set<string>();
  const keysByValue = new Map<string, { productId: string; productVariantId: string | null }>();

  for (const component of components) {
    const selectedKey = {
      productId: component.productId,
      productVariantId: component.productVariantId ?? null,
    };
    keysByValue.set(`${selectedKey.productId}:${selectedKey.productVariantId ?? ''}`, selectedKey);

    if (!component.productVariantId) continue;
    const variants = productsById.get(component.productId)?.variants ?? [];
    const trueVariants = variants.filter((variant) => !isConversionVariant(variant));
    if (trueVariants.length !== 1 || trueVariants[0]?.id !== component.productVariantId) continue;

    mergeBaseStockComponentIds.add(component.id);
    const baseKey = { productId: component.productId, productVariantId: null };
    keysByValue.set(`${baseKey.productId}:`, baseKey);
  }

  return {
    keys: [...keysByValue.values()],
    mergeBaseStockComponentIds,
  };
}

export function resolveComboComponentStock(
  stockByKey: ReadonlyMap<string, { stock: number; reservedStock: number }>,
  branchId: string,
  component: ComboStockComponentReference,
  mergeBaseStock: boolean,
) {
  const selectedStock = stockByKey.get(
    getComboStockKey(branchId, component.productId, component.productVariantId),
  ) ?? { stock: 0, reservedStock: 0 };
  const baseStock = mergeBaseStock
    ? (stockByKey.get(getComboStockKey(branchId, component.productId)) ?? {
        stock: 0,
        reservedStock: 0,
      })
    : { stock: 0, reservedStock: 0 };
  return {
    stock: selectedStock.stock + baseStock.stock,
    reservedStock: selectedStock.reservedStock + baseStock.reservedStock,
  };
}

/** Calculates how many fixed-recipe combos can be sold from available stock. */
export function calculateFixedComboAvailability(
  components: readonly ComboStockComponent[],
): ComboAvailabilityResult {
  if (components.length === 0) {
    return {
      onHandCombos: 0,
      availableCombos: 0,
      limitingComponent: null,
      components: [],
    };
  }

  const calculatedComponents = components.map((component) => {
    if (!Number.isInteger(component.quantityPerCombo) || component.quantityPerCombo <= 0) {
      throw new RangeError(`quantityPerCombo must be a positive integer for ${component.key}`);
    }

    const onHandStock = Math.max(component.stock, 0);
    const availableStock = Math.max(onHandStock - (component.reservedStock ?? 0), 0);
    return {
      ...component,
      availableStock,
      onHandCapacity: Math.floor(onHandStock / component.quantityPerCombo),
      capacity: Math.floor(availableStock / component.quantityPerCombo),
    };
  });

  const limitingComponent = calculatedComponents.reduce(
    (limit, component) =>
      limit === null || component.capacity < limit.capacity ? component : limit,
    null as ComboAvailabilityComponent | null,
  );

  return {
    onHandCombos: Math.min(...calculatedComponents.map((component) => component.onHandCapacity)),
    availableCombos: limitingComponent?.capacity ?? 0,
    limitingComponent,
    components: calculatedComponents,
  };
}

/** Calculates combo capacity per branch before summing the workspace total. */
export function calculateFixedComboAvailabilityByBranch(
  branches: readonly ComboBranchAvailabilityInput[],
): ComboAvailabilityByBranchResult {
  const branchResults = branches.map((branch) => {
    const availability = calculateFixedComboAvailability(branch.components);
    return {
      branchId: branch.branchId,
      branchName: branch.branchName ?? null,
      branchCode: branch.branchCode ?? null,
      ...availability,
      reservedCombos: Math.max(availability.onHandCombos - availability.availableCombos, 0),
    };
  });

  const aggregateComponents = new Map<string, ComboAvailabilityComponent>();
  for (const branch of branchResults) {
    for (const component of branch.components) {
      const current = aggregateComponents.get(component.key);
      if (!current) {
        aggregateComponents.set(component.key, { ...component });
        continue;
      }
      current.stock += component.stock;
      current.reservedStock = (current.reservedStock ?? 0) + (component.reservedStock ?? 0);
      current.availableStock += component.availableStock;
      current.onHandCapacity += component.onHandCapacity;
      current.capacity += component.capacity;
    }
  }

  return {
    onHandCombos: branchResults.reduce((total, branch) => total + branch.onHandCombos, 0),
    availableCombos: branchResults.reduce((total, branch) => total + branch.availableCombos, 0),
    limitingComponent:
      branchResults.length === 1 ? (branchResults[0]?.limitingComponent ?? null) : null,
    components: [...aggregateComponents.values()],
    branches: branchResults,
  };
}
