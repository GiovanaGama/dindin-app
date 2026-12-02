import { defineConfig } from 'vitest/config';

// Testes das regras de negócio puras (ciclo de fatura, dia útil, maior resto).
// Ficam fora do Vite principal para não subir o Worker a cada teste.
export default defineConfig({
  test: {
    include: ['shared/**/*.test.ts', 'worker/**/*.test.ts'],
    environment: 'node',
  },
});
