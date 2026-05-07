'use client'
import Image from 'next/image'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pin, PinOff, PawPrint, Trash2 } from 'lucide-react'
import { loadTempsFromDB, TemperEntry, getTemperStyle } from './pet-settings-modal'
import { toast } from 'sonner'
import { petApi } from '@/lib/api/pet.api'
import { useAuthorization } from '@/hooks/useAuthorization'
import { useRouter } from 'next/navigation'
import { CrmImportExportDropdown } from '@/components/crm/CrmImportExportDropdown'
import {
  DataListShell,
  DataListToolbar,
  DataListFilterPanel,
  DataListColumnPanel,
  DataListTable,
  DataListPagination,
  DataListBulkBar,
  TableCheckbox,
  filterSelectClass,
  toolbarSelectClass,
  useDataListCore,
  useDataListSelection,
} from '@petshop/ui/data-list'

import { UnifiedPetProfile } from '@/components/pet/UnifiedPetProfile'
import { confirmDialog } from '@/components/ui/confirmation-provider'

type SpeciesFilter = '' | 'Chó' | 'Mèo' | 'Chim' | 'Khác'
type DisplayColumnId =
  | 'avatar'
  | 'pet'
  | 'identification'
  | 'breed'
  | 'color'
  | 'owner'
  | 'weight'
  | 'age'
  | 'dob'
  | 'allergies'
  | 'status'
  | 'petCode'
type PinFilterId = 'species'

const COLUMN_OPTIONS: Array<{
  id: DisplayColumnId
  label: string
  sortable?: boolean
  width?: string
  minWidth?: string
}> = [
  { id: 'identification', label: 'Nhận dạng', minWidth: 'min-w-[160px]' },
  { id: 'avatar', label: 'Ảnh', width: 'w-14' },
  { id: 'pet', label: 'Thú cưng', sortable: true, minWidth: 'min-w-[120px]' },
  { id: 'breed', label: 'Giống', sortable: true, minWidth: 'min-w-[100px]' },
  { id: 'color', label: 'Màu', minWidth: 'min-w-[80px]' },
  { id: 'owner', label: 'Chủ sở hữu', sortable: true, minWidth: 'min-w-[120px]' },
  { id: 'weight', label: 'Cân nặng', sortable: true, minWidth: 'min-w-[90px]' },
  { id: 'dob', label: 'Ngày sinh', sortable: true, minWidth: 'min-w-[100px]' },
  { id: 'allergies', label: 'Dị ứng', minWidth: 'min-w-[130px]' },
  { id: 'status', label: 'Trạng thái', width: 'w-24' },
  { id: 'petCode', label: 'Mã PET', sortable: true, width: 'w-24' },
]

COLUMN_OPTIONS.splice(6, 0, { id: 'age', label: 'Tu\u1ed5i', minWidth: 'min-w-[90px]' })

const SPECIES_OPTIONS: { value: SpeciesFilter; label: string }[] = [
  { value: 'Chó', label: 'Chó' },
  { value: 'Mèo', label: 'Mèo' },
  { value: 'Khác', label: 'Khác' },
]

const SORTABLE_COLUMNS = new Set<DisplayColumnId>(['pet', 'owner', 'petCode'])

const fmt = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

const getAgeLabel = (dateOfBirth?: string | null) => {
  if (!dateOfBirth) return null

  const dob = new Date(dateOfBirth)
  if (Number.isNaN(dob.getTime())) return null

  const now = new Date()
  let years = now.getFullYear() - dob.getFullYear()
  let months = now.getMonth() - dob.getMonth()

  if (now.getDate() < dob.getDate()) months -= 1

  if (months < 0) {
    years -= 1
    months += 12
  }

  if (years > 0) {
    return months > 0 ? `${years} tu\u1ed5i ${months} th\u00e1ng` : `${years} tu\u1ed5i`
  }

  if (months > 0) return `${months} th\u00e1ng`

  const msPerDay = 1000 * 60 * 60 * 24
  const days = Math.max(0, Math.floor((now.getTime() - dob.getTime()) / msPerDay))
  return `${days} ng\u00e0y`
}

function getEmoji(s?: string) {
  if (s === 'Chó') return '🐕'
  if (s === 'Mèo') return '🐱'
  return '🐾'
}

function getPetIdFromLocation() {
  if (typeof window === 'undefined') return null

  const params = new URLSearchParams(window.location.search)
  const queryPetId = params.get('petId')
  if (queryPetId) return queryPetId

  const legacyMatch = window.location.pathname.match(/^\/pet\/([^/?#]+)/)
  return legacyMatch ? decodeURIComponent(legacyMatch[1]) : null
}

export function PetList() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [viewingPetCode, setViewingPetCode] = useState<string | null>(() => getPetIdFromLocation())

  const { hasPermission, isLoading: isAuthLoading, isSuperAdmin } = useAuthorization()
  const canReadPets = hasPermission('pet.read')
  const canDeletePet = hasPermission('pet.delete')
  const canImportCrm =
    hasPermission('customer.create') ||
    hasPermission('customer.update') ||
    hasPermission('pet.create') ||
    hasPermission('pet.update')

  const [q, setQ] = useState('')
  const [species, setSpecies] = useState<SpeciesFilter>('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  // Reset page when filter changes
  useEffect(() => {
    setPage(1)
  }, [q, species])

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: [
      'avatar',
      'pet',
      'identification',
      'breed',
      'color',
      'owner',
      'weight',
      'age',
      'dob',
      'allergies',
      'status',
      'petCode',
    ],
    initialVisibleColumns: [
      'avatar',
      'pet',
      'identification',
      'breed',
      'owner',
      'weight',
      'age',
      'dob',
      'petCode',
    ],
    initialTopFilterVisibility: { species: true },
    storageKey: 'pet-list-columns-v3',
  })
  const {
    topFilterVisibility,
    columnSort,
    orderedVisibleColumns,
    visibleColumns,
    columnOrder,
    draggingColumnId,
  } = dataListState

  useEffect(() => {
    if (isAuthLoading) return
    if (!canReadPets) router.replace('/dashboard')
  }, [canReadPets, isAuthLoading, router])

  useEffect(() => {
    const syncPetFromUrl = () => setViewingPetCode(getPetIdFromLocation())

    syncPetFromUrl()
    window.addEventListener('popstate', syncPetFromUrl)
    return () => window.removeEventListener('popstate', syncPetFromUrl)
  }, [])

  const { data, isLoading } = useQuery({
    queryKey: ['pets', q, species, page, pageSize],
    queryFn: () => petApi.getPets({ q, species, page, limit: pageSize }),
  })

  const { data: temperConfig = [] } = useQuery<TemperEntry[]>({
    queryKey: ['pet-settings', 'tempers'],
    queryFn: loadTempsFromDB,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  })

  const rawPets = useMemo(() => data?.data ?? [], [data?.data])
  const meta = data?.meta

  const sortedPets = useMemo(() => {
    if (!columnSort.columnId || !columnSort.direction) return rawPets

    const dir = columnSort.direction === 'asc' ? 1 : -1
    return [...rawPets].sort((a: any, b: any) => {
      let cmp = 0
      switch (columnSort.columnId) {
        case 'pet':
          cmp = (a.name || '').localeCompare(b.name || '', 'vi')
          break
        case 'owner':
          cmp = (a.customer?.fullName || '').localeCompare(b.customer?.fullName || '', 'vi')
          break
        case 'petCode':
          cmp = (a.petCode || '').localeCompare(b.petCode || '', 'vi')
          break
        default:
          cmp = 0
      }
      return cmp * dir
    })
  }, [rawPets, columnSort])

  const total = meta?.total ?? 0
  const totalPages = meta?.totalPages ?? 1
  const visibleRangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1
  const visibleRangeEnd = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + rawPets.length)

  // Selection
  const visiblePetRowIds = useMemo(() => sortedPets.map((p: any) => `pet:${p.id}`), [sortedPets])

  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visiblePetRowIds)

  const selectedPetIds = useMemo(() => {
    return Array.from(selectedRowIds)
      .filter((id) => id.startsWith('pet:'))
      .map((id) => id.replace('pet:', ''))
  }, [selectedRowIds])

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => petApi.bulkDeletePets(ids),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0) toast.success(`Đã xóa ${result.deletedIds.length} thú cưng`)
      if (result.blocked.length > 0) toast.error(`${result.blocked.length} thú cưng không thể xóa`)
      queryClient.invalidateQueries({ queryKey: ['pets'] })
      clearSelection()
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xóa một hoặc nhiều thú cưng đã chọn')
    },
  })

  const clearFilters = () => {
    setSpecies('')
    setQ('')
    setPage(1)
  }

  const openPetDetail = (petKey: string) => {
    router.push(`/pets?petId=${encodeURIComponent(petKey)}`)
    setViewingPetCode(petKey)
    void queryClient.prefetchQuery({
      queryKey: ['pet', petKey],
      queryFn: () => petApi.getPet(petKey),
      staleTime: 30 * 1000,
    })
  }

  const tableColumns = orderedVisibleColumns.map((colId) => {
    const c = COLUMN_OPTIONS.find((opt) => opt.id === colId)!
    return { ...c, id: colId as DisplayColumnId }
  })

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center gap-3 text-sm">
        <div className="border-border border-t-primary-500 h-5 w-5 animate-spin rounded-full border-2" />
        Đang kiểm tra quyền truy cập...
      </div>
    )
  }

  if (!canReadPets) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    )
  }

  return (
    <DataListShell>
      <DataListToolbar
        searchValue={q}
        onSearchChange={(v) => {
          setQ(v)
          setPage(1)
        }}
        searchPlaceholder="Tìm tên, mã PET, SĐT chủ..."
        filterSlot={
          <>
            {topFilterVisibility.species && (
              <select
                value={species}
                onChange={(e) => {
                  setSpecies(e.target.value as SpeciesFilter)
                  setPage(1)
                }}
                className={`${toolbarSelectClass} my-auto h-8 min-w-[140px] appearance-none text-sm leading-none`}
              >
                <option value="">Tất cả giống loài</option>
                {SPECIES_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </>
        }
        columnPanelContent={
          <DataListColumnPanel
            columns={COLUMN_OPTIONS}
            columnOrder={columnOrder}
            visibleColumns={visibleColumns}
            sortInfo={columnSort}
            sortableColumns={SORTABLE_COLUMNS}
            draggingColumnId={draggingColumnId}
            onToggle={(id) => dataListState.toggleColumn(id as DisplayColumnId)}
            onReorder={(src, tgt) =>
              dataListState.reorderColumn(src as DisplayColumnId, tgt as DisplayColumnId)
            }
            onToggleSort={(id) => dataListState.toggleColumnSort(id as DisplayColumnId)}
            onDragStart={(id) => dataListState.setDraggingColumnId(id as DisplayColumnId)}
            onDragEnd={() => dataListState.setDraggingColumnId(null)}
          />
        }
        extraActions={
          <div className="flex items-center gap-2">
            <CrmImportExportDropdown
              canImport={canImportCrm}
              onImported={() => {
                queryClient.invalidateQueries({ queryKey: ['customers'] })
                queryClient.invalidateQueries({ queryKey: ['pets'] })
              }}
            />
          </div>
        }
      />

      <DataListFilterPanel onClearAll={clearFilters}>
        <label className="space-y-2">
          <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2">
              <PawPrint size={14} className="text-primary-500" />
              Giống loài
            </span>
            <button
              type="button"
              onClick={() => dataListState.toggleTopFilterVisibility('species')}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                topFilterVisibility.species
                  ? 'bg-primary-500/12 text-primary-500'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              {topFilterVisibility.species ? <Pin size={12} /> : <PinOff size={12} />}
            </button>
          </span>
          <select
            value={species}
            onChange={(e) => {
              setSpecies(e.target.value as SpeciesFilter)
              setPage(1)
            }}
            className={filterSelectClass}
          >
            <option value="">Tất cả giống loài</option>
            {SPECIES_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </DataListFilterPanel>

      <DataListTable
        columns={tableColumns}
        isLoading={isLoading}
        isEmpty={sortedPets.length === 0}
        emptyText="Không tìm thấy thú cưng."
        allSelected={allVisibleSelected}
        onSelectAll={toggleSelectAllVisible}
        bulkBar={
          selectedPetIds.length > 0 && canDeletePet && isSuperAdmin() ? (
            <DataListBulkBar selectedCount={selectedPetIds.length} onClear={clearSelection}>
              <button
                type="button"
                onClick={async () => {
                  if (await confirmDialog(`Xóa ${selectedPetIds.length} thú cưng đã chọn?`)) {
                    bulkDeleteMutation.mutate(selectedPetIds)
                  }
                }}
                disabled={bulkDeleteMutation.isPending}
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-500 transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Trash2 size={15} />
                Xóa
              </button>
            </DataListBulkBar>
          ) : undefined
        }
      >
        {sortedPets.map((p: any) => {
          const rowId = `pet:${p.id}`
          const isSelected = selectedRowIds.has(rowId)

          return (
            <tr
              key={p.id}
              onClick={() => openPetDetail(p.petCode || p.id)}
              className="hover:bg-background-tertiary/60 group cursor-pointer transition-colors"
            >
              <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                <TableCheckbox
                  checked={isSelected}
                  onCheckedChange={(checked, shiftKey) => toggleRowSelection(rowId, shiftKey)}
                />
              </td>

              {orderedVisibleColumns.map((colId) => {
                if (colId === 'avatar') {
                  return (
                    <td key={colId} className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <div className="bg-linear-to-br from-primary-400/20 to-primary-600/20 border-primary-500/15 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border text-lg">
                        {p.avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <Image
                            src={
                              String(p.avatar).startsWith('http')
                                ? p.avatar
                                : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}${p.avatar}`
                            }
                            alt="Avatar"
                            className="h-full w-full object-cover"
                            width={400}
                            height={400}
                            unoptimized
                          />
                        ) : (
                          getEmoji(p.species)
                        )}
                        <div className="hidden">
                          {p.identification ? `Nhận dạng: ${p.identification}` : 'Nhận dạng: —'}
                        </div>
                      </div>
                    </td>
                  )
                }
                if (colId === 'pet') {
                  const tCfg = temperConfig.find((tc) => tc.name === p.temperament)
                  const cInfo = tCfg ? getTemperStyle(tCfg.color) : null
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground flex items-center gap-1.5 text-sm font-semibold">
                        {p.name}
                        {p.gender === 'MALE' && <span className="text-info text-xs">♂</span>}
                        {p.gender === 'FEMALE' && <span className="text-xs text-pink-400">♀</span>}
                        {p.temperament && cInfo && (
                          <div
                            className={`ml-1 inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest ${cInfo.bg} ${cInfo.text} ${cInfo.border}`}
                            title={p.temperament}
                          >
                            {p.temperament}
                          </div>
                        )}
                        {p.temperament && !cInfo && (
                          <div
                            className={`ml-1 inline-flex items-center rounded border border-gray-500/20 bg-gray-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-gray-500`}
                            title={p.temperament}
                          >
                            {p.temperament}
                          </div>
                        )}
                      </div>
                    </td>
                  )
                }
                if (colId === 'identification') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground-muted text-sm">{p.identification || '—'}</div>
                    </td>
                  )
                }
                if (colId === 'breed') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground-muted text-sm font-medium">
                        {p.species}
                        {p.breed ? ` - ${p.breed}` : ''}
                      </div>
                    </td>
                  )
                }
                if (colId === 'color') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground-muted text-sm">{p.color || '—'}</div>
                    </td>
                  )
                }
                if (colId === 'owner') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        {p.customer?.fullName ? (
                          <div className="bg-linear-to-br from-primary-400 to-primary-600 flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold text-white">
                            {p.customer.fullName.charAt(0).toUpperCase()}
                          </div>
                        ) : null}
                        <div className="text-foreground space-x-1 text-sm">
                          <span className="font-medium">{p.customer?.fullName || '-'}</span>
                          {p.customer?.phone && (
                            <span className="text-foreground-muted block text-xs xl:inline">
                              ({p.customer.phone})
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                  )
                }
                if (colId === 'weight') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground text-sm font-medium">
                        {p.weight ? `${p.weight} kg` : '—'}
                      </div>
                    </td>
                  )
                }
                if (colId === 'age') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground-muted text-sm">
                        {getAgeLabel(p.dateOfBirth) || '-'}
                      </div>
                    </td>
                  )
                }
                if (colId === 'dob') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <div className="text-foreground-muted text-sm">
                        {p.dateOfBirth ? fmt(p.dateOfBirth) : '—'}
                      </div>
                    </td>
                  )
                }
                if (colId === 'allergies') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      {p.allergies ? (
                        <span className="text-error truncate text-sm" title={p.allergies}>
                          {p.allergies}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  )
                }
                if (colId === 'status') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      {p.isActive !== false ? (
                        <span className="badge-success">Hoạt động</span>
                      ) : (
                        <span className="badge-error">Ngừng HĐ</span>
                      )}
                    </td>
                  )
                }
                if (colId === 'petCode') {
                  return (
                    <td key={colId} className="px-3 py-2.5">
                      <span className="text-primary-500 bg-primary-500/10 rounded-md px-2 py-0.5 font-mono text-xs font-semibold">
                        {p.petCode}
                      </span>
                    </td>
                  )
                }
                return <td key={colId} className="px-3 py-2.5"></td>
              })}
            </tr>
          )
        })}
      </DataListTable>

      <div className="-mt-3">
        <div className="border-border bg-card/95 rounded-b-2xl border border-t-0">
          <DataListPagination
            page={page}
            totalPages={totalPages}
            pageSize={pageSize}
            total={total}
            rangeStart={visibleRangeStart}
            rangeEnd={visibleRangeEnd}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size)
              setPage(1)
            }}
            totalItemText={
              <p className="text-foreground-muted shrink-0 text-xs">
                Tổng <strong className="text-foreground">{total}</strong> thú cưng
                {q && <span> · tìm kiếm &quot;{q}&quot;</span>}
              </p>
            }
          />
        </div>
      </div>

      {viewingPetCode && (
        <UnifiedPetProfile
          petId={viewingPetCode}
          isOpen={true}
          hideSuggestions={true}
          onClose={() => {
            router.push(`/pets`)
            setViewingPetCode(null)
          }}
        />
      )}
    </DataListShell>
  )
}
