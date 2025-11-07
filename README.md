# GuruKelas PWA (offline-first)

PWA + TWA untuk guru: absensi, nilai, RPP, rekap. Offline-first dengan IndexedDB (Dexie), Workbox, dan antrean sinkronisasi (outbox + Background Sync).

## Jalankan

```
npm install
npm run dev
```

Build PWA:

```
npm run build
npm run preview
```

Konfigurasi API optionally via env:

```
VITE_API_BASE=https://api.example.com
```

## Struktur

- `src/db/db.ts`: skema Dexie sesuai rancangan (students, attendanceSessions, attendanceRows, grades, plans, outbox)
- `src/sync/outbox.ts`: enqueue + processOutbox dengan retry sederhana
- `src/sw.ts`: service worker Workbox: precache, SWR untuk dokumen/assets, CacheFirst `/api/master`, Background Sync untuk `/api/write/*`
- `src/features/*`: halaman untuk Absen, Nilai, RPP, Rekap
- `public/manifest.webmanifest`: manifest PWA
- `public/.well-known/assetlinks.json`: untuk TWA (isi fingerprint sesuai APK)

## Catatan

- Ikon pada manifest menggunakan data URL placeholder; ganti dengan PNG maskable 192/512.
- Outbox mengirim ke endpoint `/api/write/*`; sesuaikan backend dan header otentikasi (JWT) di `src/api/client.ts`.
- Tanda tangan orang tua tersedia sebagai komponen `src/components/SignaturePad.tsx` (simpan blob di penyimpanan sendiri atau kirim via `/api/upload`).

