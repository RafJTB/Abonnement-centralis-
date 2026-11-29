/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

/**
 * CSP stricte, ajoutée seulement au build : en développement, le rechargement
 * à chaud de React a besoin d'un script en ligne.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig({
  // Chemin de base : surchargé par BASE_PATH pour GitHub Pages (/nom-du-depot/)
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), csp()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
