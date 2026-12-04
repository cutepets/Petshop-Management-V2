'use client'

import { useLayoutEffect } from 'react'
import { useThemeStore } from '@/stores/theme.store'
import { getPrimaryPalette, THEME_STORAGE_KEY } from '@/lib/theme-palette'

function getStoredPrimaryColor() {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    const primaryColor = stored ? JSON.parse(stored)?.state?.primaryColor : null
    return typeof primaryColor === 'string' ? primaryColor : null
  } catch {
    return null
  }
}

export function ThemeInjector() {
  const primaryColor = useThemeStore((s) => s.primaryColor)

  useLayoutEffect(() => {
    const root = document.documentElement
    const palette = getPrimaryPalette(getStoredPrimaryColor() ?? primaryColor)

    Object.entries(palette).forEach(([shade, hex]) => {
      root.style.setProperty(`--color-primary-${shade}`, hex)
    })
  }, [primaryColor])

  return null
}
