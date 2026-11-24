import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { auditCopy } from './tools/local/auditCopy.ts';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    {
      name: 'pitch-dark-ui-copy',
      buildStart() {
        const file = resolve('src/shared/copy.ts');
        this.addWatchFile(file);
        auditCopy(readFileSync(file, 'utf8'));
      },
    },
    react(),
    tailwind(),
    devvit(),
  ],
});
