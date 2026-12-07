'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { AlertTriangle, Image as ImageIcon, PawPrint } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { petApi } from '@/lib/api/pet.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';
import {
  BreedEntry,
  TemperEntry,
  getTemperStyle,
  loadBreedsFromDB,
  loadTempsFromDB,
  saveBreeds,
  saveTempers,
} from './pet-settings-modal';

export interface PetFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  initialData?: any;
  onSaved?: (pet: any) => void;
}

const getAgeLabel = (dateOfBirth?: string) => {
  if (!dateOfBirth) return null;

  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;

  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  let days = now.getDate() - dob.getDate();

  if (days < 0) {
    months -= 1;
    days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  }

  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years > 0) return `${years} tuổi ${months} tháng`;
  if (months > 0) return `${months} tháng`;
  return `${Math.max(days, 0)} ngày`;
};

export function PetFormModal({
  isOpen,
  onClose,
  customerId,
  customerName,
  customerPhone,
  initialData,
  onSaved,
}: PetFormModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [identification, setIdentification] = useState('');
  const [species, setSpecies] = useState('Chó');
  const [gender, setGender] = useState('MALE');
  const [dob, setDob] = useState('');
  const [weight, setWeight] = useState('');
  const [breed, setBreed] = useState('');
  const [trait, setTrait] = useState('');
  const [note, setNote] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);

  const [breedsList, setBreedsList] = useState<BreedEntry[]>([]);
  const [tempersList, setTempersList] = useState<TemperEntry[]>([]);
  const [showBreedDropdown, setShowBreedDropdown] = useState(false);
  const [showTraitDropdown, setShowTraitDropdown] = useState(false);
  const ageLabel = getAgeLabel(dob);

  useEffect(() => {
    if (isOpen) {
      loadBreedsFromDB().then(setBreedsList);
      loadTempsFromDB().then(setTempersList);
    }
  }, [isOpen]);

  const filteredBreeds = breedsList.filter(
    (item) => item.species === species && item.name.toLowerCase().includes(breed.toLowerCase()),
  );
  const filteredTraits = tempersList.filter((item) =>
    item.name.toLowerCase().includes(trait.toLowerCase()),
  );
  const showAddBreed =
    breed.trim() !== '' &&
    !filteredBreeds.some((item) => item.name.toLowerCase() === breed.toLowerCase().trim());
  const showAddTrait =
    trait.trim() !== '' &&
    !filteredTraits.some((item) => item.name.toLowerCase() === trait.toLowerCase().trim());

  const handleQuickAddBreed = () => {
    const newName = breed.trim();
    if (!newName) return;

    const newEntry: BreedEntry = { id: Date.now().toString(), name: newName, species };
    const next = [...breedsList, newEntry];
    setBreedsList(next);
    saveBreeds(next);
    setBreed(newName);
    setShowBreedDropdown(false);
    toast.success(`Đã thêm giống '${newName}' vào cài đặt`);
  };

  const handleQuickAddTrait = () => {
    const newName = trait.trim();
    if (!newName) return;

    const newEntry: TemperEntry = { name: newName, color: 'gray' };
    const next = [...tempersList, newEntry];
    setTempersList(next);
    saveTempers(next);
    setTrait(newName);
    setShowTraitDropdown(false);
    toast.success(`Đã thêm tính cách '${newName}' vào cài đặt`);
  };

  useEffect(() => {
    if (!isOpen) return;

    if (initialData) {
      setName(initialData.name || '');
      setIdentification(initialData.identification || '');
      setSpecies(initialData.species || 'Chó');
      setGender(initialData.gender || 'MALE');
      setDob(initialData.dateOfBirth ? initialData.dateOfBirth.split('T')[0] : '');
      setWeight(initialData.weight ? String(initialData.weight) : '');
      setBreed(initialData.breed || '');
      setTrait(initialData.traits?.[0] || initialData.temperament || '');
      setNote(initialData.notes || initialData.note || '');
      setAltPhone(initialData.altPhone || '');
      setError('');

      if (initialData.avatar) {
        const avatarUrl =
          String(initialData.avatar).startsWith('http') ||
          String(initialData.avatar).startsWith('data:')
            ? initialData.avatar
            : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}${initialData.avatar}`;
        setImagePreview(avatarUrl);
      } else {
        setImagePreview(null);
      }

      setImageFile(null);
      return;
    }

    setName('');
    setIdentification('');
    setSpecies('Chó');
    setGender('MALE');
    setDob('');
    setWeight('');
    setBreed('');
    setTrait('');
    setNote('');
    setError('');
    setAltPhone('');
    setImagePreview(null);
    setImageFile(null);
  }, [isOpen, initialData]);

  const handleSave = async () => {
    if (!name.trim()) return setError('Vui lòng nhập tên thú cưng');

    try {
      setLoading(true);
      setError('');

      const payload = {
        name: name.trim(),
        identification: identification.trim() || undefined,
        species,
        gender,
        dateOfBirth: dob ? new Date(dob).toISOString() : undefined,
        weight: weight ? parseFloat(weight) : null,
        breed,
        temperament: trait,
        notes: note,
        customerId,
      };

      let res;
      if (initialData?.id) {
        res = await api.put(`/pets/${initialData.id}`, payload);
      } else {
        res = await api.post('/pets', payload);
      }

      const petId = initialData?.id || res?.data?.id || res?.data?.data?.id;
      if (imageFile && petId) {
        try {
          await petApi.uploadAvatar(petId, imageFile);
          toast.success('Đã lưu ảnh thú cưng');
        } catch (uploadError) {
          console.error('Upload ảnh thất bại:', uploadError);
        }
      }

      toast.success(initialData?.id ? 'Lưu thú cưng thành công' : 'Thêm thú cưng thành công');
      queryClient.invalidateQueries({ queryKey: ['pets'] });
      queryClient.invalidateQueries({ queryKey: ['customer', customerId] });

      if (onSaved) {
        onSaved(res.data?.data || res.data);
      } else {
        onClose();
      }
    } catch (e: any) {
      setError(e.response?.data?.message || 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={initialData ? 'Sửa thông tin thú cưng' : 'Thêm thú cưng mới'}
      description={`Chủ sở hữu: ${customerName}${customerPhone ? ` (${customerPhone})` : ''}`}
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <PawPrint size={18} />
        </div>
      }
      maxWidth="xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className={uiButtonPrimaryClass}
          >
            {loading ? 'Đang lưu...' : initialData ? 'Cập nhật' : 'Thêm thú cưng'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] font-medium text-rose-600 dark:text-rose-400">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="flex shrink-0 flex-row items-center gap-3 sm:flex-col sm:gap-1.5">
            <label className="border-input-border bg-background-base text-foreground-muted hover:border-primary-500 group relative flex h-20 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-xl border transition-colors sm:h-24 sm:w-24">
              {imagePreview ? (
                <Image
                  src={imagePreview}
                  alt="Pet"
                  className="h-full w-full object-cover"
                  width={160}
                  height={160}
                  unoptimized
                />
              ) : (
                <ImageIcon size={26} className="group-hover:text-primary-600 transition-colors" />
              )}
              <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
            </label>
            {imagePreview ? (
              <button
                type="button"
                onClick={() => {
                  setImagePreview(null);
                  setImageFile(null);
                }}
                className="text-[11.5px] font-medium text-rose-600 transition-colors hover:text-rose-700 dark:text-rose-400"
              >
                × Xóa ảnh
              </button>
            ) : (
              <span className="text-foreground-muted text-[11px]">Ảnh đại diện</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <FormGrid cols={2}>
              <FormField label="Tên thú cưng" required>
                <input
                  className={uiInputClass}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tên thú cưng"
                  autoFocus
                />
              </FormField>
              <FormField label="Nhận dạng">
                <input
                  className={uiInputClass}
                  value={identification}
                  onChange={(e) => setIdentification(e.target.value)}
                  placeholder="Đặc điểm nhận dạng chính"
                />
              </FormField>
            </FormGrid>

            <FormField label="Loài">
              <div className="border-input-border bg-background-base grid grid-cols-3 gap-1 rounded-lg border p-1">
                {(['Chó', 'Mèo', 'Khác'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpecies(sp)}
                    className={cn(
                      'h-7 rounded-md text-[12.5px] font-semibold transition-colors',
                      species === sp
                        ? 'bg-primary-600 shadow-xs text-white'
                        : 'text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base',
                    )}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </FormField>
          </div>
        </div>

        <FormGrid cols={3}>
          <FormField label="Giới tính" required>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setGender('MALE')}
                className={cn(
                  'h-9 rounded-lg border text-[12.5px] font-semibold transition-colors',
                  gender === 'MALE'
                    ? 'bg-sky-500/12 border-sky-500 text-sky-700 dark:text-sky-300'
                    : 'border-input-border bg-input text-foreground-muted hover:text-foreground-base',
                )}
              >
                ♂ Đực
              </button>
              <button
                type="button"
                onClick={() => setGender('FEMALE')}
                className={cn(
                  'h-9 rounded-lg border text-[12.5px] font-semibold transition-colors',
                  gender === 'FEMALE'
                    ? 'bg-pink-500/12 border-pink-500 text-pink-600 dark:text-pink-300'
                    : 'border-input-border bg-input text-foreground-muted hover:text-foreground-base',
                )}
              >
                ♀ Cái
              </button>
            </div>
          </FormField>

          <FormField label="Ngày sinh" hint={ageLabel ? `Tuổi hiện tại: ${ageLabel}` : undefined}>
            <input
              type="date"
              className={uiInputClass}
              value={dob}
              onChange={(e) => setDob(e.target.value)}
            />
          </FormField>

          <FormField label="Cân nặng (kg)">
            <input
              type="number"
              step="0.1"
              className={cn(uiInputClass, 'tabular-nums')}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="0.0"
            />
          </FormField>
        </FormGrid>

        <FormGrid cols={2}>
          <FormField label="Giống" className="relative">
            <input
              className={uiInputClass}
              value={breed}
              onChange={(e) => {
                setBreed(e.target.value);
                setShowBreedDropdown(true);
              }}
              onFocus={() => setShowBreedDropdown(true)}
              onBlur={() => setTimeout(() => setShowBreedDropdown(false), 180)}
              placeholder="Nhập hoặc chọn giống..."
            />
            {showBreedDropdown && (filteredBreeds.length > 0 || showAddBreed) ? (
              <div className="custom-scrollbar border-border bg-background-secondary absolute left-0 right-0 top-full z-40 mt-1 max-h-[190px] overflow-y-auto rounded-lg border p-1 shadow-xl">
                {filteredBreeds.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setBreed(item.name);
                      setShowBreedDropdown(false);
                    }}
                    className="text-foreground-base hover:bg-background-tertiary w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors"
                  >
                    {item.name}
                  </button>
                ))}
                {showAddBreed ? (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleQuickAddBreed}
                    className="text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors"
                  >
                    <span>+ Thêm &quot;{breed}&quot;</span>
                    <span className="bg-primary-500/10 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase">
                      Lưu cài đặt
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </FormField>

          <FormField label="Tính cách" className="relative">
            <input
              className={uiInputClass}
              value={trait}
              onChange={(e) => {
                setTrait(e.target.value);
                setShowTraitDropdown(true);
              }}
              onFocus={() => setShowTraitDropdown(true)}
              onBlur={() => setTimeout(() => setShowTraitDropdown(false), 180)}
              placeholder="Nhập hoặc chọn tính cách..."
            />
            {showTraitDropdown && (filteredTraits.length > 0 || showAddTrait) ? (
              <div className="custom-scrollbar border-border bg-background-secondary absolute left-0 right-0 top-full z-40 mt-1 max-h-[190px] overflow-y-auto rounded-lg border p-1 shadow-xl">
                {filteredTraits.map((item) => {
                  const style = getTemperStyle(item.color);
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setTrait(item.name);
                        setShowTraitDropdown(false);
                      }}
                      className="text-foreground-base hover:bg-background-tertiary flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: style.value }}
                      />
                      {item.name}
                    </button>
                  );
                })}
                {showAddTrait ? (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleQuickAddTrait}
                    className="text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors"
                  >
                    <span>+ Thêm &quot;{trait}&quot;</span>
                    <span className="bg-primary-500/10 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase">
                      Lưu cài đặt
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </FormField>
        </FormGrid>

        <FormGrid cols={2}>
          <div className="border-border bg-background-base flex items-center gap-2.5 rounded-lg border px-3 py-2">
            <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold uppercase">
              {customerName.charAt(0) || 'K'}
            </div>
            <div className="min-w-0">
              <div className="text-foreground-base truncate text-[13px] font-semibold">
                {customerName}
              </div>
              <div className="text-foreground-muted truncate text-[11.5px] tabular-nums">
                {customerPhone || '—'}
              </div>
            </div>
          </div>

          <FormField label="SĐT phụ (nếu có)">
            <input
              className={cn(uiInputClass, 'tabular-nums')}
              value={altPhone}
              onChange={(e) => setAltPhone(e.target.value)}
              placeholder="Nhập SĐT liên lạc khác..."
            />
          </FormField>
        </FormGrid>

        <FormField label="Ghi chú / Lưu ý phục vụ">
          <textarea
            className={cn(uiTextareaClass, 'min-h-[72px] resize-none')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Dị ứng, lưu ý đặc biệt..."
          />
        </FormField>
      </div>
    </AppDialog>
  );
}
