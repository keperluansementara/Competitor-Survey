// ============================================================================
// KONFIGURASI PROJECT (Competitor-Survey)
// ============================================================================
export const APP_NAME = 'Competitor-Survey';
export const APP_TAGLINE = 'by SHP';
export const APP_VERSION = '1.0.0';
export const DEVELOPER = 'Suryo Hadi Prakoso';

export const CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTYVBH5CNoUuUfDOMYvJLjk2koCO3CFPcc7nPjDdc-VnLBWbI0yykTAYy1tgLwWiUSXl64SIvUAG5rE/pub?output=csv';

// URL Web App hasil Deploy Code.gs. Bisa juga diisi lewat env VITE_GAS_URL saat build.
export const GAS_URL =
  import.meta.env.VITE_GAS_URL ||
  'https://script.google.com/macros/s/AKfycbyuNaMJuwaa_6wlhqkl-CwzAFQbRF7hofGnKNwRFUr7GjgVlG08sx6FE7ymGfxucVTcGQ/exec';
export const GAS_READY = !GAS_URL.includes('GANTI_DENGAN');

// PIN akses → role + region. Ganti sebelum dipakai di lapangan.
// - PIN ditulis huruf kecil (saat login tidak peka huruf besar/kecil & spasi di ujung diabaikan).
// - `region` harus sama dengan kolom "Region" di master (huruf besar/kecil bebas); data otomatis terfilter.
// - `region: ''` = semua region (muncul pilihan Region di aplikasi).
// - Beberapa region sekaligus: tulis sebagai daftar, mis. region: ['PS JABAR1', 'PS JABAR2']
//   (muncul pilihan Region yang dibatasi ke daftar itu).
// - Region baru: tambahkan mis. '1234-jabar': { role: 'surveyor', region: 'JABAR' }.
// - `superuser: true` = Administrator: mendapat tab "Kelola Data" (edit & hapus hasil survei).
//   Aksi edit/hapus tetap meminta Kunci Admin yang dicek di server (Script Properties ADMIN_KEY).
// Catatan: PIN dicek di sisi browser — ini pembatas akses menu, bukan pengamanan data.
export const PINS = {
  'admin-shp': { role: 'admin', region: '', superuser: true },
  'user-jatakalbar': { role: 'surveyor', region: 'JATAKALBAR' },
  'admin-jatakalbar': { role: 'admin', region: 'JATAKALBAR' },
  'user-jabobeka': { role: 'surveyor', region: 'JABOBEKA' },
  'admin-jabobeka': { role: 'admin', region: 'JABOBEKA' },
  'user-jabar1': { role: 'surveyor', region: 'JABAR1' },
  'admin-jabar1': { role: 'admin', region: 'JABAR1' },
  'user-jabar2': { role: 'surveyor', region: 'JABAR2' },
  'admin-jabar2': { role: 'admin', region: 'JABAR2' },
  'user-ps': { role: 'surveyor', region: ['PS JABAR1', 'PS JABAR2', 'PS JABOBEKA', 'PS KALBAR'] },
  'admin-ps': { role: 'admin', region: ['PS JABAR1', 'PS JABAR2', 'PS JABOBEKA', 'PS KALBAR'] },
};

// Halaman yang boleh dibuka tiap role (urutan di sini tidak berpengaruh; urutan menu mengikuti sidebar).
// Kunci halaman: list, map, gallery, sukses, dashboard, about, feedback
// Menambah role baru: tambahkan PIN di PINS (mis. '5555-jatakalbar': { role: 'supervisor', region: 'JATAKALBAR' })
// lalu daftar halamannya di sini.
export const ROLE_ACCESS = {
  surveyor: ['list', 'map', 'sukses', 'about', 'feedback'],
  admin: ['list', 'map', 'gallery', 'sukses', 'dashboard', 'about', 'feedback'],
};

// Role yang boleh Export Data (.CSV) di List Toko Sukses. Role lain tidak melihat tombolnya.
export const EXPORT_ROLES = ['admin'];

// Versi sesi diturunkan dari PINS: mengganti PIN otomatis memaksa semua perangkat login ulang.
export const SESSION_VERSION = [...JSON.stringify(PINS)].reduce((h, ch) => ((h * 31 + ch.charCodeAt(0)) | 0), 7).toString(36);

export const MAX_DISTANCE_M = 100; // radius toleransi GPS (meter) terhadap koordinat master
export const PHOTO_MAX_SIZE = 1280; // sisi terpanjang foto (px) setelah dikompres
export const PHOTO_QUALITY = 0.7;

export const LS_KEYS = {
  outbox: 'cs_outbox_v1',
  master: 'cs_master_cache_v1',
  results: 'cs_results_cache_v1',
  settings: 'cs_settings_cache_v1',
  surveyor: 'cs_surveyor_name',
  done: 'cs_done_ids_v1',
  role: 'cs_role',
  depo: 'cs_depo',
  region: 'cs_region',
  surveyors: 'cs_surveyors_cache_v1',
};

// Nama kolom di Master CSV (alias untuk toleransi typo header, mis. "ID Pelanngan")
export const MASTER_COLS = {
  region: ['Region'],
  workplace: ['Workplace'],
  id: ['ID Pelanggan', 'ID Pelanngan'],
  nama: ['Nama Pelanggan'],
  channel: ['Channel'],
  alamat: ['Alamat'],
  kecamatan: ['Kecamatan'],
  kelurahan: ['Kelurahan'],
  lat: ['Latitude', 'Lat'],
  lng: ['Longitude', 'Long', 'Lng'],
};

// Daftar produk kompetitor — `key` HARUS sama dengan PRODUCTS di Code.gs.
// Urutan array = urutan kolom harga di Tab "Report Hasil Survei" (jangan diubah urutannya).
// `cat` = grouping di form survei & market share Dashboard. Boleh diganti / ditambah kategori baru
// (mis. 'Biskuit'); urutan grup mengikuti kemunculan pertama kategori di daftar ini.
// `refHarga` = harga acuan per Ball/Ctn (median hasil survei per 3 Des 2026). Form survei memberi peringatan bila
// harga > 5x atau < 1/5 dari angka ini. Ganti dengan harga resmi bila ada.
export const PRODUCTS = [
  { key: 'TICTAC 1000 PERBALL', label: 'TicTac 1000', unit: 'Ball', cat: 'Snack', refHarga: 49000 },
  { key: 'SUKRO OVEN 1000 PERBALL', label: 'Sukro Oven 1000', unit: 'Ball', cat: 'Snack', refHarga: 49000 },
  { key: 'ROMA MALKIST 1000 ALL SATUAN KARTON', label: 'Roma Malkist 1000 (All)', unit: 'Karton', cat: 'Snack', refHarga: 102000 },
  { key: 'ASTOR SINGLE 1000 PERKARTON', label: 'Astor Single 1000', unit: 'Karton', cat: 'Snack', refHarga: 132500 },
  { key: 'FRENCH FRIES 2000 PERKARTON', label: 'French Fries 2000', unit: 'Karton', cat: 'Snack', refHarga: 102000 },
  { key: 'TARO 2000 PERKARTON', label: 'Taro 2000', unit: 'Karton', cat: 'Snack', refHarga: 96500 },
  { key: 'TEH RIO 1000 PERKARTON', label: 'Teh Rio 1000', unit: 'Karton', cat: 'Minuman', refHarga: 19000 },
  { key: 'TEH GELAS 1000 PERKARTON', label: 'Teh Gelas 1000', unit: 'Karton', cat: 'Minuman', refHarga: 19000 },
  { key: 'ALE-ALE 1000 PERKARTON', label: 'Ale-Ale 1000', unit: 'Karton', cat: 'Minuman', refHarga: 19000 },
  { key: 'LA VONTEA 1000 PERKARTON', label: 'La Vontea 1000', unit: 'Karton', cat: 'Minuman', refHarga: 19000 },
  { key: 'SEMESTA TEH 1000 PEKARTON', label: 'Semesta Teh 1000', unit: 'Karton', cat: 'Minuman', refHarga: 19000 },
  { key: 'BONTEH MATCHA RTS 2000 PERKARTON', label: 'Bonteh Matcha RTS 2000', unit: 'Karton', cat: 'Minuman', refHarga: 152000 },
  { key: 'BENG-BENG DRINK RTS 2000 PERKARTON', label: 'Beng-Beng Drink RTS 2000', unit: 'Karton', cat: 'Minuman', refHarga: 160000 },
  { key: 'SUKRO 1000 PERBALL', label: 'Sukro 1000', unit: 'Ball', cat: 'Snack', refHarga: 49000 },
  { key: 'POTABEE 2000 PERKARTON', label: 'Potabee 2000', unit: 'Karton', cat: 'Snack', refHarga: 100000 },
  { key: 'OLALA 1000 PERKARTON', label: 'Olala 1000', unit: 'Karton', cat: 'Minuman', refHarga: 19000 },
];

export const PRODUCT_CATEGORIES = [...new Set(PRODUCTS.map((p) => p.cat))];
