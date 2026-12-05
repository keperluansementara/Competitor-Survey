/**
 * Competitor-Survey — Backend Google Apps Script
 * API: doPost (simpan survei/feedback) & doGet?action=results (baca hasil)
 *   -> Google Sheets (Tab "Report Hasil Survei") + Google Drive (Foto & TTD)
 *
 * Deploy pertama: Deploy > New deployment > Web app (Execute as: Me | Who has access: Anyone)
 *   lalu salin URL /exec ke GAS_URL di src/config.js.
 * Update kode: Deploy > Manage deployments > Edit > Version: New version (URL tetap sama).
 */

// ============================================================================
// KONFIGURASI
// ============================================================================
var SPREADSHEET_ID = '1Yec9EwJnY87aoqbo84-2STHJIymFUtQ6Nxg7u-e93LA'; // Spreadsheet "Competitor-Survey"
var SHEET_NAME = 'Report Hasil Survei';
// Daftar nama surveyor untuk dropdown form (diisi admin di Sheets; tanpa redeploy)
var SURVEYOR_SHEET = 'Surveyor';
var SURVEYOR_HEADERS = ['Nama Surveyor', 'Workplace', 'Aktif'];
var DRIVE_FOLDER_ID = '';           // Kosongkan: folder "Competitor-Survey Uploads" dibuat otomatis
var TIMEZONE = 'Asia/Jakarta';

// HARUS sama urutan & isinya dengan PRODUCTS[].key di src/config.js
var PRODUCTS = [
  'TICTAC 1000 PERBALL',
  'SUKRO OVEN 1000 PERBALL',
  'ROMA MALKIST 1000 ALL SATUAN KARTON',
  'ASTOR SINGLE 1000 PERKARTON',
  'FRENCH FRIES 2000 PERKARTON',
  'TARO 2000 PERKARTON',
  'TEH RIO 1000 PERKARTON',
  'TEH GELAS 1000 PERKARTON',
  'ALE-ALE 1000 PERKARTON',
  'LA VONTEA 1000 PERKARTON',
  'SEMESTA TEH 1000 PEKARTON',
  'BONTEH MATCHA RTS 2000 PERKARTON',
  'BENG-BENG DRINK RTS 2000 PERKARTON',
  'SUKRO 1000 PERBALL',
  'POTABEE 2000 PERKARTON',
  'OLALA 1000 PERKARTON'
];

// Nama produk lama → nama baru. Survei yang masih tertahan di Outbox HP (dikirim dengan nama lama)
// tetap masuk ke kolom yang benar.
var LEGACY_PRODUCT_KEYS = {
  'TICTAC PERBALL': 'TICTAC 1000 PERBALL',
  'SUKRO OVEN PERBALL': 'SUKRO OVEN 1000 PERBALL',
  'ASTOR SINGLE PERKARTON': 'ASTOR SINGLE 1000 PERKARTON',
  'TEH RIO PERKARTON': 'TEH RIO 1000 PERKARTON',
  'TEH GELAS PERKARTON': 'TEH GELAS 1000 PERKARTON',
  'ALE-ALE PERKARTON': 'ALE-ALE 1000 PERKARTON',
  'LA VONTEA PERKARTON': 'LA VONTEA 1000 PERKARTON',
  'BONTEH MATCHA PERKARTON': 'BONTEH MATCHA RTS 2000 PERKARTON',
  'BENG-BENG DRINK PERKARTON': 'BENG-BENG DRINK RTS 2000 PERKARTON',
  'SUKRO PERBALL': 'SUKRO 1000 PERBALL',
  'POTABEE PERKARTON': 'POTABEE 2000 PERKARTON',
  'OLALA PERKARTON': 'OLALA 1000 PERKARTON'
};

// Header Tab "Report Hasil Survei" — urutannya = urutan rowData di doPost()
// A s/d AG = struktur asli spreadsheet; AH s/d AP = kolom tambahan untuk fitur inti
var HEADERS = [
  'Tgl Survei',            // A
  'Nama Surveyor',         // B
  'Region',                // C
  'Workplace',             // D
  'ID Pelanngan',          // E (ejaan mengikuti header asli)
  'Nama Pelanggan',        // F
  'Channel',               // G
  'Alamat',                // H
  'Kecamatan',             // I
  'Kelurahan',             // J
  'Latitude',              // K
  'Longitude',             // L
  'Lat Awal (Master)',     // M
  'Long Awal (Master)',    // N
  'Lat Akhir (Aktual)',    // O
  'Long Akhir (Aktual)',   // P
  'Jarak Validasi'         // Q
]
  .concat(PRODUCTS)        // R s/d AG (16 kolom produk, isi "QtyBall/Ctn/QtyPack/Rtg/Harga")
  .concat([
    'Status Lokasi',                 // AH
    'Alasan Lokasi',                 // AI
    'Akurasi GPS (m)',               // AJ
    'Keterangan Promosi Kompetitor', // AK
    'Catatan',                       // AL
    'Foto Bukti',                    // AM
    'TTD',                           // AN
    'Timestamp Server',              // AO
    'Submission ID'                  // AP (anti-duplikat saat sync offline)
  ]);
var ORIGINAL_COLS = 33; // A s/d AG — header asli tidak ditimpa oleh setupSheet()
var PRODUCT_START = HEADERS.indexOf(PRODUCTS[0]); // index kolom R (0-based)

// Batas keamanan input
var ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png'];
var MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // per file, setelah decode Base64
var MAX_TEXT_LENGTH = 2000;

// ============================================================================
// ENDPOINTS
// ============================================================================
function doGet(e) {
  try {
    var action = e && e.parameter ? e.parameter.action : '';
    if (action === 'results') return jsonOut_({ status: 'success', data: readResults_(), settings: readSettings_() });
    if (action === 'settings') return jsonOut_({ status: 'success', settings: readSettings_() });
    if (action === 'surveyors') return jsonOut_({ status: 'success', data: readSurveyors_() });
    return jsonOut_({ status: 'success', message: 'Competitor-Survey API aktif' });
  } catch (err) {
    return errorOut_(err);
  }
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (data.type === 'feedback') return withLock_(function () { return saveFeedback_(data); });
    if (String(data.type || '').indexOf('admin_') === 0) return handleAdmin_(data);

    var invalid = validateSubmission_(data);
    if (invalid) return jsonOut_({ status: 'error', message: invalid });

    var sheet = getSheet_();
    // Anti-duplikat: payload Outbox yang dikirim ulang tidak ditulis dua kali
    if (isDuplicate_(sheet, data.submissionId)) return duplicateOut_();

    // Upload ke Drive DI LUAR lock (langkah paling lambat) agar submit bersamaan tidak saling antre/timeout
    var fileBase = sanitize_(data.idPelanggan + '_' + data.namaPelanggan) + '_' +
      Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd_HHmmss');
    var foto = saveBase64ToDrive_(data.foto, 'FOTO_' + fileBase);
    var ttd = saveBase64ToDrive_(data.ttd, 'TTD_' + fileBase);

    return withLock_(function () {
      // Cek ulang di dalam lock: dua kiriman identik bisa lolos cek pertama secara bersamaan
      if (isDuplicate_(sheet, data.submissionId)) {
        trashQuietly_(foto.file);
        trashQuietly_(ttd.file);
        return duplicateOut_();
      }
      sheet.appendRow(buildRow_(data, foto.url, ttd.url));
      return jsonOut_({ status: 'success', message: 'Data tersimpan', row: sheet.getLastRow() });
    });
  } catch (err) {
    return errorOut_(err);
  }
}

/** Susun 1 baris — urutan PERSIS sama dengan HEADERS / kolom Tab "Report Hasil Survei". */
function buildRow_(data, fotoUrl, ttdUrl) {
  var items = normalizeKeys_(data.items || {});
  return [
    text_(data.tglSurvei),                // A Tgl Survei
    text_(data.surveyor),                 // B Nama Surveyor
    text_(data.region),                   // C Region
    text_(data.workplace),                // D Workplace
    "'" + String(data.idPelanggan),       // E ID Pelanngan (dipaksa teks)
    text_(data.namaPelanggan),            // F Nama Pelanggan
    text_(data.channel),                  // G Channel
    text_(data.alamat),                   // H Alamat
    text_(data.kecamatan),                // I Kecamatan
    text_(data.kelurahan),                // J Kelurahan
    num_(data.latMaster),                 // K Latitude (koordinat master)
    num_(data.longMaster),                // L Longitude (koordinat master)
    num_(data.latMaster),                 // M Lat Awal (Master)
    num_(data.longMaster),                // N Long Awal (Master)
    num_(data.latAktual),                 // O Lat Akhir (Aktual)
    num_(data.longAktual),                // P Long Akhir (Aktual)
    num_(data.jarakMeter)                 // Q Jarak Validasi (meter, Haversine)
  ]
    .concat(PRODUCTS.map(function (p) {   // R s/d AG "Qty/Harga per unit", mis. 10/100.000
      return formatItem_(items[normalizeKey_(p)]);
    }))
    .concat([
      text_(data.statusLokasi),           // AH Status Lokasi
      text_(data.alasanLokasi),           // AI Alasan Lokasi
      num_(data.akurasiGps),              // AJ Akurasi GPS
      text_(data.promosi),                // AK Keterangan Promosi Kompetitor
      text_(data.catatan),                // AL Catatan
      fotoUrl,                            // AM Foto Bukti
      ttdUrl,                             // AN TTD
      Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss'), // AO Timestamp Server
      text_(data.submissionId)            // AP Submission ID
    ]);
}

/** Validasi minimum payload survei. Mengembalikan pesan error, atau '' jika valid. */
function validateSubmission_(data) {
  var required = ['submissionId', 'idPelanggan', 'namaPelanggan', 'surveyor', 'tglSurvei'];
  for (var i = 0; i < required.length; i++) {
    if (!data[required[i]] || !String(data[required[i]]).trim()) return 'Field wajib kosong: ' + required[i];
  }
  if (!isFiniteNum_(data.latAktual) || !isFiniteNum_(data.longAktual)) return 'Koordinat aktual tidak valid';
  if (!data.foto || !data.ttd) return 'Foto dan TTD wajib ada';
  var items = data.items || {};
  for (var k in items) {
    var it = items[k] || {};
    if (!isBlankOrNonNegative_(it.qty) || !isBlankOrNonNegative_(it.pack) || !isBlankOrNonNegative_(it.harga)) {
      return 'Qty/Harga tidak valid untuk ' + k;
    }
  }
  return '';
}

// ============================================================================
// ADMINISTRATOR (superuser): edit & hapus hasil survei
// ----------------------------------------------------------------------------
// Diamankan dengan Kunci Admin di Script Properties (Project Settings > Script Properties:
// ADMIN_KEY = <kunci rahasia>). Kunci TIDAK ada di kode frontend; PIN di browser bukan pengamanan.
// Tanpa ADMIN_KEY semua aksi admin ditolak. 5x salah kunci → terkunci 15 menit.
// Hapus = baris dipindah ke Tab "Arsip Hapus" (bisa dikembalikan manual). Semua aksi dicatat di "Log Admin".
// ============================================================================
var ARCHIVE_SHEET = 'Arsip Hapus';
var ADMIN_LOG_SHEET = 'Log Admin';
var ADMIN_MAX_FAILS = 5;
var ADMIN_LOCK_SECONDS = 15 * 60;
// Field yang boleh diedit admin → nama kolom. Identitas toko, koordinat, foto & TTD tidak bisa diedit.
var ADMIN_EDITABLE = {
  surveyor: 'Nama Surveyor',
  statusLokasi: 'Status Lokasi',
  alasanLokasi: 'Alasan Lokasi',
  promosi: 'Keterangan Promosi Kompetitor',
  catatan: 'Catatan'
};
var STATUS_LOKASI_VALUES = ['VALID', 'DI LUAR RADIUS'];

// ---- Pengaturan aplikasi (Script Properties), diubah admin dari tab Kelola Data ----
// Batas Qty anomali: isian Qty Ball/Ctn atau Pack/Rtg di ATAS angka ini ditandai ANOMALI di laporan.
var ANOMALY_QTY_PROP = 'ANOMALY_QTY_MAX';
var ANOMALY_QTY_DEFAULT = 10000;
var ANOMALY_QTY_LIMIT = 100000000;
// Salinan batas di Tab "Pengaturan" (B2) — dipakai rumus kolom "Keterangan Anomali Qty" & warna penanda
// di Tab "Report Hasil Survei". Sumber utama tetap Script Properties; tab ini disinkronkan saat admin menyimpan.
var SETTINGS_SHEET = 'Pengaturan';

function syncSettingsSheet_(qtyMax) {
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SETTINGS_SHEET);
    sheet.getRange(1, 1, 1, 3).setValues([['Pengaturan', 'Nilai', 'Keterangan']]).setFontWeight('bold');
    sheet.getRange(2, 1).setValue('Batas Qty Anomali');
    sheet.getRange(2, 3).setValue('Qty Ball/Ctn atau Pack/Rtg DI ATAS angka ini ditandai anomali. Diubah otomatis dari aplikasi (Kelola Data > BATAS QTY); jangan diubah manual.');
  }
  sheet.getRange(2, 2).setValue(qtyMax);
}

function readSettings_() {
  var raw = PropertiesService.getScriptProperties().getProperty(ANOMALY_QTY_PROP);
  var n = Number(raw);
  return { anomalyQtyMax: raw && isFinite(n) && n >= 1 ? Math.floor(n) : ANOMALY_QTY_DEFAULT };
}

/** '' jika valid; selain itu pesan kesalahan. */
function validateSettings_(s) {
  var n = Number(s && s.anomalyQtyMax);
  if (!isFinite(n) || n !== Math.floor(n) || n < 1 || n > ANOMALY_QTY_LIMIT) {
    return 'Batas Qty anomali harus bilangan bulat 1 – ' + ANOMALY_QTY_LIMIT;
  }
  return '';
}

function saveSettings_(s, alasan) {
  var invalid = validateSettings_(s);
  if (invalid) return jsonOut_({ status: 'error', message: invalid });
  var before = readSettings_().anomalyQtyMax;
  var after = Number(s.anomalyQtyMax);
  PropertiesService.getScriptProperties().setProperty(ANOMALY_QTY_PROP, String(after));
  syncSettingsSheet_(after);
  adminLogSheet_().appendRow([now_(), 'PENGATURAN', '-', '-', '-',
    text_('Batas Qty anomali: "' + before + '" → "' + after + '"'), text_(alasan)]);
  return jsonOut_({ status: 'success', message: 'Pengaturan tersimpan', settings: readSettings_() });
}

function handleAdmin_(data) {
  var denied = checkAdminKey_(data.adminKey);
  if (denied) return jsonOut_({ status: 'error', message: denied, auth: false });
  if (data.type === 'admin_check') return jsonOut_({ status: 'success', message: 'Kunci admin valid' });
  if (data.type === 'admin_archive') return jsonOut_({ status: 'success', data: readArchive_() });
  if (data.type === 'admin_settings') return withLock_(function () { return saveSettings_(data.settings || {}, data.alasan); });
  if (data.type === 'admin_restore') return withLock_(function () { return restoreFromArchive_(data.ref || {}); });
  if (data.type !== 'admin_update' && data.type !== 'admin_delete') {
    return jsonOut_({ status: 'error', message: 'Aksi admin tidak dikenal' });
  }
  return withLock_(function () {
    var sheet = getSheet_();
    var row = locateRow_(sheet, data.ref || {});
    if (!row.ok) return jsonOut_({ status: 'error', message: row.message });
    var before = sheet.getRange(row.index, 1, 1, HEADERS.length).getValues()[0];
    if (data.type === 'admin_delete') {
      archiveRow_(before, data.alasan);
      sheet.deleteRow(row.index);
      logAdmin_('HAPUS', before, null, data.alasan);
      return jsonOut_({ status: 'success', message: 'Data dipindah ke Tab "' + ARCHIVE_SHEET + '"' });
    }
    var invalid = validateAdminChanges_(data.changes || {});
    if (invalid) return jsonOut_({ status: 'error', message: invalid });
    var cells = adminCellChanges_(data.changes);
    // Tulis per sel: menulis ulang satu baris penuh bisa mengubah teks produk "10/5/100.000" menjadi tanggal
    cells.forEach(function (c) { sheet.getRange(row.index, c.col + 1).setValue(c.value); });
    logAdmin_('EDIT', before, cells, data.alasan);
    return jsonOut_({ status: 'success', message: 'Perubahan tersimpan' });
  });
}

/** '' jika kunci benar; selain itu pesan penolakan. */
function checkAdminKey_(key) {
  var expected = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!expected) return 'Kunci Admin belum diatur di Apps Script (Script Properties: ADMIN_KEY)';
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('admin_fails') || 0);
  if (fails >= ADMIN_MAX_FAILS) return 'Terlalu banyak percobaan salah. Coba lagi 15 menit lagi.';
  if (!key || !safeEqual_(String(key), expected)) {
    cache.put('admin_fails', String(fails + 1), ADMIN_LOCK_SECONDS);
    return 'Kunci Admin salah';
  }
  return '';
}

/** Perbandingan panjang-tetap (via SHA-256) agar waktu respons tidak membocorkan isi kunci. */
function safeEqual_(a, b) {
  var h = function (s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8); };
  var x = h(a);
  var y = h(b);
  var diff = 0;
  for (var i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/**
 * Cari baris yang dimaksud: lewat Submission ID bila ada; bila tidak (data impor), lewat nomor baris
 * yang dicek ulang ID Pelanggan & Tgl Survei-nya — agar baris yang sudah bergeser tidak salah diubah.
 */
function locateRow_(sheet, ref) {
  var lastRow = sheet.getLastRow();
  if (ref.submissionId) {
    var found = lastRow < 2 ? null : sheet.getRange(2, HEADERS.length, lastRow - 1, 1)
      .createTextFinder(String(ref.submissionId)).matchEntireCell(true).findNext();
    return found ? { ok: true, index: found.getRow() } : { ok: false, message: 'Data tidak ditemukan (mungkin sudah dihapus). Muat ulang data.' };
  }
  var index = Number(ref.row);
  if (!(index >= 2 && index <= lastRow)) return { ok: false, message: 'Baris tidak valid. Muat ulang data.' };
  var vals = sheet.getRange(index, 1, 1, HEADERS.length).getValues()[0];
  var sameId = String(vals[HEADERS.indexOf('ID Pelanngan')]).trim() === String(ref.idPelanggan || '').trim();
  var sameTime = fmtCell_(vals[HEADERS.indexOf('Tgl Survei')]) === String(ref.tglSurvei || '');
  return sameId && sameTime ? { ok: true, index: index }
    : { ok: false, message: 'Data di sheet sudah berubah. Muat ulang data lalu coba lagi.' };
}

function validateAdminChanges_(changes) {
  if (changes.statusLokasi !== undefined && STATUS_LOKASI_VALUES.indexOf(changes.statusLokasi) === -1) {
    return 'Status Lokasi tidak valid';
  }
  if (changes.surveyor !== undefined && !String(changes.surveyor).trim()) return 'Nama Surveyor wajib diisi';
  var items = changes.items || {};
  for (var k in items) {
    if (PRODUCTS.indexOf(normalizeKey_(k)) === -1) return 'Produk tidak dikenal: ' + k;
    var it = items[k] || {};
    if (!isBlankOrNonNegative_(it.qty) || !isBlankOrNonNegative_(it.pack) || !isBlankOrNonNegative_(it.harga)) {
      return 'Qty/Harga tidak valid untuk ' + k;
    }
  }
  return '';
}

/** Sel yang diubah: [{col (0-based), value}] — hanya field di ADMIN_EDITABLE & kolom produk. */
function adminCellChanges_(changes) {
  var cells = [];
  Object.keys(ADMIN_EDITABLE).forEach(function (f) {
    if (changes[f] !== undefined) cells.push({ col: HEADERS.indexOf(ADMIN_EDITABLE[f]), value: text_(changes[f]) });
  });
  var items = normalizeKeys_(changes.items || {});
  PRODUCTS.forEach(function (p, i) {
    if (items[p] !== undefined) cells.push({ col: PRODUCT_START + i, value: formatItem_(items[p]) });
  });
  return cells;
}

function archiveRow_(row, alasan) {
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName(ARCHIVE_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(ARCHIVE_SHEET);
    sheet.getRange(1, 1, 1, HEADERS.length + 2).setValues([HEADERS.concat(['Dihapus Pada', 'Alasan Hapus'])]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  sheet.appendRow(forceTextCells_(row).concat([now_(), text_(alasan)]));
}

/**
 * Siapkan baris hasil getValues() untuk appendRow (arsip / pulihkan):
 * - ID & sel produk dipaksa teks (tanpa apostrof Sheets bisa mengubahnya jadi angka/tanggal);
 * - kolom waktu (Date) ditulis lagi sebagai "yyyy-MM-dd HH:mm:ss", sama seperti saat survei masuk,
 *   agar tampilannya tidak berubah jadi format bawaan (mis. 11/30/2026).
 */
function forceTextCells_(row) {
  var dateCols = [HEADERS.indexOf('Tgl Survei'), HEADERS.indexOf('Timestamp Server')];
  return row.map(function (v, i) {
    if (dateCols.indexOf(i) !== -1) return fmtCell_(v);
    var isText = i === HEADERS.indexOf('ID Pelanngan') || (i >= PRODUCT_START && i < PRODUCT_START + PRODUCTS.length);
    return isText && v !== '' ? "'" + String(v).replace(/^'/, '') : v;
  });
}

/** Isi Tab "Arsip Hapus" → [{...hasil survei, archiveRow, dihapusPada, alasanHapus}]. */
function readArchive_() {
  var sheet = openSpreadsheet_().getSheetByName(ARCHIVE_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length + 2).getValues();
  return values.map(function (r, i) {
    var o = rowToResult_(r.slice(0, HEADERS.length), null);
    o.archiveRow = i + 2;
    o.dihapusPada = fmtCell_(r[HEADERS.length]);
    o.alasanHapus = r[HEADERS.length + 1];
    return o;
  }).filter(function (o) { return o.idPelanggan !== '' || o.namaPelanggan !== ''; });
}

/** Kembalikan 1 baris dari "Arsip Hapus" ke "Report Hasil Survei" (dicek ulang ID & waktu agar tidak salah baris). */
function restoreFromArchive_(ref) {
  var archive = openSpreadsheet_().getSheetByName(ARCHIVE_SHEET);
  var index = Number(ref.archiveRow);
  if (!archive || !(index >= 2 && index <= archive.getLastRow())) {
    return jsonOut_({ status: 'error', message: 'Data arsip tidak ditemukan. Muat ulang arsip.' });
  }
  var row = archive.getRange(index, 1, 1, HEADERS.length).getValues()[0];
  var sameId = String(row[HEADERS.indexOf('ID Pelanngan')]).trim() === String(ref.idPelanggan || '').trim();
  var sameTime = fmtCell_(row[HEADERS.indexOf('Tgl Survei')]) === String(ref.tglSurvei || '');
  if (!sameId || !sameTime) return jsonOut_({ status: 'error', message: 'Arsip sudah berubah. Muat ulang arsip lalu coba lagi.' });
  var sheet = getSheet_();
  var subId = row[HEADERS.indexOf('Submission ID')];
  if (subId && isDuplicate_(sheet, subId)) {
    return jsonOut_({ status: 'error', message: 'Data ini sudah ada di Report Hasil Survei.' });
  }
  sheet.appendRow(forceTextCells_(row));
  archive.deleteRow(index);
  logAdmin_('PULIHKAN', row, null, ref.alasan);
  return jsonOut_({ status: 'success', message: 'Data dikembalikan ke Report Hasil Survei' });
}

/** cells: null untuk HAPUS, atau [{col, value}] untuk EDIT. */
function adminLogSheet_() {
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName(ADMIN_LOG_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(ADMIN_LOG_SHEET);
    sheet.getRange(1, 1, 1, 7).setValues([['Waktu', 'Aksi', 'ID Pelanggan', 'Nama Pelanggan', 'Submission ID', 'Perubahan', 'Alasan']]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function logAdmin_(aksi, before, cells, alasan) {
  var sheet = adminLogSheet_();
  var col = function (name) { return HEADERS.indexOf(name); };
  var diff = [];
  (cells || []).forEach(function (c) {
    var a = fmtCell_(before[c.col]);
    var b = String(c.value).replace(/^'/, '');
    if (a !== b) diff.push(HEADERS[c.col] + ': "' + a + '" → "' + b + '"');
  });
  sheet.appendRow([now_(), aksi, "'" + String(before[col('ID Pelanngan')]), text_(before[col('Nama Pelanggan')]),
    text_(before[col('Submission ID')]), text_(diff.join('\n') || '-'), text_(alasan)]);
}

function fmtCell_(v) {
  return v instanceof Date ? Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd HH:mm:ss') : String(v);
}

function now_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

// ============================================================================
// SETUP (jalankan sekali manual dari editor untuk membuat header & otorisasi)
// ============================================================================
function setupSheet() {
  var sheet = getSheet_();
  Logger.log('Sheet siap: ' + sheet.getName() + ' (' + sheet.getMaxColumns() + ' kolom)');
  var ss = openSpreadsheet_();
  if (!ss.getSheetByName(SURVEYOR_SHEET)) {
    var s = ss.insertSheet(SURVEYOR_SHEET);
    s.getRange(1, 1, 1, SURVEYOR_HEADERS.length).setValues([SURVEYOR_HEADERS]).setFontWeight('bold');
    s.setFrozenRows(1);
    Logger.log('Tab "' + SURVEYOR_SHEET + '" dibuat — isi nama surveyor di sana');
  }
  Logger.log('Folder upload: ' + getUploadFolder_().getUrl()); // memicu izin Drive
}

// ============================================================================
// HELPERS
// ============================================================================
function openSpreadsheet_() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function getSheet_() {
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getMaxColumns() < HEADERS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), HEADERS.length - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (!sheet.getRange(1, ORIGINAL_COLS + 1).getValue()) {
    // Lengkapi header kolom tambahan (AH dst.) tanpa menimpa header asli A–AG
    sheet.getRange(1, ORIGINAL_COLS + 1, 1, HEADERS.length - ORIGINAL_COLS)
      .setValues([HEADERS.slice(ORIGINAL_COLS)]).setFontWeight('bold');
  }
  return sheet;
}

/** Baca Tab "Report Hasil Survei" → array objek untuk Gallery, List Toko Sukses & Dashboard. */
function readResults_() {
  var sheet = getSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  return values
    .map(function (r, i) { return rowToResult_(r, i + 2); }) // nomor baris sheet, untuk edit/hapus admin
    .filter(function (o) { return o.idPelanggan !== '' || o.namaPelanggan !== ''; });
}

/** 1 baris sheet (urutan HEADERS) → objek hasil survei. Dipakai Tab Report & Tab Arsip Hapus. */
function rowToResult_(r, rowNumber) {
  var col = function (name) { return HEADERS.indexOf(name); };
  var fmt = function (v) {
    return v instanceof Date ? Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd HH:mm:ss') : v;
  };
  var items = {};
  PRODUCTS.forEach(function (p, i) { items[p] = parseItem_(r[PRODUCT_START + i]); }); // kolom R dst.
  return {
    tglSurvei: fmt(r[col('Tgl Survei')]),
    surveyor: r[col('Nama Surveyor')],
    region: r[col('Region')],
    workplace: r[col('Workplace')],
    idPelanggan: String(r[col('ID Pelanngan')]),
    namaPelanggan: r[col('Nama Pelanggan')],
    channel: r[col('Channel')],
    alamat: r[col('Alamat')],
    kecamatan: r[col('Kecamatan')],
    kelurahan: r[col('Kelurahan')],
    latMaster: r[col('Lat Awal (Master)')],
    longMaster: r[col('Long Awal (Master)')],
    latAktual: r[col('Lat Akhir (Aktual)')],
    longAktual: r[col('Long Akhir (Aktual)')],
    jarakMeter: r[col('Jarak Validasi')],
    items: items,
    statusLokasi: r[col('Status Lokasi')],
    alasanLokasi: r[col('Alasan Lokasi')],
    akurasiGps: r[col('Akurasi GPS (m)')],
    promosi: r[col('Keterangan Promosi Kompetitor')],
    catatan: r[col('Catatan')],
    foto: r[col('Foto Bukti')],
    ttd: r[col('TTD')],
    timestamp: fmt(r[col('Timestamp Server')]),
    submissionId: r[col('Submission ID')],
    row: rowNumber
  };
}

/** Tab "Surveyor" → [{nama, workplace}] untuk dropdown. Tab belum ada → [] (form memakai input teks). */
function readSurveyors_() {
  var sheet = openSpreadsheet_().getSheetByName(SURVEYOR_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return parseSurveyorRows_(sheet.getRange(2, 1, sheet.getLastRow() - 1, SURVEYOR_HEADERS.length).getValues());
}

/** Baris [Nama, Workplace, Aktif] → daftar unik. Kolom Aktif kosong = aktif; "TIDAK"/"N"/"NO"/FALSE = nonaktif. */
function parseSurveyorRows_(rows) {
  var seen = {};
  var out = [];
  rows.forEach(function (r) {
    var nama = String(r[0] || '').replace(/\s+/g, ' ').trim();
    var workplace = String(r[1] || '').trim();
    var aktif = String(r[2] === false ? 'FALSE' : r[2] || '').trim().toUpperCase();
    if (!nama || ['TIDAK', 'N', 'NO', 'FALSE', '0'].indexOf(aktif) > -1) return;
    var key = nama.toUpperCase() + '|' + workplace.toUpperCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push({ nama: nama, workplace: workplace });
  });
  return out;
}

function saveFeedback_(data) {
  if (!data.pesan || !String(data.pesan).trim()) return jsonOut_({ status: 'error', message: 'Pesan feedback kosong' });
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName('Feedback') || ss.insertSheet('Feedback');
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Timestamp Server', 'Waktu', 'Nama', 'Role', 'Kategori', 'Pesan']);
    sheet.getRange(1, 1, 1, 6).setFontWeight('bold');
  }
  sheet.appendRow([
    Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
    text_(data.waktu), text_(data.nama), text_(data.role), text_(data.kategori), text_(data.pesan)
  ]);
  return jsonOut_({ status: 'success', message: 'Feedback tersimpan' });
}

function getUploadFolder_() {
  if (DRIVE_FOLDER_ID) return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('UPLOAD_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* folder terhapus, buat ulang */ }
  }
  var folder = DriveApp.createFolder('Competitor-Survey Uploads');
  props.setProperty('UPLOAD_FOLDER_ID', folder.getId());
  return folder;
}

function isDuplicate_(sheet, submissionId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var col = HEADERS.length; // kolom Submission ID = kolom terakhir
  var found = sheet.getRange(2, col, lastRow - 1, 1)
    .createTextFinder(String(submissionId)).matchEntireCell(true).findNext();
  return !!found;
}

/**
 * Simpan gambar Base64 ke Drive. Hanya JPEG/PNG ≤ MAX_UPLOAD_BYTES yang diterima, karena file dibagikan
 * "anyone with link" — tanpa batasan ini endpoint publik bisa dipakai menyebar file sembarang.
 */
function saveBase64ToDrive_(dataUrl, name) {
  var m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) throw new Error('Format gambar tidak valid');
  var mime = m[1].toLowerCase();
  if (ALLOWED_IMAGE_TYPES.indexOf(mime) === -1) throw new Error('Tipe file tidak diizinkan: ' + mime);
  var bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error('Ukuran gambar melebihi batas');
  var blob = Utilities.newBlob(bytes, mime, name + (mime === 'image/png' ? '.png' : '.jpg'));
  var file = getUploadFolder_().createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    // Kebijakan domain Workspace bisa melarang sharing publik — file tetap tersimpan
  }
  return { url: file.getUrl(), file: file };
}

function trashQuietly_(file) {
  try { if (file) file.setTrashed(true); } catch (e) { /* abaikan */ }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// Sel produk: "Qty Ball/Ctn / Qty Pack/Rtg / Harga per Ball/Ctn"
// mis. {qty:10, pack:5, harga:100000} ditulis "10/5/100.000".
// Diawali apostrof agar Sheets tidak mengubahnya menjadi tanggal.
function formatItem_(it) {
  if (!it) return '';
  var has = function (v) { return v !== '' && v !== null && v !== undefined; };
  if (!has(it.qty) && !has(it.pack) && !has(it.harga)) return '';
  var harga = has(it.harga) ? String(Math.round(Number(it.harga))).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '-';
  return "'" + (has(it.qty) ? Number(it.qty) : 0) + '/' + (has(it.pack) ? Number(it.pack) : 0) + '/' + harga;
}

function parseItem_(v) {
  if (v === '' || v === null || v === undefined) return { qty: '', pack: '', harga: '' };
  if (typeof v === 'number') return { qty: '', pack: '', harga: v }; // data lama: hanya harga
  var parts = String(v).split('/');
  var num = function (s) {
    var d = String(s || '').replace(/[^\d]/g, '');
    return d === '' ? '' : Number(d);
  };
  if (parts.length >= 3) return { qty: num(parts[0]), pack: num(parts[1]), harga: num(parts[2]) };
  // data lama "qty/harga" (sebelum ada Qty Pack/Rtg)
  return { qty: num(parts[0]), pack: '', harga: parts.length > 1 ? num(parts[1]) : '' };
}

// Normalisasi nama produk (huruf besar + spasi tunggal) agar tahan beda spasi/kapital
function normalizeKey_(k) {
  return String(k).toUpperCase().replace(/\s+/g, ' ').trim();
}
function normalizeKeys_(obj) {
  var out = {};
  Object.keys(obj).forEach(function (k) {
    var key = normalizeKey_(k);
    var target = LEGACY_PRODUCT_KEYS[key] || key;
    if (target === key || !(target in out)) out[target] = obj[k]; // nama baru menang atas alias lama
  });
  return out;
}

function sanitize_(s) {
  return String(s || '').replace(/[^\w\-]+/g, '_').substring(0, 80);
}

/**
 * Nilai teks dari pengguna → aman untuk sel Sheets. Teks diawali = + - @ diberi apostrof agar tidak
 * dieksekusi sebagai formula (formula injection, mis. =IMPORTXML ke server luar). Panjang dibatasi.
 */
function text_(v) {
  if (v === null || v === undefined) return '';
  var s = String(v).substring(0, MAX_TEXT_LENGTH);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function num_(v) {
  return isFiniteNum_(v) ? Number(v) : '';
}

function isFiniteNum_(v) {
  return v !== '' && v !== null && v !== undefined && isFinite(Number(v));
}

function isBlankOrNonNegative_(v) {
  return v === '' || v === null || v === undefined || (isFiniteNum_(v) && Number(v) >= 0);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function errorOut_(err) {
  return jsonOut_({ status: 'error', message: String(err && err.message ? err.message : err) });
}

function duplicateOut_() {
  return jsonOut_({ status: 'success', message: 'Sudah tersimpan sebelumnya', duplicate: true });
}
