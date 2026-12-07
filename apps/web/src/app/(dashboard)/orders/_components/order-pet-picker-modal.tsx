'use client';

import { PawPrint } from 'lucide-react';
import { AppDialog } from '@/components/ui/app-dialog';

interface OrderPetPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (payload: { petId: string; petName?: string }) => void;
  pets: any[];
  title?: string;
  description?: string;
}

export function OrderPetPickerModal({
  isOpen,
  onClose,
  onConfirm,
  pets,
  title = 'Chọn thú cưng',
  description = 'Đơn grooming cần gắn với thú cưng cụ thể.',
}: OrderPetPickerModalProps) {
  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      eyebrow="Grooming"
      title={title}
      description={description}
      maxWidth="lg"
    >
      <div className="grid gap-2.5 sm:grid-cols-2">
        {pets.map((pet) => (
          <button
            key={pet.id}
            type="button"
            onClick={() => onConfirm({ petId: pet.id, petName: pet.name })}
            className="border-border bg-background-base hover:border-primary-500/50 hover:bg-primary-500/[0.04] rounded-xl border p-3.5 text-left transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                <PawPrint size={17} />
              </div>
              <div className="min-w-0">
                <div className="text-foreground-base truncate text-[13.5px] font-semibold">
                  {pet.name}
                </div>
                <div className="text-foreground-muted mt-0.5 text-[12px]">
                  {[pet.species, pet.weight ? `${pet.weight} kg` : null]
                    .filter(Boolean)
                    .join(' • ') || 'Chưa có thông tin'}
                </div>
              </div>
            </div>
          </button>
        ))}

        {pets.length === 0 ? (
          <div className="border-border text-foreground-muted rounded-xl border border-dashed px-4 py-6 text-center text-[13px] sm:col-span-2">
            Khách hàng này chưa có thú cưng để gắn với dịch vụ grooming.
          </div>
        ) : null}
      </div>
    </AppDialog>
  );
}
