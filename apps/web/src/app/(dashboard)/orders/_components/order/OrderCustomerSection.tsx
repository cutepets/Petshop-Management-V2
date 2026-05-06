'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Medal, Pencil, Plus, Search, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useCustomerSearch } from '@/components/search/use-commerce-search'
import { CustomerSearchResults } from '@/components/search/customer-search-results'
import { AddCustomerModal as PosAddCustomerModal } from '@/app/(dashboard)/_shared/customer/components/AddCustomerModal'
import { PetFormModal } from '@/app/(dashboard)/pets/_components/pet-form-modal'
import { UnifiedPetProfile } from '@/components/pet/UnifiedPetProfile'
import { OrderStatusBadge, PaymentStatusBadge } from './order-badges'

type Props = {
    customerId?: string
    customerName?: string
    cartItems?: any[]
    isEditing: boolean
    onSelectCustomer: (id: string, name: string) => void
    onRemoveCustomer: () => void
    onSelectSuggestedService?: (service: any, petId: string, petName?: string) => void
    col1HeaderNode?: React.ReactNode
}

const CLOSED_ORDER_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'REFUNDED', 'FULLY_REFUNDED', 'PARTIALLY_REFUNDED'])
const SETTLED_PAYMENT_STATUSES = new Set(['PAID', 'COMPLETED', 'REFUNDED'])

function formatMoney(value?: number | null) {
    return `${Number(value ?? 0).toLocaleString('vi-VN')}đ`
}

export function OrderCustomerSection({
    customerId,
    customerName,
    cartItems,
    isEditing,
    onSelectCustomer,
    onRemoveCustomer,
    onSelectSuggestedService,
    col1HeaderNode,
}: Props) {
    const [query, setQuery] = useState('')
    const [showSearch, setShowSearch] = useState(false)
    const [showAddModal, setShowAddModal] = useState(false)
    const [addModalData, setAddModalData] = useState<any>(null)
    const [showPetModal, setShowPetModal] = useState(false)
    const [selectedPetId, setSelectedPetId] = useState<string | null>(null)

    const hasCustomer = !!customerId
    const { data: customers = [] } = useCustomerSearch(query)

    const { data: customerDetail, refetch } = useQuery({
        queryKey: ['customer-detail', customerId],
        queryFn: async () => {
            if (!customerId) return null
            const res = await api.get(`/customers/${customerId}`)
            return res.data?.data || res.data
        },
        enabled: !!customerId,
    })

    const handleSelectCustomer = (customer: any) => {
        onSelectCustomer(customer.id, customer.fullName || customer.name || 'Khách lẻ')
        setShowSearch(false)
        setQuery('')
    }

    const handleQuickAdd = () => {
        const isPhone = /^[0-9\-+\s]+$/.test(query)
        setAddModalData({
            fullName: isPhone ? '' : query,
            phone: isPhone ? query.replace(/[^0-9]/g, '') : '',
            address: '',
        })
        setShowSearch(false)
        setShowAddModal(true)
    }

    const handleCustomerSaved = (saved: any) => {
        onSelectCustomer(saved.id, saved.fullName)
        refetch()
        setShowAddModal(false)
        setQuery('')
    }

    const handlePetSaved = () => {
        refetch()
        setShowPetModal(false)
    }

    const handleSelectService = (service: any, petId: string, petName?: string) => {
        onSelectSuggestedService?.(service, petId, petName)
    }

    if (!hasCustomer) {
        return (
            <>
                <div className="flex flex-col justify-center gap-3 px-5 py-4">
                    {col1HeaderNode}
                    <div className="relative">
                        <div className="flex items-center gap-2 rounded-xl border border-border bg-background-secondary px-3 py-2.5 transition-all focus-within:border-primary-500/50 focus-within:ring-2 focus-within:ring-primary-500/20">
                            <Search size={15} className="shrink-0 text-foreground-muted" />
                            <input
                                className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-foreground-muted"
                                placeholder="Tìm khách hàng (F4)"
                                value={query}
                                onChange={(event) => { setQuery(event.target.value); setShowSearch(true) }}
                                onFocus={() => setShowSearch(true)}
                            />
                        </div>

                        {showSearch && (
                            <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-border bg-background shadow-xl">
                                <CustomerSearchResults
                                    customers={customers as any[]}
                                    query={query}
                                    variant="pos"
                                    showGuest={false}
                                    guestLabel="Khách lẻ"
                                    onSelectGuest={() => { onSelectCustomer('', 'Khách lẻ'); setShowSearch(false) }}
                                    onSelectCustomer={handleSelectCustomer}
                                    onQuickAdd={handleQuickAdd}
                                />
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex flex-col justify-center px-5 py-4" />

                <PosAddCustomerModal
                    isOpen={showAddModal}
                    onClose={() => setShowAddModal(false)}
                    initialData={addModalData}
                    onSaved={handleCustomerSaved}
                />
            </>
        )
    }

    const pets: any[] = customerDetail?.pets ?? []
    const openOrders: any[] = (customerDetail?.orders ?? []).filter((order: any) => {
        const isClosed = CLOSED_ORDER_STATUSES.has(String(order?.status ?? ''))
        const isSettled = SETTLED_PAYMENT_STATUSES.has(String(order?.paymentStatus ?? ''))
        return !isClosed || !isSettled
    })
    const imgBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

    return (
        <>
            <div className="relative flex min-w-[300px] flex-col justify-center gap-2 px-5 py-4">
                <button
                    onClick={onRemoveCustomer}
                    className="absolute right-3 top-3 rounded-full p-1 text-foreground-muted transition-colors hover:bg-red-500/10 hover:text-red-500"
                    title="Xóa khách hàng"
                >
                    <X size={13} />
                </button>

                {col1HeaderNode}

                <div className="flex items-start gap-3 pr-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-base font-bold uppercase text-white shadow-sm">
                        {customerName?.charAt(0) || 'U'}
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold leading-tight text-foreground">
                                {customerName}
                            </span>
                            {customerName?.toLowerCase() !== 'khách lẻ' && (
                                <button
                                    onClick={() => { setAddModalData(customerDetail); setShowAddModal(true) }}
                                    className="shrink-0 text-foreground-muted transition-colors hover:text-primary-500"
                                    title="Chỉnh sửa"
                                >
                                    <Pencil size={11} />
                                </button>
                            )}
                            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-1.5 py-0.5 text-[11px] font-bold text-orange-500">
                                <Medal size={10} />
                                {customerDetail?.points ?? 0} điểm
                            </span>
                            {!!customerDetail?.debtAmount && customerDetail.debtAmount > 0 && (
                                <span className="whitespace-nowrap text-[11px] font-semibold text-red-400">
                                    · Nợ {customerDetail.debtAmount.toLocaleString('vi-VN')}đ
                                </span>
                            )}
                        </div>

                        {customerDetail?.phone && (
                            <div className="mt-0.5 text-xs leading-tight text-foreground-muted">
                                {customerDetail.phone}
                            </div>
                        )}

                        {customerDetail?.address && (
                            <div className="mt-0.5 truncate text-xs leading-tight text-foreground-muted">
                                {customerDetail.address}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="flex min-w-[260px] flex-col justify-center gap-3 px-4 py-3">
                <div className="flex flex-wrap items-start gap-2">
                    {pets.map((pet: any) => (
                        <button
                            key={pet.id}
                            type="button"
                            onClick={() => setSelectedPetId(pet.id)}
                            className="flex items-center gap-2 rounded-xl border border-transparent px-2 py-1.5 text-left transition-all hover:border-border hover:bg-background-secondary active:scale-[0.97]"
                            title={pet.name}
                        >
                            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-border bg-background-tertiary shadow-sm">
                                {pet.avatar ? (
                                    <Image
                                        src={String(pet.avatar).startsWith('http') ? pet.avatar : `${imgBase}${pet.avatar}`}
                                        alt={pet.name}
                                        className="h-full w-full object-cover"
                                        width={72}
                                        height={72}
                                        unoptimized
                                    />
                                ) : (
                                    <span className="flex h-full w-full items-center justify-center text-[15px] font-bold text-foreground-muted">
                                        {pet.name?.charAt(0)?.toUpperCase()}
                                    </span>
                                )}
                            </div>
                            <span className="flex min-w-0 flex-col items-start gap-1 text-[11px] leading-tight">
                                <span className="max-w-[80px] truncate font-semibold text-foreground">
                                    {pet.name}
                                </span>
                                {pet.weight ? (
                                    <span className="rounded-full bg-orange-500/10 px-1.5 py-0.5 text-[10px] font-bold text-orange-500">
                                        {pet.weight}kg
                                    </span>
                                ) : null}
                            </span>
                        </button>
                    ))}

                    <button
                        type="button"
                        onClick={() => setShowPetModal(true)}
                        className="group flex items-center gap-2 rounded-xl border border-dashed border-border px-2 py-1.5 transition-all hover:border-primary-500/60 hover:bg-background-secondary active:scale-[0.97]"
                    >
                        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-border text-foreground-muted transition-colors group-hover:border-primary-500/60 group-hover:text-primary-500">
                            <Plus size={16} />
                        </div>
                        <span className="text-[11px] font-medium text-foreground-muted transition-colors group-hover:text-primary-500">
                            Thêm
                        </span>
                    </button>
                </div>

                {openOrders.length > 0 && (
                    <div className="space-y-2 border-t border-border/80 pt-2">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-foreground-muted">
                            Đơn chưa hoàn tất
                        </div>
                        <div className="space-y-1.5">
                            {openOrders.slice(0, 4).map((order: any) => (
                                <Link
                                    key={order.id}
                                    href={`/orders/${order.id}`}
                                    className="flex items-center gap-2 rounded-xl border border-border bg-background-secondary/70 px-3 py-2 transition-colors hover:border-primary-500/40 hover:bg-background-secondary"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <span className="truncate text-xs font-semibold text-primary-500">
                                                {order.orderNumber || order.id}
                                            </span>
                                            <span className="text-[11px] text-foreground-muted">
                                                {formatMoney(order.total)}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                        <OrderStatusBadge status={order.status} />
                                        <PaymentStatusBadge status={order.paymentStatus} />
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            <PosAddCustomerModal
                isOpen={showAddModal}
                onClose={() => setShowAddModal(false)}
                initialData={addModalData}
                onSaved={handleCustomerSaved}
            />

            {hasCustomer && customerDetail && (
                <PetFormModal
                    isOpen={showPetModal}
                    onClose={() => setShowPetModal(false)}
                    customerId={customerDetail.id}
                    customerName={customerDetail.fullName}
                    customerPhone={customerDetail.phone}
                    onSaved={handlePetSaved}
                />
            )}

            {hasCustomer && customerDetail && selectedPetId && createPortal(
                <UnifiedPetProfile
                    isOpen
                    petId={selectedPetId}
                    ownerName={customerDetail.fullName}
                    onClose={() => setSelectedPetId(null)}
                    onSelectService={handleSelectService}
                    cartItemsOverride={cartItems}
                    mode="pos"
                />,
                document.body,
            )}
        </>
    )
}
