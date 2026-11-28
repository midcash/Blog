import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// Astro 7 configuration:
// - `@astrojs/react` enables React interactive islands (InkEntrance, DynamicIsland).
// - `@tailwindcss/vite` integrates Tailwind CSS v4 directly into Vite's build pipeline
//   without needing a legacy PostCSS config or @astrojs/tailwind adapter.
export default defineConfig({
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
});
