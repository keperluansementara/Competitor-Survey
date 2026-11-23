# Competitor-Survey

Aplikasi survei kompetitor (React + Vite) dengan backend Google Apps Script + Google Sheets.

## Development

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # vitest
npm run build
```

## Deploy

- **Frontend (Vercel):** otomatis. Push ke `main` → production (competitor-survey.vercel.app); push ke branch lain → preview URL.
- **Backend (`gas/Code.gs`):** manual. Tempel ke Extensions → Apps Script, lalu Deploy → Manage deployments → Edit → *New version* (URL tetap sama).

## Akun & Region

PIN diatur di `PINS` (`src/config.js`): setiap PIN punya `role` dan `region`.
Akun region (mis. `1234-jatakalbar`) hanya melihat outlet & hasil survei region-nya (kolom **Region** di master);
akun dengan `region: ''` (mis. `admin-shp`) melihat semua region dan mendapat pilihan Region.
Menambah region: isi outlet region baru di master, lalu tambahkan PIN-nya di `PINS`, commit & push.

Dokumentasi audit & roadmap ada di folder [`docs/`](docs/).
