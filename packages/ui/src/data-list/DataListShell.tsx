'use client';

import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useState } from 'react';

type ActivePanel = 'filter' | 'column' | null;
export type DataListVariant = 'page' | 'embedded';

interface DataListContextValue {
  activePanel: ActivePanel;
  variant: DataListVariant;
  openPanel: (panel: ActivePanel) => void;
  closePanel: () => void;
  togglePanel: (panel: 'filter' | 'column') => void;
}

const DataListContext = createContext<DataListContextValue | null>(null);

export function useDataList() {
  const ctx = useContext(DataListContext);
  if (!ctx) throw new Error('useDataList must be used inside <DataListShell>');
  return ctx;
}

interface DataListShellProps {
  children: ReactNode;
  className?: string;
  variant?: DataListVariant;
}

export function DataListShell({ children, className, variant = 'page' }: DataListShellProps) {
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);

  const openPanel = useCallback((panel: ActivePanel) => setActivePanel(panel), []);
  const closePanel = useCallback(() => setActivePanel(null), []);
  const togglePanel = useCallback((panel: 'filter' | 'column') => {
    setActivePanel((current) => (current === panel ? null : panel));
  }, []);

  return (
    <DataListContext.Provider value={{ activePanel, variant, openPanel, closePanel, togglePanel }}>
      <div
        data-datalist-page={variant === 'page' ? '' : undefined}
        className={`relative flex h-full min-h-0 w-full min-w-0 flex-col gap-2 overflow-hidden ${className ?? ''}`}
      >
        {children}
      </div>
    </DataListContext.Provider>
  );
}
