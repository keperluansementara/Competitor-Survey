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
- Filter **ANOMALI** (juga ada di Data Gallery dan List Toko Sukses): isian produk yang janggal, yaitu Qty Ball/Ctn atau Pack/Rtg di atas batas Qty (default 10.000; diubah admin lewat tombol **BATAS QTY** di Kelola Data, disimpan di Script Properties `ANOMALY_QTY_MAX` dan berlaku untuk semua user). Harga tidak ikut dinilai di laporan. Di modal Edit, kotak yang janggal ditandai merah dan tandanya hilang begitu angkanya dibetulkan.

## Form survei: pencegahan salah input

- Setiap produk hanya punya **satu kotak jumlah**. Satuan default-nya **Ball/Karton**, dan **Pack/Rtg** hanya dipilih bila toko tidak mengambil per Ball/Karton. Data tetap disimpan ke kolom Qty Ball/Ctn atau Qty Pack/Rtg seperti sebelumnya.
- Angka harga eceran di nama produk (mis. "Teh Rio 1000") ditampilkan sebagai label terpisah ("eceran Rp 1.000"), supaya tidak ikut diketik.
- Peringatan muncul langsung bila jumlah ≥ 1.000 (kemungkinan harga diketik di kolom jumlah). Harga tidak diperiksa.
- Sebelum kirim, muncul ringkasan "Periksa sebelum kirim". Bila ada angka tidak biasa, surveyor harus mencentang konfirmasi dulu.

## Kolom penanda di Tab "Report Hasil Survei"

Kolom-kolom berikut berisi rumus (ARRAYFORMULA di baris 1), sehingga otomatis terisi untuk baris baru. Jangan ketik apa pun di bawahnya.
- **AQ "Keterangan List Survei"**: cocok/tidak dengan Tab "Data".
- **AR "Keterangan ID Ganda"**: `ID ganda (Nx)` bila ID Pelanggan muncul lebih dari sekali. Sel ID Pelanggan (E) ikut diwarnai kuning.
- **AS "Keterangan Anomali Qty"**: produk yang Qty Ball/Ctn atau Pack/Rtg-nya di atas batas, mis. `TEH RIO 1000 PERKARTON: Qty 19800`. Sel produknya ikut diwarnai merah muda.
- Batas Qty dibaca dari **Tab "Pengaturan" sel B2**. Nilai ini ditulis otomatis oleh Code.gs setiap admin mengubah BATAS QTY di Kelola Data, jadi jangan diubah manual.
