'use client'

import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Plus, Syringe, X } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useQueryClient } from '@tanstack/react-query'
import { addYears, format } from 'date-fns'
import { toast } from 'sonner'
import { petApi } from '@/lib/api/pet.api'
import { loadVaccinesFromDB, VaccineOption } from '@/app/(dashboard)/pets/_components/pet-settings-modal'

type VaccinationFormValue = {
  id: string
  vaccineName: string
  date: string
  nextDueDate?: string | null
  notes?: string | null
}

interface QuickVaccinationModalProps {
  isOpen: boolean
  petId: string
  onClose: () => void
  onSaved?: () => void
  vaccination?: VaccinationFormValue | null
}

export function QuickVaccinationModal({
  isOpen,
  petId,
  onClose,
  onSaved,
  vaccination,
}: QuickVaccinationModalProps) {
  const queryClient = useQueryClient()
  const [mounted, setMounted] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [vaccineOptions, setVaccineOptions] = useState<VaccineOption[]>([])
  const [vaccineName, setVaccineName] = useState('')
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [nextDueDate, setNextDueDate] = useState(() => format(addYears(new Date(), 1), 'yyyy-MM-dd'))
  const [notes, setNotes] = useState('')

  const isEditMode = Boolean(vaccination?.id)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!isOpen) return
    loadVaccinesFromDB().then((opts) => setVaccineOptions(opts))
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    if (vaccination) {
      setVaccineName(vaccination.vaccineName)
      setDate(vaccination.date ? format(new Date(vaccination.date), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'))
      setNextDueDate(
        vaccination.nextDueDate
          ? format(new Date(vaccination.nextDueDate), 'yyyy-MM-dd')
          : '',
      )
      setNotes(vaccination.notes ?? '')
      return
    }

    setDate(format(new Date(), 'yyyy-MM-dd'))
    setNextDueDate(format(addYears(new Date(), 1), 'yyyy-MM-dd'))
    setNotes('')
    setVaccineName('')
  }, [isOpen, vaccination])

  const handleDateChange = (newDate: string) => {
    setDate(newDate)
    if (newDate && !isEditMode) {
      setNextDueDate(format(addYears(new Date(newDate), 1), 'yyyy-MM-dd'))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!vaccineName) {
      toast.error('Vui lòng chọn loại vaccine')
      return
    }

    if (!date) {
      toast.error('Vui lòng chọn ngày tiêm')
      return
    }

    setIsLoading(true)
    try {
      const payload = {
        vaccineName,
        date: new Date(date).toISOString(),
        ...(nextDueDate ? { nextDueDate: new Date(nextDueDate).toISOString() } : {}),
        ...(notes ? { notes } : {}),
      }

      if (vaccination?.id) {
        await petApi.updateVaccination(petId, vaccination.id, payload)
      } else {
        await petApi.addVaccination(petId, payload)
      }

      toast.success(isEditMode ? 'Cập nhật mũi tiêm thành công' : 'Thêm mũi tiêm thành công')
      queryClient.invalidateQueries({ queryKey: ['pet', petId] })
      onSaved?.()
      onClose()
    } catch (error) {
      console.error('Failed to save vaccination:', error)
      toast.error(isEditMode ? 'Có lỗi xảy ra khi cập nhật mũi tiêm' : 'Có lỗi xảy ra khi thêm mũi tiêm')
    } finally {
      setIsLoading(false)
    }
  }

  if (!mounted) return null

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-100 app-modal-overlay"
          />

          <div className="fixed inset-0 z-100 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-background shadow-2xl glass-panel"
            >
              <div className="flex items-center justify-between border-b border-white/5 bg-background-secondary/50 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-500/10 text-primary-500">
                    <Syringe size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-foreground-base">
                      {isEditMode ? 'Sửa mũi tiêm' : 'Thêm mũi tiêm mới'}
                    </h2>

                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="rounded-full p-2 text-foreground-muted transition-colors hover:bg-white/10 hover:text-foreground"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6">
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-foreground-muted">Tên / Loại vaccine</label>
                    <select
                      value={vaccineName}
                      onChange={(e) => setVaccineName(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background-secondary px-4 py-2.5 text-sm outline-none transition-colors focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                    >
                      <option value="" disabled>
                        -- Chọn loại mũi tiêm --
                      </option>
                      {vaccineOptions.map((opt) => (
                        <option key={opt.id} value={opt.name}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-foreground-muted">Ngày tiêm</label>
                      <input
                        type="date"
                        required
                        value={date}
                        onChange={(e) => handleDateChange(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background-secondary px-4 py-2.5 text-sm outline-none transition-colors focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-foreground-muted">Ngày hẹn (ước tính)</label>
                      <input
                        type="date"
                        value={nextDueDate}
                        onChange={(e) => setNextDueDate(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background-secondary px-4 py-2.5 text-sm outline-none transition-colors focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center justify-between text-sm font-medium text-foreground-muted">
                      <span>Nơi tiêm / Ghi chú</span>
                      <span className="text-xs font-normal text-foreground-muted opacity-60">Tùy chọn</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Ghi chú thêm..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background-secondary px-4 py-2.5 text-sm outline-none transition-colors focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                    />
                  </div>
                </div>

                <div className="mt-8 flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-background-secondary"
                    disabled={isLoading}
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="inline-flex min-w-[120px] items-center justify-center gap-2 rounded-xl bg-primary-500 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-primary-500/20 transition-colors hover:bg-primary-600 disabled:opacity-70"
                  >
                    {isLoading ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      <>
                        <Plus size={18} />
                        {isEditMode ? 'Lưu thay đổi' : 'Lưu thông tin'}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  )
}
