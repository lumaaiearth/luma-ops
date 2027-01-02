import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',      // neue Version aktiviert sich automatisch
      injectRegister: 'auto',
      manifest: false,                 // vorhandenes public/manifest.json weiternutzen
      workbox: {
        navigateFallback: '/index.html',  // SPA-Routen auch offline
        // Der Pflanzplaner (public/pflanzplaner/) ist eine eigene Seite und läuft
        // in einem iframe mit „?eingebettet“. Ohne die zwei Zeilen hält der
        // Service Worker den Aufruf für eine SPA-Route und liefert die App
        // selbst in den Rahmen: statt des Planers erschien das Dashboard.
        navigateFallbackDenylist: [/^\/pflanzplaner\//],
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^eingebettet$/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // LoD2-Patches + Sonnen-Heatmaps (~13 MB) NICHT vorab laden — sie werden
        // nur in den Projektgebieten gebraucht und würden sonst bei jedem Deploy
        // das Mobilfunk-Volumen kosten. Stattdessen unten: Laden bei Bedarf.
        globIgnores: ['**/lod2/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // LoD2-Dachmodelle & Sonnen-Heatmaps: erst bei Nutzung laden,
            // danach offline verfügbar halten
            urlPattern: ({ url }) => url.pathname.startsWith('/lod2/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'luma-lod2',
              expiration: { maxEntries: 40, maxAgeSeconds: 90 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Supabase-Daten (GET /rest) → offline letzter Stand
            urlPattern: ({ url }) => url.hostname.endsWith('supabase.co') && url.pathname.startsWith('/rest/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'luma-supabase-data',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Eigene Orthomosaik-Kacheln (K13) — eigener Cache, damit tausende
            // Kacheln nicht die Fotos verdrängen. Vorab gefüllt von
            // „Offline vorhalten“ (src/lib/offlineKacheln.js, gleicher Name).
            urlPattern: ({ url }) => url.hostname.endsWith('supabase.co') && url.pathname.startsWith('/storage/v1/object/public/drone-tiles/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'luma-ortho-kacheln',
              expiration: { maxEntries: 12000, maxAgeSeconds: 120 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Supabase Storage (Fotos/Dateien)
            urlPattern: ({ url }) => url.hostname.endsWith('supabase.co') && url.pathname.startsWith('/storage/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'luma-supabase-storage',
              expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Amtliche Luftbilder und Karten (GDI Berlin, LGB, basemap.de). Fielen
            // vorher durch die Regel unten — offline gab es kein Berliner Luftbild.
            urlPattern: ({ url }) => /(^|\.)(gdi\.berlin\.de|geobasis-bb\.de|geodatenzentrum\.de)$/.test(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'luma-kacheln-amtlich',
              expiration: { maxEntries: 12000, maxAgeSeconds: 120 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Kartenkacheln (Satellit/OSM) für die zuletzt besuchten Bereiche
            urlPattern: ({ url }) => /tile|arcgisonline|openstreetmap|basemaps/.test(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'luma-map-tiles',
              expiration: { maxEntries: 600, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
})
