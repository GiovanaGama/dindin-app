import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

// O plugin da Cloudflare roda o Worker (API + webhooks) junto com o Vite no `npm run dev`,
// usando os mesmos bindings (D1) que o deploy usa.
export default defineConfig({
  plugins: [react(), cloudflare()],
});
