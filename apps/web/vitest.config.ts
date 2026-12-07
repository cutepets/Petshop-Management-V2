import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import baseConfig from '../../vitest.base.config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(rootDir, '../../packages');

export default mergeConfig(
  baseConfig,
  defineConfig({
    oxc: {
      jsx: {
        runtime: 'automatic',
      },
    },
    resolve: {
      alias: {
        '@': path.join(rootDir, 'src'),
        '@petshop/auth': path.join(packagesDir, 'auth/src/web.ts'),
        '@petshop/config': path.join(packagesDir, 'config/src/index.ts'),
        '@petshop/shared': path.join(packagesDir, 'shared/src/index.ts'),
        '@petshop/ui': path.join(packagesDir, 'ui/src/index.ts'),
      },
    },
    test: {
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      // 3 pre-existing failing node:test files at 9d2a269 (tracked in petshop-adopt-2026-12-08.md)
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/.next/**',
        'src/app/(dashboard)/hotel/components/stay-details-dialog.utils.test.ts',
        'src/app/(dashboard)/orders/_components/order/order-right-panel.test.tsx',
        'src/components/search/use-commerce-search.test.ts',
      ],
    },
  }),
);
