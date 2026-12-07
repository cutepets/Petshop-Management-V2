'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, UploadCloud } from 'lucide-react';

type CatalogExcelActionMenuProps = {
  onExport: () => void | Promise<void>;
  onTemplate: () => void | Promise<void>;
  onImport?: () => void;
  canImport?: boolean;
};

export function CatalogExcelActionMenu({
  onExport,
  onTemplate,
  onImport,
  canImport = true,
}: CatalogExcelActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const run = (action: () => void | Promise<void>) => {
    setIsOpen(false);
    void action();
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="border-border bg-background-secondary hover:border-primary-500/60 inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold"
        aria-expanded={isOpen}
        aria-haspopup="menu"
      >
        <FileSpreadsheet size={16} className="text-primary-500" />
        Thao tác Excel
        <ChevronDown
          size={15}
          className={isOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
        />
      </button>
      {isOpen && (
        <div
          className="border-border bg-background absolute right-0 top-[calc(100%+8px)] z-30 w-56 rounded-xl border p-1.5 shadow-xl"
          role="menu"
        >
          <button
            type="button"
            onClick={() => run(onExport)}
            className="hover:bg-background-secondary flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm"
            role="menuitem"
          >
            <Download size={16} className="text-primary-500" /> Xuất Excel
          </button>
          <button
            type="button"
            onClick={() => run(onTemplate)}
            className="hover:bg-background-secondary flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm"
            role="menuitem"
          >
            <FileSpreadsheet size={16} className="text-foreground-muted" /> Tải file mẫu
          </button>
          {canImport && onImport ? (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onImport();
              }}
              className="hover:bg-background-secondary flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm"
              role="menuitem"
            >
              <UploadCloud size={16} className="text-foreground-muted" /> Nhập từ Excel
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
