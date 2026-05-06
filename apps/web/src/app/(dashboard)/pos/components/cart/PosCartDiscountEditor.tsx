'use client'

import { CartDiscountEditor } from '@/app/(dashboard)/_shared/cart/CartDiscountEditor'
import { clampPosUnitDiscount } from '../../utils/pos-cart-pricing'
import type { PosCartDiscountEditorProps } from './PosCartTypes'

/**
 * PosCartDiscountEditor — Wrapper của CartDiscountEditor dùng trong POS.
 * Chuyển đổi POS store/callbacks sang generic onUpdateDiscountItem callback.
 */
export function PosCartDiscountEditor({
    item,
    discountedUnitPrice,
    itemDiscountAmount,
    itemDiscountPercent,
    isOpen,
    onClose,
    onOpen,
    store,
    callbacks,
    mobile = false,
}: PosCartDiscountEditorProps) {
    const onUpdateDiscountItem = (id: string, discount: number) => {
        const nextDiscount = clampPosUnitDiscount(discount, item.unitPrice)
        if (callbacks) {
            callbacks.onUpdateDiscountItem(id, nextDiscount)
        } else {
            store?.updateDiscountItem(id, nextDiscount)
        }
    }

    return (
        <CartDiscountEditor
            item={item}
            discountedUnitPrice={discountedUnitPrice}
            itemDiscountAmount={itemDiscountAmount}
            itemDiscountPercent={itemDiscountPercent}
            isOpen={isOpen}
            onClose={onClose}
            onOpen={onOpen}
            onUpdateDiscountItem={onUpdateDiscountItem}
            mobile={mobile}
        />
    )
}
