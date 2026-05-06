import { resolveProductVariantLabels } from '@petshop/shared'
import type { CartItem } from '@petshop/shared'

export type CartUnitOption = {
    id: string
    label: string
    variantId: string
}

const normalizeUnitLabel = (value?: string | null) =>
    `${value ?? ''}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()

const getVariantUnitLabel = (productName: string, variant: any) => {
    const { unitLabel } = resolveProductVariantLabels(productName, variant)
    return `${unitLabel ?? variant?.unitLabel ?? variant?.unit ?? variant?.name ?? ''}`.trim()
}

const parseConversionRate = (raw?: unknown) => {
    if (!raw) return null
    if (typeof raw === 'object') {
        const rate = Number((raw as any)?.rate ?? (raw as any)?.conversionRate ?? (raw as any)?.mainQty)
        return Number.isFinite(rate) && rate > 0 ? rate : null
    }

    try {
        const parsed = JSON.parse(String(raw))
        const rate = Number(parsed?.rate ?? parsed?.conversionRate ?? parsed?.mainQty)
        return Number.isFinite(rate) && rate > 0 ? rate : null
    } catch {
        return null
    }
}

const findBaseVariantUnit = (item: CartItem & Record<string, any>, currentUnitLabel: string) => {
    const variants = Array.isArray(item.variants) ? item.variants : []
    const baseVariant = variants.find((variant: any) => parseConversionRate(variant?.conversions) === null)
    const unit = `${baseVariant?.unit ?? ''}`.trim()

    return unit && normalizeUnitLabel(unit) !== currentUnitLabel ? unit : ''
}

export function resolveCartBaseUnitLabel({
    item,
    currentTrueVariant,
    fallbackLabel,
    isCurrentConversion,
}: {
    item: CartItem & Record<string, any>
    currentTrueVariant?: any
    fallbackLabel?: string | null
    isCurrentConversion: boolean
}) {
    const currentUnitLabel = normalizeUnitLabel(item.unitLabel ?? item.unit)
    const explicitBaseUnit = `${item.baseUnit ?? item.baseProductUnit ?? item.productUnit ?? item.productUnitLabel ?? ''}`.trim()
    const baseVariantUnit = findBaseVariantUnit(item, currentUnitLabel)
    const currentTrueVariantUnit = `${currentTrueVariant?.unit ?? ''}`.trim()
    const storedBaseUnit = `${item.baseUnit ?? ''}`.trim()

    if (explicitBaseUnit && (!isCurrentConversion || normalizeUnitLabel(explicitBaseUnit) !== currentUnitLabel)) {
        return explicitBaseUnit
    }
    if (baseVariantUnit) return baseVariantUnit
    if (currentTrueVariantUnit && (!isCurrentConversion || normalizeUnitLabel(currentTrueVariantUnit) !== currentUnitLabel)) {
        return currentTrueVariantUnit
    }
    if (storedBaseUnit && (!isCurrentConversion || normalizeUnitLabel(storedBaseUnit) !== currentUnitLabel)) {
        return storedBaseUnit
    }

    const fallback = `${fallbackLabel ?? ''}`.trim()
    if (fallback && (!isCurrentConversion || normalizeUnitLabel(fallback) !== currentUnitLabel)) return fallback

    return 'cái'
}

export function buildCartConversionUnitOptions({
    productName,
    variants,
    selectedVariantId,
}: {
    productName: string
    variants: any[]
    selectedVariantId?: string
}): CartUnitOption[] {
    const options = new Map<string, CartUnitOption>()

    variants.forEach((variant) => {
        const label = getVariantUnitLabel(productName, variant)
        const key = normalizeUnitLabel(label)
        if (!key || !variant?.id) return

        const option = { id: variant.id, label, variantId: variant.id }
        const existing = options.get(key)
        if (!existing || variant.id === selectedVariantId) {
            options.set(key, option)
        }
    })

    return Array.from(options.values())
}
