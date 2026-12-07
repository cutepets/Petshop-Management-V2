'use client';

import { useState, useEffect } from 'react';
import {
  Check,
  Dog,
  Pencil,
  Plus,
  Settings as SettingsIcon,
  Smile,
  Syringe,
  Trash2,
  X,
} from 'lucide-react';
import { settingsApi } from '@/lib/api/settings.api';
import { petApi } from '@/lib/api/pet.api';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormSection,
  uiButtonPrimaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────
export interface BreedEntry {
  id: string;
  species: 'Chó' | 'Mèo' | 'Khác' | string;
  name: string;
}
export interface VaccineOption {
  id: string;
  name: string;
}
export interface TemperEntry {
  name: string;
  color: string;
}

export const TEMPER_COLORS = [
  {
    id: 'gray',
    label: 'Xám',
    bg: 'bg-gray-500/10',
    text: 'text-gray-600 dark:text-gray-300',
    border: 'border-gray-500/20',
    value: '#64748b',
  },
  {
    id: 'emerald',
    label: 'Xanh lá',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-500/25',
    value: '#10b981',
  },
  {
    id: 'red',
    label: 'Đỏ',
    bg: 'bg-red-500/10',
    text: 'text-red-600 dark:text-red-300',
    border: 'border-red-500/25',
    value: '#ef4444',
  },
  {
    id: 'amber',
    label: 'Cam',
    bg: 'bg-amber-500/10',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-500/25',
    value: '#f59e0b',
  },
  {
    id: 'blue',
    label: 'Xanh',
    bg: 'bg-blue-500/10',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-500/25',
    value: '#3b82f6',
  },
  {
    id: 'violet',
    label: 'Tím',
    bg: 'bg-violet-500/10',
    text: 'text-violet-700 dark:text-violet-300',
    border: 'border-violet-500/25',
    value: '#8b5cf6',
  },
  {
    id: 'pink',
    label: 'Hồng',
    bg: 'bg-pink-500/10',
    text: 'text-pink-600 dark:text-pink-300',
    border: 'border-pink-500/25',
    value: '#ec4899',
  },
];

export const getTemperStyle = (colorId: string) => {
  return TEMPER_COLORS.find((c) => c.id === colorId) || TEMPER_COLORS[0];
};

const DEFAULT_BREEDS: BreedEntry[] = [
  { id: 'b1', species: 'Chó', name: 'Poodle' },
  { id: 'b2', species: 'Chó', name: 'Husky' },
  { id: 'b3', species: 'Chó', name: 'Phốc sóc' },
  { id: 'b4', species: 'Chó', name: 'Corgi' },
  { id: 'b5', species: 'Chó', name: 'Shih Tzu' },
  { id: 'b6', species: 'Chó', name: 'Chihuahua' },
  { id: 'b7', species: 'Chó', name: 'Labrador' },
  { id: 'b8', species: 'Chó', name: 'Nội địa' },
  { id: 'b9', species: 'Mèo', name: 'Anh lông ngắn' },
  { id: 'b10', species: 'Mèo', name: 'Munchkin' },
  { id: 'b11', species: 'Mèo', name: 'Ragdoll' },
  { id: 'b12', species: 'Mèo', name: 'Maine Coon' },
  { id: 'b13', species: 'Mèo', name: 'Nội địa' },
];

export const DEFAULT_TEMPERS: TemperEntry[] = [
  { name: 'Thân thiện', color: 'emerald' },
  { name: 'Hung dữ', color: 'red' },
  { name: 'Nhút nhát', color: 'amber' },
  { name: 'Năng động', color: 'blue' },
  { name: 'Điềm tĩnh', color: 'violet' },
  { name: 'Hiếu động', color: 'pink' },
];

const DEFAULT_VACCINES: VaccineOption[] = [
  { id: 'v1', name: 'Dại' },
  { id: 'v2', name: '4in1 (DHPPi)' },
  { id: 'v3', name: '5in1 (DHPPiL)' },
  { id: 'v4', name: 'Lepto' },
  { id: 'v5', name: 'FeLV' },
  { id: 'v6', name: 'FVRCP' },
];

// ─── Config Keys (DB) ────────────────────────────────────────────────────────
const KEY_BREEDS = 'petBreedsV2';
const KEY_TEMPERS = 'petTemperaments';
const KEY_VACCINES = 'petVaccineOpts';

// ─── Save → chỉ lưu DB ────────────────────────────────────────────────────────
export function saveBreeds(b: BreedEntry[]) {
  settingsApi.updateConfigs({ [KEY_BREEDS]: JSON.stringify(b) }).catch(() => {});
}
export function saveTempers(t: TemperEntry[]) {
  settingsApi.updateConfigs({ [KEY_TEMPERS]: JSON.stringify(t) }).catch(() => {});
}
export function saveVaccineOptions(v: VaccineOption[]) {
  settingsApi.updateConfigs({ [KEY_VACCINES]: JSON.stringify(v) }).catch(() => {});
}

// ─── Load từ DB (async, dùng trong useEffect) ─────────────────────────────────
export async function loadBreedsFromDB(): Promise<BreedEntry[]> {
  try {
    const configs = await settingsApi.getConfigs();
    if (configs[KEY_BREEDS]) return JSON.parse(configs[KEY_BREEDS]);
  } catch {
    // Fall back to defaults
  }
  return DEFAULT_BREEDS;
}

export async function loadTempsFromDB(): Promise<TemperEntry[]> {
  try {
    const configs = await settingsApi.getConfigs();
    if (configs[KEY_TEMPERS]) {
      const parsed = JSON.parse(configs[KEY_TEMPERS]);
      return parsed.map((t: any) => (typeof t === 'string' ? { name: t, color: 'gray' } : t));
    }
  } catch {
    // Fall back to defaults
  }
  return DEFAULT_TEMPERS;
}

export async function loadVaccinesFromDB(): Promise<VaccineOption[]> {
  try {
    const configs = await settingsApi.getConfigs();
    if (configs[KEY_VACCINES]) return JSON.parse(configs[KEY_VACCINES]);
  } catch {
    // Fall back to defaults
  }
  return DEFAULT_VACCINES;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

const SPECIES_LIST = ['Chó', 'Mèo', 'Khác'];

export function PetSettingsModal({ open, onClose }: Props) {
  const [breeds, setBreeds] = useState<BreedEntry[]>(DEFAULT_BREEDS);
  const [breedSpecies, setBreedSpecies] = useState('Chó');
  const [newBreed, setNewBreed] = useState('');
  const [editBreedId, setEditBreedId] = useState<string | null>(null);
  const [editBreedVal, setEditBreedVal] = useState('');

  const [tempers, setTempers] = useState<TemperEntry[]>(DEFAULT_TEMPERS);
  const [newTemper, setNewTemper] = useState('');
  const [newTemperColor, setNewTemperColor] = useState('gray');
  const [editTemperIdx, setEditTemperIdx] = useState<number | null>(null);
  const [editTemperVal, setEditTemperVal] = useState('');
  const [editTemperColor, setEditTemperColor] = useState('gray');

  const [vaccines, setVaccines] = useState<VaccineOption[]>(DEFAULT_VACCINES);
  const [newVaccine, setNewVaccine] = useState('');
  const [editVaccineId, setEditVaccineId] = useState<string | null>(null);
  const [editVaccineVal, setEditVaccineVal] = useState('');

  useEffect(() => {
    if (!open) return;
    settingsApi
      .getConfigs()
      .then((configs) => {
        if (configs[KEY_BREEDS]) setBreeds(JSON.parse(configs[KEY_BREEDS]));
        if (configs[KEY_TEMPERS]) {
          const parsed = JSON.parse(configs[KEY_TEMPERS]);
          setTempers(
            parsed.map((t: any) => (typeof t === 'string' ? { name: t, color: 'gray' } : t)),
          );
        }
        if (configs[KEY_VACCINES]) setVaccines(JSON.parse(configs[KEY_VACCINES]));
      })
      .catch(() => {});
  }, [open]);

  function addBreed() {
    if (!newBreed.trim()) return;
    const b = { id: Date.now().toString(), species: breedSpecies, name: newBreed.trim() };
    const next = [...breeds, b];
    setBreeds(next);
    saveBreeds(next);
    setNewBreed('');
  }
  function deleteBreed(id: string) {
    const next = breeds.filter((b) => b.id !== id);
    setBreeds(next);
    saveBreeds(next);
  }
  function saveEditBreed(id: string) {
    if (!editBreedVal.trim()) return;
    const oldBreed = breeds.find((b) => b.id === id);
    const next = breeds.map((b) => (b.id === id ? { ...b, name: editBreedVal.trim() } : b));
    setBreeds(next);
    saveBreeds(next);
    setEditBreedId(null);
    if (oldBreed && oldBreed.name !== editBreedVal.trim()) {
      petApi
        .syncAttribute({
          attribute: 'breed',
          oldValue: oldBreed.name,
          newValue: editBreedVal.trim(),
        })
        .catch(() => {});
    }
  }

  function addTemper() {
    if (!newTemper.trim() || tempers.some((t) => t.name === newTemper.trim())) return;
    const next = [...tempers, { name: newTemper.trim(), color: newTemperColor }];
    setTempers(next);
    saveTempers(next);
    setNewTemper('');
  }
  function deleteTemper(idx: number) {
    const next = tempers.filter((_, i) => i !== idx);
    setTempers(next);
    saveTempers(next);
  }
  function saveEditTemper(idx: number) {
    if (!editTemperVal.trim()) return;
    const oldTemper = tempers[idx];
    const next = [...tempers];
    next[idx] = { name: editTemperVal.trim(), color: editTemperColor };
    setTempers(next);
    saveTempers(next);
    setEditTemperIdx(null);
    if (oldTemper && oldTemper.name !== editTemperVal.trim()) {
      petApi
        .syncAttribute({
          attribute: 'temperament',
          oldValue: oldTemper.name,
          newValue: editTemperVal.trim(),
        })
        .catch(() => {});
    }
  }

  function addVaccine() {
    if (!newVaccine.trim()) return;
    const v = { id: Date.now().toString(), name: newVaccine.trim() };
    const next = [...vaccines, v];
    setVaccines(next);
    saveVaccineOptions(next);
    setNewVaccine('');
  }
  function deleteVaccine(id: string) {
    const next = vaccines.filter((v) => v.id !== id);
    setVaccines(next);
    saveVaccineOptions(next);
  }
  function saveEditVaccine(id: string) {
    if (!editVaccineVal.trim()) return;
    const next = vaccines.map((v) => (v.id === id ? { ...v, name: editVaccineVal.trim() } : v));
    setVaccines(next);
    saveVaccineOptions(next);
    setEditVaccineId(null);
  }

  return (
    <AppDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title="Cài đặt dữ liệu thú cưng"
      description="Quản lý danh mục giống loài, đặc điểm tính cách và các loại vaccine."
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <SettingsIcon size={18} />
        </div>
      }
      maxWidth="3xl"
      contentClassName="max-w-4xl"
    >
      <div className="grid gap-4 xl:grid-cols-2">
        {/* Breeds */}
        <FormSection
          title="Giống thú cưng"
          description="Phân loại theo loài"
          icon={<Dog size={15} />}
          actions={
            <span className="bg-primary-500/10 text-primary-700 dark:text-primary-300 inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums">
              {breeds.length}
            </span>
          }
        >
          <div data-hotkey-scope className="space-y-4">
            <div className="flex items-center gap-2">
              <select
                value={breedSpecies}
                onChange={(e) => setBreedSpecies(e.target.value)}
                className={cn(uiSelectClass, 'w-24 shrink-0')}
              >
                {SPECIES_LIST.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                value={newBreed}
                onChange={(e) => setNewBreed(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addBreed()}
                placeholder="Thêm giống mới..."
                className={cn(uiInputClass, 'flex-1')}
              />
              <button
                type="button"
                onClick={addBreed}
                aria-label="Thêm giống mới"
                className={cn(uiButtonPrimaryClass, 'w-9 shrink-0 px-0')}
              >
                <Plus size={15} />
              </button>
            </div>

            <div className="space-y-3.5">
              {SPECIES_LIST.map((sp) => {
                const list = breeds.filter((b) => b.species === sp);
                if (list.length === 0) return null;
                return (
                  <div key={sp} className="space-y-1.5">
                    <h4 className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                      {sp}
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {list.map((b) => (
                        <div
                          key={b.id}
                          className="border-border bg-background-base inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px]"
                        >
                          {editBreedId === b.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                value={editBreedVal}
                                onChange={(e) => setEditBreedVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveEditBreed(b.id);
                                  if (e.key === 'Escape') setEditBreedId(null);
                                }}
                                className="border-input-border bg-input focus:border-primary-500 h-6 w-28 rounded border px-2 text-[12px] outline-none"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => saveEditBreed(b.id)}
                                className="text-primary-600 hover:text-primary-700"
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditBreedId(null)}
                                className="text-foreground-muted hover:text-foreground-base"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="text-foreground-base truncate font-medium">
                                {b.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditBreedId(b.id);
                                  setEditBreedVal(b.name);
                                }}
                                className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base flex h-4 w-4 items-center justify-center rounded-full"
                                title="Sửa"
                              >
                                <Pencil size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteBreed(b.id)}
                                className="text-foreground-muted flex h-4 w-4 items-center justify-center rounded-full hover:bg-rose-500/10 hover:text-rose-600"
                                title="Xóa"
                              >
                                <Trash2 size={10} />
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </FormSection>

        {/* Right column: Temperaments + Vaccines */}
        <div className="flex flex-col gap-4">
          <FormSection
            title="Tính cách"
            description="Nhãn cảnh báo nhanh trên hồ sơ pet"
            icon={<Smile size={15} />}
            actions={
              <span className="bg-primary-500/10 text-primary-700 dark:text-primary-300 inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums">
                {tempers.length}
              </span>
            }
          >
            <div data-hotkey-scope className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    value={newTemper}
                    onChange={(e) => setNewTemper(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addTemper()}
                    placeholder="Thêm tính cách..."
                    className={cn(uiInputClass, 'flex-1')}
                  />
                  <button
                    type="button"
                    onClick={addTemper}
                    aria-label="Thêm tính cách"
                    className={cn(uiButtonPrimaryClass, 'w-9 shrink-0 px-0')}
                  >
                    <Plus size={15} />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {TEMPER_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setNewTemperColor(c.id)}
                      title={c.label}
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full border-2 transition-transform',
                        newTemperColor === c.id
                          ? 'border-foreground-base scale-110'
                          : 'border-transparent hover:scale-105',
                      )}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {tempers.map((t, i) => {
                  const cInfo = getTemperStyle(t.color);
                  return (
                    <div
                      key={t.name}
                      className={cn(
                        'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px]',
                        cInfo.bg,
                        cInfo.border,
                        cInfo.text,
                      )}
                    >
                      {editTemperIdx === i ? (
                        <div className="flex items-center gap-1">
                          <input
                            value={editTemperVal}
                            onChange={(e) => setEditTemperVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEditTemper(i);
                              if (e.key === 'Escape') setEditTemperIdx(null);
                            }}
                            className="border-input-border bg-input text-foreground-base focus:border-primary-500 h-6 w-24 rounded border px-1.5 text-[12px] outline-none"
                            autoFocus
                          />
                          <select
                            value={editTemperColor}
                            onChange={(e) => setEditTemperColor(e.target.value)}
                            className="border-input-border bg-input text-foreground-base h-6 rounded border px-1 text-[11.5px] outline-none"
                          >
                            {TEMPER_COLORS.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => saveEditTemper(i)}
                            className="text-primary-600"
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditTemperIdx(null)}
                            className="text-foreground-muted"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="truncate font-medium">{t.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditTemperIdx(i);
                              setEditTemperVal(t.name);
                              setEditTemperColor(t.color);
                            }}
                            className="flex h-4 w-4 items-center justify-center rounded-full opacity-75 hover:opacity-100"
                            title="Sửa"
                          >
                            <Pencil size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTemper(i)}
                            className="flex h-4 w-4 items-center justify-center rounded-full text-rose-600 opacity-75 hover:opacity-100"
                            title="Xóa"
                          >
                            <Trash2 size={10} />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </FormSection>

          <FormSection
            title="Mũi tiêm"
            description="Các loại vaccine / phòng bệnh"
            icon={<Syringe size={15} />}
            actions={
              <span className="bg-primary-500/10 text-primary-700 dark:text-primary-300 inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums">
                {vaccines.length}
              </span>
            }
          >
            <div data-hotkey-scope className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  value={newVaccine}
                  onChange={(e) => setNewVaccine(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addVaccine()}
                  placeholder="Thêm mũi tiêm..."
                  className={cn(uiInputClass, 'flex-1')}
                />
                <button
                  type="button"
                  onClick={addVaccine}
                  aria-label="Thêm mũi tiêm"
                  className={cn(uiButtonPrimaryClass, 'w-9 shrink-0 px-0')}
                >
                  <Plus size={15} />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {vaccines.map((v) => (
                  <div
                    key={v.id}
                    className="border-border bg-background-base inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px]"
                  >
                    {editVaccineId === v.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={editVaccineVal}
                          onChange={(e) => setEditVaccineVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditVaccine(v.id);
                            if (e.key === 'Escape') setEditVaccineId(null);
                          }}
                          className="border-input-border bg-input focus:border-primary-500 h-6 w-28 rounded border px-2 text-[12px] outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => saveEditVaccine(v.id)}
                          className="text-primary-600"
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditVaccineId(null)}
                          className="text-foreground-muted"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-foreground-base truncate font-medium">{v.name}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditVaccineId(v.id);
                            setEditVaccineVal(v.name);
                          }}
                          className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base flex h-4 w-4 items-center justify-center rounded-full"
                          title="Sửa"
                        >
                          <Pencil size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteVaccine(v.id)}
                          className="text-foreground-muted flex h-4 w-4 items-center justify-center rounded-full hover:bg-rose-500/10 hover:text-rose-600"
                          title="Xóa"
                        >
                          <Trash2 size={10} />
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </FormSection>
        </div>
      </div>
    </AppDialog>
  );
}
