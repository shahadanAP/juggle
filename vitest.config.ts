import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: [
      'src/**/__tests__/**/*.test.{ts,tsx}',
      'tests/**/*.test.{ts,tsx}',
      'seed/**/*.test.ts',
      'api/**/__tests__/**/*.test.ts',
      'extension/__tests__/**/*.test.ts',
    ],
    setupFiles: ['./vitest.setup.ts'],
  },
})
