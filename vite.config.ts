import { defineConfig } from 'vite';

// Relative asset paths, so the built site works from any sub-path (e.g. a GitHub Pages project page).
export default defineConfig({
  base: './',
});
