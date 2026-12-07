export const THEME_STORAGE_KEY = 'petshop-theme-storage';
export const DEFAULT_PRIMARY_COLOR = '#196d43';

const ENTERPRISE_FOREST_PALETTE = {
  50: '#f2f9f5',
  100: '#e0f2e7',
  200: '#c0e4cf',
  300: '#8ecba8',
  400: '#4fa879',
  500: '#1f8552',
  600: '#196d43',
  700: '#145836',
  800: '#11462c',
  900: '#0d3723',
} as const;

export const PRIMARY_PALETTES = {
  '#196d43': ENTERPRISE_FOREST_PALETTE,
  // Legacy default alias -> resolves to calm Enterprise Forest Emerald
  '#10b981': ENTERPRISE_FOREST_PALETTE,
  '#2563eb': {
    50: '#f0f6ff',
    100: '#dceafe',
    200: '#bfd7fe',
    300: '#93bbfd',
    400: '#5b94f6',
    500: '#3070e3',
    600: '#2558c4',
    700: '#1d469e',
    800: '#1a3a7f',
    900: '#172e62',
  },
  // Legacy blue alias
  '#3b82f6': {
    50: '#f0f6ff',
    100: '#dceafe',
    200: '#bfd7fe',
    300: '#93bbfd',
    400: '#5b94f6',
    500: '#3070e3',
    600: '#2558c4',
    700: '#1d469e',
    800: '#1a3a7f',
    900: '#172e62',
  },
  '#0f766e': {
    50: '#f0f9f8',
    100: '#d7f0ed',
    200: '#b0e0db',
    300: '#7dc7c0',
    400: '#47a69e',
    500: '#1d857d',
    600: '#0f766e',
    700: '#115e59',
    800: '#134e4a',
    900: '#113c3a',
  },
  '#06b6d4': {
    50: '#f0f9fa',
    100: '#d7f0f4',
    200: '#b0e0e9',
    300: '#7dc8d6',
    400: '#44a8bb',
    500: '#18889e',
    600: '#127084',
    700: '#125b6b',
    800: '#144b58',
    900: '#143d48',
  },
  '#8b5cf6': {
    50: '#f5f4ff',
    100: '#eae7fe',
    200: '#d6d0fc',
    300: '#b7abf8',
    400: '#9280ef',
    500: '#7059df',
    600: '#5d44c7',
    700: '#4d37a8',
    800: '#402f87',
    900: '#34276b',
  },
  '#ec4899': {
    50: '#fdf2f7',
    100: '#fbe4ef',
    200: '#f7c9df',
    300: '#eea0c5',
    400: '#df6ea5',
    500: '#c74584',
    600: '#ad326e',
    700: '#8f2759',
    800: '#75234a',
    900: '#601f3e',
  },
  '#f97316': {
    50: '#fff7f0',
    100: '#ffebd9',
    200: '#fcd4b1',
    300: '#f5b37c',
    400: '#e58b45',
    500: '#cf6b1e',
    600: '#b45714',
    700: '#924512',
    800: '#763814',
    900: '#602e13',
  },
  '#ef4444': {
    50: '#fef3f2',
    100: '#fde3e1',
    200: '#facac6',
    300: '#f4a39d',
    400: '#e67168',
    500: '#d1433a',
    600: '#b8322a',
    700: '#972821',
    800: '#7b241f',
    900: '#65211d',
  },
  '#eab308': {
    50: '#fefbf0',
    100: '#fcf3d2',
    200: '#f7e4a1',
    300: '#eccd68',
    400: '#d9b036',
    500: '#be9117',
    600: '#9d7411',
    700: '#7e5a10',
    800: '#674812',
    900: '#553c13',
  },
} as const;

export type PrimaryColor = keyof typeof PRIMARY_PALETTES;

export function normalizePrimaryColor(color?: string | null): PrimaryColor {
  if (!color || color === '#10b981') return DEFAULT_PRIMARY_COLOR;
  if (color === '#3b82f6') return '#2563eb';
  if (color in PRIMARY_PALETTES) return color as PrimaryColor;
  return DEFAULT_PRIMARY_COLOR;
}

export function getPrimaryPalette(primaryColor: string) {
  const normalized = normalizePrimaryColor(primaryColor);
  return PRIMARY_PALETTES[normalized] ?? PRIMARY_PALETTES[DEFAULT_PRIMARY_COLOR];
}

export const THEME_BOOTSTRAP_SCRIPT = `(() => {
  try {
    const stored = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})
    const rawColor = stored ? JSON.parse(stored)?.state?.primaryColor : ''
    const primaryColor = rawColor === '#10b981' ? ${JSON.stringify(DEFAULT_PRIMARY_COLOR)} : rawColor
    const palettes = ${JSON.stringify(PRIMARY_PALETTES)}
    const palette = palettes[primaryColor] || palettes[${JSON.stringify(DEFAULT_PRIMARY_COLOR)}]
    const root = document.documentElement

    Object.entries(palette).forEach(([shade, color]) => {
      root.style.setProperty('--color-primary-' + shade, color)
    })
  } catch {
    // Keep the CSS fallback palette if local state is malformed.
  }
})()`;
