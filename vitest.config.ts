import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'web/**/*.test.ts'],
    testTimeout: 30000,
    // perfil e pesos fixos para os testes (não dependem do seu config/profile.json / config/jobs.json)
    env: { JHA_CONFIG_DIR: 'server/__fixtures__/config' },
  },
})
