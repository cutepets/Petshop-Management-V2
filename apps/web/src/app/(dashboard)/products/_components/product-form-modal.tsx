'use client'
import Image from 'next/image'

import { useState, useEffect, useMemo, useRef } from 'react'
import {
  X,
  Save,
  ImagePlus,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Tag,
  Loader2,
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { buildProductVariantName, resolveProductVariantLabels } from '@petshop/shared'
import { inventoryApi } from '@/lib/api/inventory.api'
import { uploadApi } from '@/lib/api'
import { PRICE_BOOK_QUERY_KEY, extractPriceBooks } from '@/lib/price-books'
import { toast } from 'sonner'
import { VariantTable } from './variant-table'
import { COMMON_MEASUREMENT_UNITS } from '@/lib/measurement-units'
import { parseConversionRate } from '@/lib/inventory-conversion-stock'

interface ProductFormModalProps {
  isOpen: boolean
  onClose: () => void
  initialData?: any
  onSuccess: () => void
}

type PriceBookValueMap = Record<string, number>

interface VariantOverride {
  sku?: string
  barcode?: string
  unit?: string
  weight?: number
  minStock?: number
  lastCountShift?: string
  priceBookPrices?: PriceBookValueMap
  costPrice?: number
}

interface VariantDefinition {
  key: string
  isConversion: boolean
  parentKey: string | null
  name: string
  displayName: string
  variantLabel: string | null
  unitLabel: string | null
  imageKey: string
  sku: string
  barcode: string
  unit: string
  attrs: string[]
  conversionRate?: number
  conversionUnit?: string
  weight: number
  minStock: number
  lastCountShift: string
  image: string | null
  priceBookPrices: Record<string, number>
}

interface ParsedConversion {
  rate?: number
  unit?: string
  sourceSku?: string
}

interface ConversionDraft {
  applyTo: string
  mainQty: number
  mainUnit: string
  convQty: number
  convUnit: string
}

const removeAccents = (str: string) => {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
}

const sanitizeSku = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (char) => (char === 'đ' ? 'd' : 'D'))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

const generateSKU = (name: string) => {
  if (!name) return ''
  return name
    .split(/\s+/)
    .map((word) => {
      return sanitizeSku(word.charAt(0))
    })
    .join('')
}

const cartesian = (arrays: string[][]) => {
  if (arrays.length === 0) return [[]] as string[][]
  return arrays.reduce((a, b) => a.flatMap((d) => b.map((e) => [d, e].flat() as string[])), [
    [],
  ] as string[][])
}

const parseJson = <T,>(value: string | null | undefined, fallback: T): T => {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

const createVariantKey = ({
  attrs,
  isConversion,
  conversionUnit,
}: {
  attrs: string[]
  isConversion: boolean
  conversionUnit?: string
}) => {
  const attrsKey = attrs.length > 0 ? attrs.map((attr) => sanitizeSku(attr)).join('_') : 'BASE'
  return `${isConversion ? 'CONV' : 'BASE'}__${attrsKey}__${sanitizeSku(conversionUnit || 'ROOT') || 'ROOT'}`
}

const createVariantIdentityKey = (variantLabel?: string | null, unitLabel?: string | null) =>
  `${sanitizeSku(variantLabel || 'BASE') || 'BASE'}__${sanitizeSku(unitLabel || 'ROOT') || 'ROOT'}`

const buildDisplayVariantName = (
  productName: string,
  variantLabel?: string | null,
  unitLabel?: string | null,
) => buildProductVariantName(productName || 'SP', variantLabel, unitLabel) || productName || 'SP'

const roundMoney = (value: number) => Math.round(Number.isFinite(value) ? value : 0)

const scalePriceBookPrices = (prices: PriceBookValueMap, multiplier: number) =>
  Object.fromEntries(
    Object.entries(prices).map(([priceBookId, value]) => [
      priceBookId,
      roundMoney(Number(value || 0) * multiplier),
    ]),
  ) as PriceBookValueMap

const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(reader.result?.toString() || ''))
    reader.addEventListener('error', () => reject(new Error('Không thể đọc file ảnh')))
    reject(new Error('Unused local data URL helper'))
  })

export function ProductFormModal({
  isOpen,
  onClose,
  initialData,
  onSuccess,
}: ProductFormModalProps) {
  const isEditing = !!initialData
  const queryClient = useQueryClient()

  const { data: categories } = useQuery({
    queryKey: ['categories'],
    queryFn: () => inventoryApi.getCategories(),
  })
  const { data: brands } = useQuery({
    queryKey: ['brands'],
    queryFn: () => inventoryApi.getBrands(),
  })
  const { data: unitsRes } = useQuery({
    queryKey: ['units'],
    queryFn: () => inventoryApi.getUnits(),
  })
  const { data: priceBooksRes } = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
  })

  const units = useMemo(() => {
    const configuredUnits = unitsRes?.data || []
    const configuredNames = new Set(configuredUnits.map((unit: any) => unit.name.trim().toLowerCase()))
    return [
      ...configuredUnits,
      ...COMMON_MEASUREMENT_UNITS
        .filter((name) => !configuredNames.has(name.toLowerCase()))
        .map((name) => ({ id: `common-${name}`, name })),
    ]
  }, [unitsRes?.data])
  const priceBooks = extractPriceBooks(priceBooksRes)
  const retailPriceBook = priceBooks.find(
    (pb: any) => pb.name.toLowerCase().includes('lẻ') || pb.name.toLowerCase() === 'retail price',
  )

  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    barcode: '',
    category: '',
    brand: '',
    unit: '',
    importName: '',
    targetSpecies: '',
    price: 0,
    costPrice: 0,
    vat: 0,
    weight: 0,
    minStock: 5,
    tags: '',
    isActive: true,
    priceBookPrices: {} as Record<string, number>,
    lastCountShift: '',
  })
  const [productImage, setProductImage] = useState<string | null>(null)
  const [variantImages, setVariantImages] = useState<Record<string, string | null>>({})
  const [variantOverrides, setVariantOverrides] = useState<Record<string, VariantOverride>>({})

  // === Attributes ===
  const [hasAttributes, setHasAttributes] = useState(false)
  const [attributes, setAttributes] = useState<{ name: string; values: string[] }[]>([
    { name: 'Loại', values: [] },
  ])

  // === Conversions ===
  const [hasConversions, setHasConversions] = useState(false)
  const [conversions, setConversions] = useState<ConversionDraft[]>([
    { applyTo: 'all', mainQty: 12, mainUnit: '', convQty: 1, convUnit: '' },
  ])

  // Initial load
  useEffect(() => {
    if (initialData && isOpen) {
      let initialPriceBookPrices = parseJson<PriceBookValueMap>(initialData.priceBookPrices, {})
      if (
        Array.isArray(initialData.variants) &&
        initialData.variants.length > 0 &&
        Object.keys(initialPriceBookPrices).length === 0
      ) {
        const baseVariant =
          initialData.variants.find((v: any) => {
            const conversion = parseJson<{ unit?: string }>(v.conversions, {})
            return !conversion?.unit
          }) || initialData.variants[0]
        initialPriceBookPrices = parseJson<PriceBookValueMap>(baseVariant.priceBookPrices, {})
      }
      const parsedAttributes = parseJson<{ name: string; values: string[] }[]>(
        initialData.attributes,
        [],
      )
      const parsedConversions: ParsedConversion[] = Array.isArray(initialData.variants)
        ? initialData.variants
          .map((variant: any) => parseJson<ParsedConversion | null>(variant.conversions, null))
          .filter((conversion: ParsedConversion | null): conversion is ParsedConversion =>
            Boolean(conversion?.unit),
          )
        : []
      const uniqueConversions: ConversionDraft[] = Array.from(
        new Map(
          parsedConversions.map((conversion: ParsedConversion) => {
            const mainQty = Number(conversion.rate) || 1
            const convUnit = `${conversion.unit || ''}`.trim()
            return [
              `${mainQty}__${convUnit}`,
              {
                applyTo: 'all',
                mainQty,
                mainUnit:
                  initialData.variants?.find((variant: any) => !parseConversionRate(variant.conversions))?.unit || '',
                convQty: 1,
                convUnit,
              },
            ] as const
          }),
        ).values(),
      )

      const initialVariants = Array.isArray(initialData.variants) ? initialData.variants : []
      const initialBaseVariant = initialVariants.find(
        (variant: any) => !parseConversionRate(variant.conversions),
      )
      const isSimpleProduct = initialVariants.length === 1 && Boolean(initialBaseVariant)

      setFormData({
        name: initialData.name || '',
        sku: isSimpleProduct ? initialBaseVariant?.sku || '' : generateSKU(initialData.name || ''),
        barcode: isSimpleProduct ? initialBaseVariant?.barcode || '' : '',
        category: initialData.category || '',
        targetSpecies: initialData.targetSpecies || '',
        brand: initialData.brand || '',
        unit: initialBaseVariant?.unit || '',
        importName: initialData.importName || '',
        price: initialData.price || 0,
        costPrice: initialData.costPrice || 0,
        vat: initialData.vat || 0,
        weight: initialBaseVariant?.weight ?? 0,
        minStock: initialBaseVariant?.minStock ?? 5,
        tags: initialData.tags || '',
        isActive: initialData.isActive ?? true,
        priceBookPrices: initialPriceBookPrices,
        lastCountShift: initialBaseVariant?.lastCountShift || '',
      })
      setProductImage(initialData.image || null)
      setVariantImages({})
      setVariantOverrides({})
      setHasAttributes(parsedAttributes.length > 0)
      setAttributes(parsedAttributes.length > 0 ? parsedAttributes : [{ name: 'Loại', values: [] }])
      setHasConversions(uniqueConversions.length > 0)
      setConversions(
        uniqueConversions.length > 0
          ? uniqueConversions
          : [
            {
              applyTo: 'all',
              mainQty: 12,
              mainUnit:
                initialData.variants?.find((variant: any) => !parseConversionRate(variant.conversions))?.unit || '',
              convQty: 1,
              convUnit: '',
            },
          ],
      )
    } else if (isOpen) {
      setFormData({
        name: '',
        sku: '',
        barcode: '',
        category: '',
        brand: '',
        unit: '',
        importName: '',
        targetSpecies: '',
        price: 0,
        costPrice: 0,
        vat: 0,
        weight: 0,
        minStock: 5,
        tags: '',
        isActive: true,
        priceBookPrices: {},
        lastCountShift: '',
      })
      setProductImage(null)
      setVariantImages({})
      setVariantOverrides({})
      setHasAttributes(false)
      setAttributes([{ name: 'Loại', values: [] }])
      setHasConversions(false)
      setConversions([{ applyTo: 'all', mainQty: 12, mainUnit: '', convQty: 1, convUnit: '' }])
    }
  }, [initialData, isOpen])

  // Automatically update unit of conversions when main unit changes
  useEffect(() => {
    setConversions((c) => c.map((item) => ({ ...item, mainUnit: formData.unit })))
  }, [formData.unit])

  // Auto Generate Variants
  const variantDefinitions = useMemo<VariantDefinition[]>(() => {
    let baseCombo = [{ name: formData.name || 'Sản phẩm mới', attrs: [] as string[] }]

    // 1. Multiply by Attributes
    if (hasAttributes) {
      const validAttrs = attributes.filter((a) => a.values.length > 0)
      if (validAttrs.length > 0) {
        const valueArrays = validAttrs.map((a) => a.values)
        const matrix = cartesian(valueArrays)
        baseCombo = matrix.map((combo) => ({
          name: `${formData.name || 'SP'} - ${combo.join(' - ')}`,
          attrs: combo,
        }))
      }
    }

    // 2. Base Variants Array
    const result: VariantDefinition[] = []

    baseCombo.forEach((bc, idx) => {
      const baseKey = createVariantKey({ attrs: bc.attrs, isConversion: false })
      const variantLabel = bc.attrs.length > 0 ? bc.attrs.join(' - ') : null
      const attrSuffix = bc.attrs.map((attr) => generateSKU(attr)).join('')
      const generatedBaseSku = generateSKU(formData.name) || `SKU${idx + 1}`
      const baseSku = formData.sku
        ? `${sanitizeSku(formData.sku)}${attrSuffix}`
        : `${generatedBaseSku}${attrSuffix}`
      const baseDisplayName = buildDisplayVariantName(formData.name || 'SP', variantLabel, null)

      // Add Base
      result.push({
        key: baseKey,
        isConversion: false,
        parentKey: null,
        name: baseDisplayName,
        displayName: baseDisplayName,
        variantLabel,
        unitLabel: null,
        imageKey: baseKey,
        sku: baseSku,
        barcode: '',
        unit: formData.unit,
        attrs: bc.attrs,
        weight: formData.weight,
        minStock: formData.minStock,
        lastCountShift: formData.lastCountShift,
        image: null,
        priceBookPrices: {},
      })

      // Add Conversions
      if (hasConversions) {
        conversions
          .filter((c) => `${c.convUnit || ''}`.trim())
          .filter((c) => c.applyTo === 'all' || (hasAttributes && bc.attrs.includes(c.applyTo)))
          .forEach((conv) => {
            const unitLabel = `${conv.convUnit || ''}`.trim() || null
            const conversionName = buildDisplayVariantName(
              formData.name || 'SP',
              variantLabel,
              unitLabel,
            )
            const conversionKey = createVariantKey({
              attrs: bc.attrs,
              isConversion: true,
              conversionUnit: conv.convUnit,
            })
            const convUnitSuffix = generateSKU(conv.convUnit)
            const conversionSku = `${baseSku}${convUnitSuffix || 'QD'}`
            result.push({
              key: conversionKey,
              isConversion: true,
              parentKey: baseKey,
              name: conversionName,
              displayName: conversionName,
              variantLabel,
              unitLabel,
              imageKey: conversionKey,
              sku: conversionSku,
              barcode: '',
              unit: conv.convUnit,
              attrs: bc.attrs,
              conversionRate: conv.mainQty,
              conversionUnit: conv.convUnit,
              weight: formData.weight * conv.mainQty,
              minStock: formData.minStock,
              lastCountShift: formData.lastCountShift,
              image: null,
              priceBookPrices: {},
            })
          })
      }
    })

    return result
  }, [formData, hasAttributes, attributes, hasConversions, conversions])

  const basePrice = retailPriceBook
    ? Number(formData.priceBookPrices[retailPriceBook.id] || 0)
    : Number(formData.price)

  const initialVariantMap = useMemo(() => {
    if (!isEditing || !Array.isArray(initialData?.variants)) return {} as Record<string, any>

    const remainingVariants = [...initialData.variants]
    return variantDefinitions.reduce(
      (acc, variantDefinition) => {
        const exactSkuIndex = variantDefinition.sku
          ? remainingVariants.findIndex((variant: any) => variant.sku === variantDefinition.sku)
          : -1
        const nameMatchIndex =
          exactSkuIndex >= 0
            ? -1
            : remainingVariants.findIndex((variant: any) => variant.name === variantDefinition.name)
        const identityMatchIndex =
          exactSkuIndex >= 0 || nameMatchIndex >= 0
            ? -1
            : remainingVariants.findIndex((variant: any) => {
              const resolvedLabels = resolveProductVariantLabels(initialData?.name, variant)
              return (
                createVariantIdentityKey(
                  resolvedLabels.variantLabel,
                  resolvedLabels.unitLabel,
                ) ===
                createVariantIdentityKey(
                  variantDefinition.variantLabel,
                  variantDefinition.unitLabel,
                )
              )
            })
        const typeMatchIndex =
          exactSkuIndex >= 0 || nameMatchIndex >= 0 || identityMatchIndex >= 0
            ? -1
            : remainingVariants.findIndex((variant: any) => {
              const conversion = parseJson<{ unit?: string } | null>(variant.conversions, null)
              return Boolean(conversion?.unit) === variantDefinition.isConversion
            })
        const matchedIndex =
          [exactSkuIndex, nameMatchIndex, identityMatchIndex, typeMatchIndex].find(
            (index) => index >= 0,
          ) ?? -1

        if (matchedIndex < 0) return acc

        const [matchedVariant] = remainingVariants.splice(matchedIndex, 1)
        const resolvedLabels = resolveProductVariantLabels(initialData?.name, matchedVariant)
        acc[variantDefinition.key] = {
          sku: matchedVariant.sku || variantDefinition.sku,
          barcode: matchedVariant.barcode || '',
          priceBookPrices: parseJson<PriceBookValueMap>(matchedVariant.priceBookPrices, {}),
          image: matchedVariant.image || null,
          costPrice: Number(matchedVariant.costPrice) || 0,
          unit: matchedVariant.unit || variantDefinition.unit,
          weight: Number(matchedVariant.weight ?? variantDefinition.weight) || 0,
          minStock: Number(matchedVariant.minStock ?? variantDefinition.minStock) || 0,
          lastCountShift: matchedVariant.lastCountShift || variantDefinition.lastCountShift || '',
          variantLabel: resolvedLabels.variantLabel,
          unitLabel: resolvedLabels.unitLabel,
        }
        return acc
      },
      {} as Record<string, any>,
    )
  }, [initialData, isEditing, variantDefinitions])

  const generatedVariants = useMemo(() => {
    return variantDefinitions.map((variantDefinition) => {
      const initialVariant = initialVariantMap[variantDefinition.key]
      const override = variantOverrides[variantDefinition.key]
      const multiplier = variantDefinition.isConversion
        ? Number(variantDefinition.conversionRate || 1)
        : 1
      const parentInitialVariant = variantDefinition.parentKey
        ? initialVariantMap[variantDefinition.parentKey]
        : null
      const parentOverride = variantDefinition.parentKey
        ? variantOverrides[variantDefinition.parentKey]
        : null
      const parentPriceBookPrices = {
        ...formData.priceBookPrices,
        ...(parentInitialVariant?.priceBookPrices ?? {}),
        ...(parentOverride?.priceBookPrices ?? {}),
      }
      const defaultPriceBookPrices = variantDefinition.isConversion
        ? scalePriceBookPrices(parentPriceBookPrices, multiplier)
        : formData.priceBookPrices
      const parentCostPrice = Number(
        parentOverride?.costPrice ?? parentInitialVariant?.costPrice ?? formData.costPrice ?? 0,
      )
      const defaultCostPrice = variantDefinition.isConversion
        ? roundMoney(parentCostPrice * multiplier)
        : Number(formData.costPrice ?? 0)
      const initialPriceBookPrices = initialVariant?.priceBookPrices ?? {}
      const effectiveInitialPriceBookPrices = variantDefinition.isConversion
        ? Object.fromEntries(
          Object.entries(initialPriceBookPrices).filter(([priceBookId, value]) => {
            const parentValue = Number(parentPriceBookPrices[priceBookId] ?? 0)
            const initialValue = Number(value ?? 0)
            return !(multiplier !== 1 && parentValue > 0 && initialValue === parentValue)
          }),
        )
        : initialPriceBookPrices
      const initialCostPrice =
        initialVariant?.costPrice === undefined || initialVariant?.costPrice === null
          ? undefined
          : Number(initialVariant.costPrice)
      const shouldUseInitialCostPrice =
        initialCostPrice !== undefined &&
        !(
          variantDefinition.isConversion &&
          multiplier !== 1 &&
          ((parentCostPrice > 0 && initialCostPrice === parentCostPrice) ||
            (initialCostPrice <= 0 && defaultCostPrice > 0))
        )
      const mergedPriceBookPrices = {
        ...defaultPriceBookPrices,
        ...effectiveInitialPriceBookPrices,
        ...(override?.priceBookPrices ?? {}),
      }
      const explicitImage = variantImages[variantDefinition.imageKey]

      return {
        ...variantDefinition,
        variantLabel: variantDefinition.variantLabel ?? initialVariant?.variantLabel ?? null,
        unitLabel: variantDefinition.unitLabel ?? initialVariant?.unitLabel ?? null,
        displayName: buildDisplayVariantName(
          formData.name || 'SP',
          variantDefinition.variantLabel ?? initialVariant?.variantLabel,
          variantDefinition.unitLabel ?? initialVariant?.unitLabel,
        ),
        name: buildDisplayVariantName(
          formData.name || 'SP',
          variantDefinition.variantLabel ?? initialVariant?.variantLabel,
          variantDefinition.unitLabel ?? initialVariant?.unitLabel,
        ),
        sku: override?.sku ?? initialVariant?.sku ?? variantDefinition.sku,
        barcode: override?.barcode ?? initialVariant?.barcode ?? '',
        unit: override?.unit ?? initialVariant?.unit ?? variantDefinition.unit,
        weight: override?.weight ?? initialVariant?.weight ?? variantDefinition.weight,
        minStock:
          override?.minStock ?? initialVariant?.minStock ?? variantDefinition.minStock,
        lastCountShift:
          override?.lastCountShift ?? initialVariant?.lastCountShift ?? variantDefinition.lastCountShift,
        image: explicitImage !== undefined ? explicitImage : (initialVariant?.image ?? null),
        priceBookPrices: mergedPriceBookPrices,
        costPrice:
          override?.costPrice ??
          (shouldUseInitialCostPrice ? initialCostPrice : undefined) ??
          defaultCostPrice,
      }
    })
  }, [
    formData.name,
    formData.costPrice,
    formData.priceBookPrices,
    initialVariantMap,
    variantDefinitions,
    variantImages,
    variantOverrides,
  ])

  const variantSkuByKey = useMemo(
    () =>
      Object.fromEntries(generatedVariants.map((variant) => [variant.key, variant.sku])) as Record<
        string,
        string
      >,
    [generatedVariants],
  )

  const buildVariantPayload = (variant: any) => ({
    name: variant.name,
    variantLabel: variant.variantLabel || undefined,
    unitLabel: variant.unitLabel || undefined,
    sku: variant.sku || undefined,
    barcode: variant.barcode || undefined,
    unit: variant.unit || undefined,
    weight: Number(variant.weight) || undefined,
    minStock: Math.max(0, Number(variant.minStock) || 0),
    lastCountShift: variant.lastCountShift || undefined,
    price: retailPriceBook
      ? Number(variant.priceBookPrices?.[retailPriceBook.id] || 0)
      : roundMoney(basePrice * (variant.isConversion ? Number(variant.conversionRate || 1) : 1)),
    image: variant.image || undefined,
    conversions: variant.isConversion
      ? JSON.stringify({
        rate: variant.conversionRate,
        unit: variant.unit || variant.conversionUnit,
        sourceSku: variant.parentKey ? variantSkuByKey[variant.parentKey] : undefined,
      })
      : undefined,
    priceBookPrices:
      Object.keys(variant.priceBookPrices || {}).length > 0
        ? JSON.stringify(variant.priceBookPrices)
        : undefined,
    costPrice: Number(variant.costPrice) || undefined,
  })

  const mutation = useMutation({
    mutationFn: async () => {
      // Tách variants ra khỏi payload — Prisma nested write cần xử lý riêng
      const basePayload = {
        name: formData.name,
        category: formData.category || undefined,
        targetSpecies: formData.targetSpecies || undefined,
        brand: formData.brand || undefined,
        importName: formData.importName || undefined,
        price: basePrice,
        costPrice: Number(formData.costPrice) || undefined,
        vat: Number(formData.vat),
        tags: formData.tags || undefined,
        isActive: formData.isActive,
        image: productImage || undefined,
        attributes: hasAttributes ? JSON.stringify(attributes) : undefined,
      }

      const variantPayload = generatedVariants.map(buildVariantPayload)

      if (isEditing) {
        // 1. Update thông tin cơ bản
        await inventoryApi.updateProduct(initialData.id, basePayload)

        const unmatchedExisting = Array.isArray(initialData.variants)
          ? [...initialData.variants]
          : []
        const matchedVariants = variantPayload.map((payload) => {
          const skuMatchIndex = payload.sku
            ? unmatchedExisting.findIndex((variant: any) => variant.sku === payload.sku)
            : -1
          const nameMatchIndex =
            skuMatchIndex >= 0
              ? -1
              : unmatchedExisting.findIndex((variant: any) => variant.name === payload.name)
          const identityMatchIndex =
            skuMatchIndex >= 0 || nameMatchIndex >= 0
              ? -1
              : unmatchedExisting.findIndex((variant: any) => {
                const resolvedLabels = resolveProductVariantLabels(initialData?.name, variant)
                return (
                  createVariantIdentityKey(
                    resolvedLabels.variantLabel,
                    resolvedLabels.unitLabel,
                  ) === createVariantIdentityKey(payload.variantLabel, payload.unitLabel)
                )
              })
          const matchedIndex =
            skuMatchIndex >= 0
              ? skuMatchIndex
              : nameMatchIndex >= 0
                ? nameMatchIndex
                : identityMatchIndex

          if (matchedIndex >= 0) {
            const [matchedVariant] = unmatchedExisting.splice(matchedIndex, 1)
            return { existingVariant: matchedVariant, payload }
          }

          return { existingVariant: undefined, payload }
        })

        const variantsToUpdate = matchedVariants.filter((item) => item.existingVariant)
        const variantsToCreate = matchedVariants
          .filter((item) => !item.existingVariant)
          .map((item) => item.payload)

        if (variantsToUpdate.length > 0) {
          await Promise.all(
            variantsToUpdate.map((item) =>
              inventoryApi.updateVariant(item.existingVariant.id, item.payload),
            ),
          )
        }

        if (variantsToCreate.length > 0) {
          await inventoryApi.batchCreateVariants(initialData.id, { variants: variantsToCreate })
        }

        if (unmatchedExisting.length > 0) {
          await Promise.all(
            unmatchedExisting.map((variant: any) => inventoryApi.deleteVariant(variant.id)),
          )
        }

        return { success: true }
      } else {
        // Tạo mới: gửi dạng nested create
        const payload: any = { ...basePayload }
        if (variantPayload.length > 0) {
          payload.variants = {
            create: variantPayload,
          }
        }
        return inventoryApi.createProduct(payload)
      }
    },
    onSuccess: () => {
      toast.success(isEditing ? 'Cập nhật thành công' : 'Thêm sản phẩm thành công')
      onSuccess()
      onClose()
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Có lỗi xảy ra, vui lòng thử lại'
      toast.error(msg)
    },
  })

  // --- Handlers ---
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.name) return toast.error('Vui lòng nhập Tên sản phẩm')
    // Check required Giá lẻ
    const giaLeBook = priceBooks.find(
      (pb: any) => pb.name.toLowerCase().includes('lẻ') || pb.name.toLowerCase() === 'retail price',
    )
    if (giaLeBook && !formData.priceBookPrices[giaLeBook.id]) {
      return toast.error('Vui lòng nhập Giá lẻ ở Bảng giá')
    }

    if (generatedVariants.some((variant) => !variant.sku)) {
      return toast.error('Mỗi phiên bản cần có SKU hợp lệ')
    }

    mutation.mutate()
  }

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value, type } = e.target
    if (type === 'checkbox') {
      setFormData((f) => ({ ...f, [name]: (e.target as HTMLInputElement).checked }))
    } else {
      setFormData((f) => {
        let finalValue = value
        if (name === 'sku') {
          finalValue = sanitizeSku(finalValue)
        }
        const newData = { ...f, [name]: type === 'number' ? Number(finalValue) : finalValue }
        // Khi tạo mới: tự động gợi ý SKU theo chữ cái đầu của mỗi từ trong tên,
        // chỉ khi SKU hiện tại chưa bị user sửa tay (bằng với gợi ý trước từ tên cũ)
        if (name === 'name' && !isEditing) {
          const prevSuggested = generateSKU(f.name)
          if (!f.sku || f.sku === prevSuggested) {
            newData.sku = generateSKU(value)
          }
        }
        return newData
      })
    }
  }

  const handleImageChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onSuccessAction: (image: string) => void,
    displayName?: string,
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const image = await uploadApi.uploadImage(file, {
        scope: 'products',
        ownerType: 'PRODUCT',
        ownerId: initialData?.id || 'draft',
        fieldName: 'image',
        displayName: displayName || formData.name || initialData?.name || 'product',
      })
      onSuccessAction(image)
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải ảnh, vui lòng thử lại')
    }
  }

  const updateVariantOverride = (
    variantKey: string,
    updater: (current: VariantOverride) => VariantOverride,
  ) => {
    setVariantOverrides((current) => ({
      ...current,
      [variantKey]: updater(current[variantKey] ?? {}),
    }))
  }

  const handleVariantSkuChange = (variantKey: string, value: string) => {
    updateVariantOverride(variantKey, (current) => ({ ...current, sku: sanitizeSku(value) }))
  }

  const handleVariantBarcodeChange = (variantKey: string, value: string) => {
    updateVariantOverride(variantKey, (current) => ({
      ...current,
      barcode: value.replace(/\s+/g, ''),
    }))
  }

  const handleVariantUnitChange = (variantKey: string, value: string) => {
    updateVariantOverride(variantKey, (current) => ({ ...current, unit: value }))
    const variant = generatedVariants.find((item) => item.key === variantKey)
    if (variant && !variant.isConversion) {
      setFormData((current) => ({ ...current, unit: value }))
    }
  }

  const handleVariantWeightChange = (variantKey: string, value: number) => {
    updateVariantOverride(variantKey, (current) => ({ ...current, weight: value }))
  }

  const handleVariantMinStockChange = (variantKey: string, value: number) => {
    updateVariantOverride(variantKey, (current) => ({ ...current, minStock: value }))
  }

  const handleVariantShiftChange = (variantKey: string, value: string) => {
    updateVariantOverride(variantKey, (current) => ({ ...current, lastCountShift: value }))
  }

  const handleVariantCostPriceChange = (variantKey: string, value: number) => {
    updateVariantOverride(variantKey, (current) => ({ ...current, costPrice: value }))
  }

  const handleVariantPriceBookChange = (variantKey: string, priceBookId: string, value: number) => {
    updateVariantOverride(variantKey, (current) => ({
      ...current,
      priceBookPrices: {
        ...(current.priceBookPrices ?? initialVariantMap[variantKey]?.priceBookPrices ?? {}),
        [priceBookId]: value,
      },
    }))
  }

  const clearVariantImage = (imageKey: string) => {
    setVariantImages((current) => ({ ...current, [imageKey]: null }))
  }

  // --- Render Options ---
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-5">
      <div className="app-modal-overlay fixed inset-0" />
      <div className="card animate-in fade-in zoom-in relative flex max-h-[92vh] w-full max-w-300 flex-col overflow-hidden p-0 shadow-2xl duration-200">
        {/* Header */}
        <div className="border-border bg-background flex shrink-0 items-center justify-between border-b px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="bg-primary-500/10 text-primary-500 flex h-8 w-8 items-center justify-center rounded-lg">
              <BoxIcon size={18} />
            </div>
            <h2 className="text-foreground text-xl font-bold">
              {isEditing ? 'Cập nhật sản phẩm' : 'Thêm sản phẩm'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="btn-outline h-9 rounded-lg px-4 text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="productForm"
              disabled={mutation.isPending}
              className="btn-primary liquid-button shadow-primary-500/20 h-9 rounded-lg px-4 text-sm font-medium shadow-lg"
            >
              {mutation.isPending ? 'Đang lưu...' : isEditing ? 'Cập nhật' : 'Thêm mới'}
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="bg-background-secondary/30 relative flex-1 overflow-y-auto">
          <form
            id="productForm"
            onSubmit={handleSubmit}
            className="flex w-full flex-col gap-3 p-2.5"
          >
            {/* SECTION: THÔNG TIN CHUNG */}
            <div className="border-border bg-background relative z-20 rounded-xl border shadow-sm">
              <div className="border-border bg-background-tertiary/50 text-foreground-muted border-b px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider">
                Thông tin chung
              </div>
              <div className="flex flex-col gap-3 p-2.5">
                <div className="flex gap-3">
                  {/* Left: Avatar */}
                  <div className="w-24 shrink-0">
                    <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                      Ảnh Sản phẩm
                    </label>
                    <label className="border-border bg-background-secondary hover:border-primary-500 hover:bg-background-tertiary group relative flex h-24 w-24 cursor-pointer overflow-hidden rounded-xl border-2 border-dashed transition-colors">
                      {productImage ? (
                        <Image
                          src={productImage}
                          alt={formData.name || 'Sản phẩm'}
                          className="h-full w-full object-cover"
                          width={400}
                          height={400}
                          unoptimized
                        />
                      ) : (
                        <div className="text-foreground-muted flex h-full w-full flex-col items-center justify-center">
                          <ImagePlus size={20} className="mb-1.5" />
                          <span className="text-[10px] font-bold uppercase tracking-wider">
                            Tải ảnh
                          </span>
                        </div>
                      )}
                      <div className="bg-background-base/65 absolute inset-0 hidden items-center justify-center text-[10px] font-bold uppercase tracking-wider text-white group-hover:flex">
                        {productImage ? 'Đổi ảnh' : 'Chọn ảnh'}
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageChange(
                            e,
                            setProductImage,
                            formData.name || initialData?.name || 'product',
                          )
                        }
                      />
                    </label>
                    {productImage && (
                      <button
                        type="button"
                        onClick={() => setProductImage(null)}
                        className="text-foreground-muted hover:text-error mt-2 text-xs font-medium transition-colors"
                      >
                        Xóa ảnh
                      </button>
                    )}
                  </div>

                  {/* Right: Info */}
                  <div className="flex flex-1 flex-col gap-3">
                    {/* Hàng 1: Tên sản phẩm + Dùng cho + Danh mục */}
                    <div className="grid grid-cols-[minmax(0,1fr)_112px_200px] gap-3">
                      <div className="min-w-0 flex-1">
                        <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                          Tên sản phẩm <span className="text-error">*</span>
                        </label>
                        <input
                          required
                          name="name"
                          value={formData.name}
                          onChange={handleChange}
                          className="form-input w-full font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                          Dùng cho
                        </label>
                        <select
                          name="targetSpecies"
                          value={formData.targetSpecies}
                          onChange={handleChange}
                          className="form-input text-foreground-base bg-background-secondary border-border w-full px-3"
                        >
                          <option value="" disabled hidden>
                            -- Chọn --
                          </option>
                          <option value="DOG">Chó</option>
                          <option value="CAT">Mèo</option>
                          <option value="BOTH">Chó & Mèo</option>
                          <option value="OTHER">Khác</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                          Danh mục
                        </label>
                        <SearchableCreatableSelect
                          options={(categories?.data || [])
                            .filter((c: any) => {
                              if (!formData.targetSpecies) return true
                              const cTarget = c.targetSpecies || 'OTHER'
                              if (formData.targetSpecies === cTarget) return true
                              if (
                                formData.targetSpecies === 'DOG' ||
                                formData.targetSpecies === 'CAT'
                              )
                                return cTarget === 'BOTH' || cTarget === 'OTHER'
                              if (formData.targetSpecies === 'BOTH')
                                return cTarget === 'DOG' || cTarget === 'CAT' || cTarget === 'OTHER'
                              return true
                            })
                            .filter(
                              (c: any, index: number, self: any[]) =>
                                index ===
                                self.findIndex(
                                  (t) =>
                                    t.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
                                ),
                            )}
                          value={formData.category}
                          onChange={(v) => setFormData((f) => ({ ...f, category: v }))}
                          placeholder="Tìm hoặc thêm..."
                          addLabel={
                            formData.targetSpecies === 'DOG'
                              ? 'cho Chó'
                              : formData.targetSpecies === 'CAT'
                                ? 'cho Mèo'
                                : formData.targetSpecies === 'BOTH'
                                  ? 'cho Chó & Mèo'
                                  : undefined
                          }
                          onAdd={async (search) => {
                            await inventoryApi.createCategory({
                              name: search,
                              targetSpecies: formData.targetSpecies || 'OTHER',
                            })
                            queryClient.invalidateQueries({ queryKey: ['categories'] })
                          }}
                        />
                      </div>
                    </div>
                    {/* Hàng 2: Tên nhập hàng + Nhãn hiệu */}
                    <div className="grid grid-cols-[minmax(0,1fr)_324px] gap-3">
                      <div className="col-span-1">
                        <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                          Tên nhập hàng <span className="font-normal italic">(không bắt buộc)</span>
                        </label>
                        <input
                          name="importName"
                          value={formData.importName}
                          onChange={handleChange}
                          className="form-input w-full"
                        />
                      </div>
                      <div>
                        <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                          Nhãn hiệu
                        </label>
                        <SearchableCreatableSelect
                          options={brands?.data || []}
                          value={formData.brand}
                          onChange={(v) => setFormData((f) => ({ ...f, brand: v }))}
                          placeholder="Tìm hoặc thêm..."
                          onAdd={async (search) => {
                            await inventoryApi.createBrand({ name: search })
                            queryClient.invalidateQueries({ queryKey: ['brands'] })
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-2.5 py-1">
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-40">
                  <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                    Giá nhập
                  </label>
                  <PriceInput
                    value={formData.costPrice}
                    onChange={(val: number) => setFormData((f) => ({ ...f, costPrice: val }))}
                  />
                </div>
                {priceBooks.map((pb: any) => {
                  const isGiaLe = pb.name.toLowerCase().includes('lẻ')
                  return (
                    <div className="w-40" key={pb.id}>
                      <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                        {pb.name} {isGiaLe && <span className="text-error">*</span>}
                      </label>
                      <PriceInput
                        required={isGiaLe}
                        value={formData.priceBookPrices[pb.id] || 0}
                        onChange={(val: number) =>
                          setFormData((f) => ({
                            ...f,
                            priceBookPrices: { ...f.priceBookPrices, [pb.id]: val },
                          }))
                        }
                      />
                    </div>
                  )
                })}
              </div>
            </div>

            {/* SECTION: THUỘC TÍNH PHIÊN BẢN */}
            <div className="grid w-full grid-cols-2 items-start gap-4">
              <div
                className={`border ${hasAttributes ? 'border-primary-500/50 ring-primary-500/20 shadow-md ring-1' : 'border-border'} bg-background overflow-hidden rounded-xl transition-all duration-300`}
              >
                <div
                  className="bg-background flex cursor-pointer items-center justify-between px-4 py-2.5"
                  onClick={() => setHasAttributes(!hasAttributes)}
                >
                  <div className="flex items-center gap-3">
                    <Tag
                      size={16}
                      className={hasAttributes ? 'text-primary-500' : 'text-foreground-muted'}
                    />
                    <span
                      className={`text-[12px] font-bold uppercase tracking-wider ${hasAttributes ? 'text-primary-500' : 'text-foreground-muted'}`}
                    >
                      Phiên bản sản phẩm
                    </span>
                    {!hasAttributes && (
                      <span className="text-foreground-muted text-xs font-normal normal-case">
                        — Màu sắc, kích thước, hương vị...
                      </span>
                    )}
                  </div>
                  <CustomToggle
                    checked={hasAttributes}
                    onChange={(e) => {
                      e.stopPropagation()
                      setHasAttributes(!hasAttributes)
                    }}
                  />
                </div>

                {hasAttributes && (
                  <div className="border-border bg-background-secondary/10 relative flex flex-col gap-3 border-t p-4">
                    {attributes.map((attr, index) => (
                      <div
                        key={index}
                        className="border-border/50 relative flex items-start gap-3 border-b pb-3 last:border-b-0 last:pb-0"
                      >
                        <button
                          type="button"
                          onClick={() => setAttributes((a) => a.filter((_, i) => i !== index))}
                          className="text-foreground-muted hover:text-error absolute right-0 top-6"
                        >
                          <Trash2 size={14} />
                        </button>
                        <div className="w-1/3">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            Tên thuộc tính
                          </label>
                          <input
                            className="form-input w-full font-medium"
                            value={attr.name}
                            onChange={(e) => {
                              const next = [...attributes]
                              next[index].name = e.target.value
                              setAttributes(next)
                            }}
                            placeholder=""
                          />
                        </div>
                        <div className="w-2/3 pr-6">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            Giá trị - Bấm Tab, phẩy hoặc Enter để thêm giá trị
                          </label>
                          <TagInput
                            values={attr.values}
                            onChange={(newVals) => {
                              const next = [...attributes]
                              next[index].values = newVals
                              setAttributes(next)
                            }}
                            placeholder=""
                          />
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAttributes((a) => [...a, { name: '', values: [] }])}
                      className="text-primary-500 hover:text-primary-600 mt-2 flex w-max items-center gap-1 text-sm font-semibold"
                    >
                      <Plus size={16} /> Thêm thuộc tính
                    </button>
                  </div>
                )}
              </div>

              {/* SECTION: ĐƠN VỊ QUY ĐỔI */}
              <div
                className={`border ${hasConversions ? 'border-success/50 ring-success/20 shadow-md ring-1' : 'border-border'} bg-background relative z-10 rounded-xl transition-all duration-300`}
              >
                <div
                  className={`bg-background flex cursor-pointer items-center justify-between px-4 py-2.5 ${hasConversions ? 'rounded-t-xl' : 'rounded-xl'}`}
                  onClick={() => setHasConversions(!hasConversions)}
                >
                  <div className="flex items-center gap-3">
                    <RefreshIcon
                      size={16}
                      className={hasConversions ? 'text-success' : 'text-foreground-muted'}
                    />
                    <span
                      className={`text-[12px] font-bold uppercase tracking-wider ${hasConversions ? 'text-success' : 'text-foreground-muted'}`}
                    >
                      Đơn vị quy đổi
                    </span>
                    {!hasConversions && (
                      <span className="text-foreground-muted text-xs font-normal normal-case">
                        — Túi {'->'} Thùng...
                      </span>
                    )}
                  </div>
                  <CustomToggle
                    variant="success"
                    checked={hasConversions}
                    onChange={(e) => {
                      e.stopPropagation()
                      setHasConversions(!hasConversions)
                    }}
                  />
                </div>

                {hasConversions && (
                  <div className="border-border bg-background-secondary/10 relative flex flex-col gap-3 rounded-b-xl border-t p-4">
                    {conversions.map((conv, index) => (
                      <div
                        key={index}
                        className="border-border/50 relative grid grid-cols-[minmax(160px,1fr)_45px_70px_20px_45px_90px_24px] items-end gap-3 border-b pb-3 last:border-b-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            Áp dụng
                          </label>
                          <select
                            className="form-input w-full"
                            value={conv.applyTo}
                            onChange={(e) => {
                              const n = [...conversions]
                              n[index].applyTo = e.target.value
                              setConversions(n)
                            }}
                          >
                            <option value="all">Tất cả phiên bản</option>
                            {hasAttributes &&
                              attributes
                                .flatMap((a) => a.values)
                                .map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                          </select>
                        </div>
                        <div className="min-w-0">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            SL
                          </label>
                          <input
                            type="number"
                            className="form-input w-full text-center font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={conv.mainQty}
                            onChange={(e) => {
                              const n = [...conversions]
                              n[index].mainQty = Number(e.target.value)
                              setConversions(n)
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            Đơn vị
                          </label>
                          <input
                            className="form-input bg-background-tertiary w-full"
                            readOnly
                            value={formData.unit}
                          />
                        </div>
                        <div className="text-foreground-muted mb-2 text-center text-lg">=</div>
                        <div className="min-w-0">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            SL
                          </label>
                          <input
                            type="number"
                            className="form-input w-full text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={conv.convQty}
                            readOnly
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="text-foreground-muted mb-1.5 block text-xs font-medium">
                            Đơn vị <span className="text-error">*</span>
                          </label>
                          <SearchableCreatableSelect
                            options={units}
                            value={conv.convUnit}
                            onChange={(v) => {
                              const n = [...conversions]
                              n[index].convUnit = v
                              setConversions(n)
                            }}
                            placeholder=""
                            onAdd={async (search) => {
                              await inventoryApi.createUnit({ name: search })
                              queryClient.invalidateQueries({ queryKey: ['units'] })
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setConversions((c) => c.filter((_, i) => i !== index))}
                          className="text-foreground-muted hover:text-error mb-2 justify-self-end"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setConversions((c) => [
                          ...c,
                          {
                            applyTo: 'all',
                            mainQty: 12,
                            mainUnit: formData.unit,
                            convQty: 1,
                            convUnit: '',
                          },
                        ])
                      }
                      className="text-success hover:text-success/80 mt-2 flex w-max items-center gap-1 text-sm font-semibold"
                    >
                      <Plus size={16} /> Thêm Quy đổi
                    </button>
                  </div>
                )}
              </div>
            </div>

            <VariantTable
              generatedVariants={generatedVariants}
              priceBooks={priceBooks}
              formData={formData}
              productImage={productImage}
              handleImageChange={handleImageChange}
              setVariantImages={setVariantImages}
              clearVariantImage={clearVariantImage}
              handleVariantSkuChange={handleVariantSkuChange}
              handleVariantBarcodeChange={handleVariantBarcodeChange}
              handleVariantUnitChange={handleVariantUnitChange}
              handleVariantWeightChange={handleVariantWeightChange}
              handleVariantMinStockChange={handleVariantMinStockChange}
              handleVariantShiftChange={handleVariantShiftChange}
              handleVariantCostPriceChange={handleVariantCostPriceChange}
              handleVariantPriceBookChange={handleVariantPriceBookChange}
            />
          </form>
        </div>

      </div>
    </div>
  )
}

function BoxIcon({ size = 24, className = '' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
      <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
      <line x1="12" y1="22.08" x2="12" y2="12"></line>
    </svg>
  )
}
function RefreshIcon({ size = 24, className = '' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
      <polyline points="3 3 3 8 8 8"></polyline>
    </svg>
  )
}

// ── UI UI Components ──

function CustomToggle({
  checked,
  onChange,
  variant = 'primary',
}: {
  checked: boolean
  onChange: (e: any) => void
  variant?: 'primary' | 'success'
}) {
  return (
    <div className="relative inline-flex cursor-pointer items-center" onClick={onChange}>
      <input type="checkbox" checked={checked} readOnly className="peer sr-only" />
      <div
        className="relative h-6 w-11 rounded-full transition-colors duration-200 after:absolute after:left-1.25 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full"
        style={{
          backgroundColor: checked
            ? variant === 'success'
              ? 'var(--color-success, #10b981)'
              : 'var(--color-primary-500, #06b6d4)'
            : 'var(--color-border, #334155)',
        }}
      />
    </div>
  )
}

function TagInput({
  values,
  onChange,
  placeholder,
}: {
  values: string[]
  onChange: (v: string[]) => void
  placeholder?: string
}) {
  const [input, setInput] = useState('')

  const commitTag = () => {
    const nextValues = input
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
      .filter((v) => !values.includes(v))

    if (nextValues.length > 0) {
      onChange([...values, ...nextValues])
      setInput('')
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      commitTag()
    } else if (e.key === 'Backspace' && !input && values.length > 0) {
      onChange(values.slice(0, -1))
    }
  }

  const removeTag = (tag: string) => {
    onChange(values.filter((v) => v !== tag))
  }

  return (
    <div className="form-input focus-within:ring-primary-500/20 focus-within:border-primary-500 flex min-h-10.5 flex-wrap items-center gap-2 p-1.5 transition-all focus-within:ring-2">
      {values.map((v) => (
        <span
          key={v}
          className="bg-primary-500/10 text-primary-500 flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold"
        >
          {v}
          <button type="button" onClick={() => removeTag(v)} className="hover:text-primary-600">
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        className="min-w-25 flex-1 bg-transparent px-1 text-sm outline-none"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={commitTag}
        placeholder={values.length === 0 ? placeholder : ''}
      />
    </div>
  )
}

export function PriceInput({ value, onChange, placeholder, className, required = false }: any) {
  const [displayValue, setDisplayValue] = useState(
    value ? Number(value).toLocaleString('vi-VN') : '',
  )

  useEffect(() => {
    setDisplayValue(value ? Number(value).toLocaleString('vi-VN') : value === 0 ? '0' : '')
  }, [value])

  const handleBlur = () => {
    const parsed = Number(displayValue.replace(/[^0-9]/g, ''))
    setDisplayValue(parsed ? parsed.toLocaleString('vi-VN') : displayValue === '0' ? '0' : '')
    onChange(parsed || 0)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    const rawValue = val.replace(/[^0-9]/g, '')
    setDisplayValue(rawValue ? Number(rawValue).toLocaleString('vi-VN') : '')
    onChange(Number(rawValue) || 0)
  }

  return (
    <div className="relative">
      <input
        type="text"
        className={`form-input text-primary-500 w-full pr-9 text-right font-semibold ${className || ''}`}
        placeholder={placeholder}
        required={required}
        value={displayValue}
        onChange={handleChange}
        onBlur={handleBlur}
      />
      <span className="text-foreground-muted absolute right-3 top-1/2 -translate-y-1/2 text-xs">
        đ
      </span>
    </div>
  )
}

function SearchableCreatableSelect({
  options,
  value,
  onChange,
  placeholder,
  onAdd,
  addLabel,
}: {
  options: { id: string; name: string }[]
  value: string
  onChange: (v: string) => void
  placeholder?: string
  onAdd: (v: string) => Promise<void>
  addLabel?: string
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [isAdding, setIsAdding] = useState(false)

  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filtered = options.filter((o) => o.name.toLowerCase().includes(search.toLowerCase()))
  const normalizedSearch = search.trim()
  const exactMatch = options.find(
    (o) => o.name.trim().toLowerCase() === normalizedSearch.toLowerCase(),
  )

  const handleAdd = async () => {
    if (!normalizedSearch || exactMatch) return
    setIsAdding(true)
    try {
      await onAdd(normalizedSearch)
      onChange(normalizedSearch)
      setSearch('')
      setIsOpen(false)
    } catch (error: any) {
      const message = error?.response?.data?.message
      toast.error(Array.isArray(message) ? message.join(', ') : message || 'Không thể thêm mục mới')
    } finally {
      setIsAdding(false)
    }
  }

  return (
    <div className="relative" ref={ref}>
      <div
        className="form-input flex min-h-10.5 cursor-pointer items-center justify-between text-sm"
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className={value ? 'text-foreground font-semibold' : 'text-foreground-muted'}>
          {value || placeholder || 'Chọn...'}
        </span>
        <ChevronDown size={14} className="text-foreground-muted" />
      </div>

      {isOpen && (
        <div className="bg-background border-border absolute left-0 right-0 top-full z-50 mt-1 flex flex-col overflow-hidden rounded-xl border shadow-lg">
          <div className="border-border border-b p-2">
            <input
              autoFocus
              className="form-input bg-background-secondary h-8 w-full border-none text-sm"
              placeholder="Tìm hoặc thêm..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.map((opt) => (
              <div
                key={opt.id}
                className="hover:bg-background-secondary cursor-pointer px-3 py-2 text-sm"
                onClick={() => {
                  onChange(opt.name)
                  setIsOpen(false)
                  setSearch('')
                }}
              >
                {opt.name}
              </div>
            ))}
            {search && !exactMatch && (
              <div
                className="text-primary-500 hover:bg-primary-500/10 flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium"
                onClick={handleAdd}
              >
                {isAdding ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />}
                <span>
                  Thêm <strong>&quot;{search}&quot;</strong>
                  {addLabel ? (
                    <span className="text-foreground-muted font-normal"> {addLabel}</span>
                  ) : null}
                </span>
              </div>
            )}
            {filtered.length === 0 && !search && (
              <div className="text-foreground-muted px-3 py-3 text-center text-xs">
                Không có dữ liệu
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
