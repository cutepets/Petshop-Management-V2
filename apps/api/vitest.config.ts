import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import nestConfig from '../../vitest.nest.config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(rootDir, '../../packages');

export default mergeConfig(
  nestConfig,
  defineConfig({
    resolve: {
      alias: {
        '@petshop/auth': path.join(packagesDir, 'auth/src/index.ts'),
        '@petshop/config': path.join(packagesDir, 'config/src/index.ts'),
        '@petshop/database': path.join(packagesDir, 'database/src/index.ts'),
        '@petshop/queue': path.join(packagesDir, 'queue/src/index.ts'),
        '@petshop/shared': path.join(packagesDir, 'shared/src/index.ts'),
      },
    },
    test: {
      include: ['src/**/*.spec.ts'],
    },
  }),
);
