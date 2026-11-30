/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * CSP stricte, ajoutée seulement au build : en développement, le rechargement
 * à chaud de React a besoin d'un script en ligne.
 */
const CSP = [
  "default-src 'self'",
  // wasm-unsafe-eval : le moteur de lecture des tickets (WebAssembly), servi par l'appli elle-même
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://www.googleapis.com https://oauth2.googleapis.com https://api.anthropic.com https://generativelanguage.googleapis.com",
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
  plugins: [
    react(),
    csp(),
    VitePWA({
      // L'utilisateur choisit quand recharger (toast « Mettre à jour ») : jamais de saisie perdue.
      registerType: 'prompt',
      injectRegister: null, // enregistrement fait dans le code (pas de script en ligne : CSP)
      includeAssets: ['theme-init.js', 'icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: './',
        name: 'Abonnements',
        short_name: 'Abonnements',
        description: 'Tous tes abonnements au même endroit : ce que tu paies vraiment chaque mois.',
        lang: 'fr',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b0d1c',
        theme_color: '#0b0d1c',
        categories: ['finance', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Ajouter un abonnement', short_name: 'Ajouter', url: './#/ajouter', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Polices non latines et grandes icônes (utiles seulement à l'installation) : pas de précache
        globIgnores: [
          '**/inter-cyrillic*', '**/inter-greek*', '**/inter-vietnamese*', '**/inter-latin-ext*',
          'icons/icon-512.png', 'icons/maskable-512.png',
          // Moteur de lecture des tickets (~5 Mo) : téléchargé au premier scan seulement, puis gardé hors ligne
          'tesseract/**',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/tesseract/'),
            handler: 'CacheFirst',
            options: { cacheName: 'tesseract', expiration: { maxEntries: 10 } },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
