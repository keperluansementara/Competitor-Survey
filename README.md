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

## Administrator (Kelola Data)

Akun dengan `superuser: true` di `PINS` (saat ini `admin-shp`) mendapat tab **Kelola Data** untuk mengedit dan menghapus hasil survei.

- Edit dan hapus dicek di server dengan **Kunci Admin**, terpisah dari PIN. PIN hanya membatasi menu di browser.
- Atur kuncinya sekali di Apps Script: **Project Settings → Script Properties → Add property**, `ADMIN_KEY` = kunci rahasia. Tanpa properti ini semua aksi admin ditolak.
- Salah kunci 5 kali → aksi admin terkunci 15 menit.
- Yang bisa diedit: Nama Surveyor, Status Lokasi, Alasan Lokasi, Promosi, Catatan, dan Qty/Harga produk. Identitas toko, koordinat, foto, dan TTD tidak bisa diedit.
- Hapus = baris dipindah ke Tab **Arsip Hapus**. Untuk mengembalikan: Kelola Data → **ARSIP HAPUS** → **Pulihkan**. Setiap edit/hapus/pulihkan dicatat di Tab **Log Admin**.
- Filter: status (Valid / Luar Radius / Tanpa Status) dan **ID GANDA**, yang menampilkan ID Pelanggan yang disurvei lebih dari sekali, dikelompokkan per ID.
- Filter **ANOMALI** (juga ada di Data Gallery dan List Toko Sukses): isian produk yang janggal, yaitu Qty Ball/Ctn atau Pack/Rtg ≥ 1.000 (biasanya harga yang diketik di kolom Qty), atau harga di atas 5× / di bawah 1/5 harga acuan. Harga acuan adalah median harga produk itu dari semua hasil (minimal 20 sampel). Di modal Edit, kotak yang janggal ditandai merah dan tandanya hilang begitu angkanya dibetulkan.
