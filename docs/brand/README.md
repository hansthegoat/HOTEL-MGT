App icons

- `app-icon.svg`: the home-screen icon. A full-bleed maroon square (#8b1e2d) with the seal's cream two-building mark and "MCI" (no outer circle), the mark about 70% of the canvas. Source for `public/apple-touch-icon.png` (180), `public/icon-192.png`, `public/icon-512.png`; `public/favicon-32.png` uses the same drawing a little larger (scale 1.22).
- `app-icon-maskable.svg`: the same at scale 0.86 so the mark stays inside the maskable safe circle (`public/icon-maskable-512.png`).
- `public/favicon.svg` stays the round seal for browser tabs. `public/email-logo.png` is separate and unchanged.

To regenerate: open each SVG in headless Chrome at the target size (device metrics override) and capture a PNG. After changing them, bump the `?v=` on the icon links in `src/routes/__root.tsx` and `public/manifest.webmanifest`. iPhones keep the old icon until the app is removed and added to the Home Screen again.
