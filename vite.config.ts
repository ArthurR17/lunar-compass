import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths so the built site works from any folder (e.g. GitHub Pages).
  base: './',
  build: { target: 'es2022' },
  server: { port: Number(process.env.PORT) || 5173 },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
