'use client';

import { useLayoutEffect } from 'react';
import { useThemeStore } from '@/stores/theme.store';
import { getPrimaryPalette } from '@/lib/theme-palette';

export function ThemeInjector() {
  const primaryColor = useThemeStore((s) => s.primaryColor);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const palette = getPrimaryPalette(primaryColor);

    Object.entries(palette).forEach(([shade, hex]) => {
      root.style.setProperty(`--color-primary-${shade}`, hex);
    });
  }, [primaryColor]);

  return null;
}
