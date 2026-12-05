// Menguji logika murni gas/Code.gs di Node (layanan Google di-stub).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { PRODUCTS as FRONTEND_PRODUCTS } from '../src/config';

const code = readFileSync(fileURLToPath(new URL('../gas/Code.gs', import.meta.url)), 'utf8');
const gas = {
  Utilities: { formatDate: () => '2026-10-28 10:00:00' },
  ContentService: { createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }), MimeType: { JSON: 'json' } },
};
vm.createContext(gas);
vm.runInContext(code, gas);

const validPayload = () => ({
  submissionId: 'sub-1',
  tglSurvei: '2026-10-28 10:00:00',
  surveyor: 'Uyo',
  idPelanggan: '0008-08-000008961',
  namaPelanggan: 'CV. NEKASTI',
  latMaster: -6.17394,
  longMaster: 106.6664572,
  latAktual: -6.1741,
  longAktual: 106.6666,
  jarakMeter: 30,
  akurasiGps: 8,
  statusLokasi: 'VALID',
  items: { 'TICTAC 1000 PERBALL': { qty: 10, pack: 5, harga: 100000 }, 'OLALA 1000 PERKARTON': { qty: 0, pack: '', harga: 55000 } },
  foto: 'data:image/jpeg;base64,AAAA',
  ttd: 'data:image/png;base64,AAAA',
});

describe('kontrak frontend ↔ Code.gs', () => {
  it('daftar & urutan produk sama persis dengan src/config.js', () => {
    expect([...gas.PRODUCTS]).toEqual(FRONTEND_PRODUCTS.map((p) => p.key));
  });
  it('kolom produk dimulai di R dan header berjumlah 42 (A–AP)', () => {
    expect(gas.PRODUCT_START).toBe(17);
    expect(gas.HEADERS).toHaveLength(42);
  });
});

describe('formatItem_ / parseItem_', () => {
  it('menulis "qtyBallCtn/qtyPackRtg/harga" sebagai teks dan membacanya kembali', () => {
    expect(gas.formatItem_({ qty: 10, pack: 5, harga: 100000 })).toBe("'10/5/100.000");
    expect(gas.formatItem_({ qty: 10, harga: 100000 })).toBe("'10/0/100.000"); // payload Outbox lama tanpa pack
    expect(gas.formatItem_({ qty: '', pack: 3, harga: '' })).toBe("'0/3/-");
    expect(gas.formatItem_({ qty: '', pack: '', harga: '' })).toBe('');
    expect({ ...gas.parseItem_('10/5/100.000') }).toEqual({ qty: 10, pack: 5, harga: 100000 });
    expect({ ...gas.parseItem_('0/3/-') }).toEqual({ qty: 0, pack: 3, harga: '' });
  });
  it('tetap membaca format lama', () => {
    expect({ ...gas.parseItem_('10/100.000') }).toEqual({ qty: 10, pack: '', harga: 100000 });
    expect({ ...gas.parseItem_('5/-') }).toEqual({ qty: 5, pack: '', harga: '' });
    expect({ ...gas.parseItem_(42000) }).toEqual({ qty: '', pack: '', harga: 42000 }); // harga saja
  });
});

describe('text_ (formula injection)', () => {
  it('menetralkan teks yang diawali karakter formula', () => {
    expect(gas.text_('=IMPORTXML("http://x","//a")')).toBe(`'=IMPORTXML("http://x","//a")`);
    expect(gas.text_('+62812')).toBe("'+62812");
    expect(gas.text_('Toko Biasa')).toBe('Toko Biasa');
    expect(gas.text_(null)).toBe('');
    expect(gas.text_('x'.repeat(5000))).toHaveLength(2000);
  });
});

describe('validateSubmission_', () => {
  it('menerima payload valid', () => {
    expect(gas.validateSubmission_(validPayload())).toBe('');
  });
  it('menolak field wajib kosong, koordinat & qty tidak valid', () => {
    expect(gas.validateSubmission_({ ...validPayload(), idPelanggan: '' })).toMatch(/idPelanggan/);
    expect(gas.validateSubmission_({ ...validPayload(), latAktual: 'abc' })).toMatch(/Koordinat/);
    expect(gas.validateSubmission_({ ...validPayload(), foto: '' })).toMatch(/Foto/);
    expect(gas.validateSubmission_({ ...validPayload(), items: { 'TICTAC PERBALL': { qty: -1, harga: 1 } } })).toMatch(/tidak valid/);
    expect(gas.validateSubmission_({ ...validPayload(), items: { 'TICTAC PERBALL': { qty: 1, pack: 'x', harga: 1 } } })).toMatch(/tidak valid/);
  });
});

describe('parseSurveyorRows_', () => {
  it('membuang baris kosong, nonaktif & duplikat; merapikan spasi', () => {
    const rows = [
      ['Uyo', 'DEPO TANGERANG UTARA', 'YA'],
      ['  uyo ', 'DEPO TANGERANG UTARA', ''], // duplikat (beda huruf/spasi)
      ['Budi  Santoso', '', ''],            // tanpa depo → semua depo
      ['Andi', 'DEPO SERANG', 'TIDAK'],      // nonaktif
      ['Rina', 'DEPO SERANG', false],        // checkbox tidak dicentang
      ['', 'DEPO SERANG', 'YA'],
    ];
    expect(JSON.parse(JSON.stringify(gas.parseSurveyorRows_(rows)))).toEqual([
      { nama: 'Uyo', workplace: 'DEPO TANGERANG UTARA' },
      { nama: 'Budi Santoso', workplace: '' },
    ]);
  });
});

describe('buildRow_', () => {
  it('menghasilkan 42 kolom dengan posisi data yang benar', () => {
    const row = gas.buildRow_(validPayload(), 'FOTO_URL', 'TTD_URL');
    const col = (name) => row[gas.HEADERS.indexOf(name)];
    expect(row).toHaveLength(42);
    expect(col('ID Pelanngan')).toBe("'0008-08-000008961");
    expect(col('TICTAC 1000 PERBALL')).toBe("'10/5/100.000");
    expect(col('OLALA 1000 PERKARTON')).toBe("'0/0/55.000");
    expect(col('SUKRO 1000 PERBALL')).toBe('');
    expect(col('Lat Akhir (Aktual)')).toBe(-6.1741);
    expect(col('Foto Bukti')).toBe('FOTO_URL');
    expect(col('Submission ID')).toBe('sub-1');
  });
  it('survei Outbox lama (nama produk lama) tetap masuk kolom yang benar', () => {
    const items = { 'TICTAC PERBALL': { qty: 3, harga: 48000 }, 'sukro  perball': { qty: 2, pack: 1, harga: '' } };
    const row = gas.buildRow_({ ...validPayload(), items }, '', '');
    const col = (name) => row[gas.HEADERS.indexOf(name)];
    expect(col('TICTAC 1000 PERBALL')).toBe("'3/0/48.000");
    expect(col('SUKRO 1000 PERBALL')).toBe("'2/1/-");
  });
  it('setiap alias lama menunjuk ke produk yang ada', () => {
    Object.values(gas.LEGACY_PRODUCT_KEYS).forEach((k) => expect(gas.PRODUCTS).toContain(k));
  });
});

describe('administrator: kunci admin', () => {
  const props = {};
  const cache = {};
  gas.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) };
  gas.CacheService = { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => (cache[k] = v) }) };
  gas.Utilities.DigestAlgorithm = { SHA_256: 'sha256' };
  gas.Utilities.Charset = { UTF_8: 'utf8' };
  gas.Utilities.computeDigest = (_a, s) => [...Buffer.from(String(s))].concat(new Array(32).fill(0)).slice(0, 32);

  it('menolak semua aksi bila ADMIN_KEY belum diatur', () => {
    expect(gas.checkAdminKey_('apa saja')).toMatch(/belum diatur/);
  });
  it('menerima kunci benar, menolak kunci salah, terkunci setelah 5x salah', () => {
    props.ADMIN_KEY = 'rahasia-uji';
    expect(gas.checkAdminKey_('rahasia-uji')).toBe('');
    expect(gas.checkAdminKey_('salah')).toMatch(/salah/);
    expect(gas.checkAdminKey_('')).toMatch(/salah/);
    for (let i = 0; i < 3; i++) gas.checkAdminKey_('salah');
    expect(gas.checkAdminKey_('rahasia-uji')).toMatch(/Terlalu banyak/);
  });
});

describe('administrator: edit', () => {
  it('hanya field yang diizinkan & kolom produk yang ditulis (produk tetap teks)', () => {
    const cells = JSON.parse(JSON.stringify(gas.adminCellChanges_({
      catatan: '=HYPERLINK("x")', statusLokasi: 'VALID', items: { 'TICTAC 1000 PERBALL': { qty: 2, pack: 1, harga: 50000 } },
      idPelanggan: 'X', foto: 'y', // tidak boleh diedit → diabaikan
    })));
    const byName = Object.fromEntries(cells.map((c) => [gas.HEADERS[c.col], c.value]));
    expect(byName).toEqual({ Catatan: `'=HYPERLINK("x")`, 'Status Lokasi': 'VALID', 'TICTAC 1000 PERBALL': "'2/1/50.000" });
  });
  it('validasi perubahan', () => {
    expect(gas.validateAdminChanges_({ statusLokasi: 'VALID', surveyor: 'Uyo' })).toBe('');
    expect(gas.validateAdminChanges_({ statusLokasi: 'NGAWUR' })).toMatch(/Status Lokasi/);
    expect(gas.validateAdminChanges_({ surveyor: '  ' })).toMatch(/Surveyor/);
    expect(gas.validateAdminChanges_({ items: { 'PRODUK ASING': { qty: 1 } } })).toMatch(/tidak dikenal/);
    expect(gas.validateAdminChanges_({ items: { 'TICTAC 1000 PERBALL': { qty: -1 } } })).toMatch(/tidak valid/);
  });
  it('locateRow_ tanpa Submission ID mencocokkan ulang ID & waktu (baris bergeser → ditolak)', () => {
    const row = new Array(42).fill('');
    row[gas.HEADERS.indexOf('ID Pelanngan')] = '0024-13-000002907';
    row[gas.HEADERS.indexOf('Tgl Survei')] = '2026-11-27 10:00:00';
    const sheet = { getLastRow: () => 10, getRange: () => ({ getValues: () => [row] }) };
    const ref = { row: 5, idPelanggan: '0024-13-000002907', tglSurvei: '2026-11-27 10:00:00' };
    expect(gas.locateRow_(sheet, ref)).toEqual({ ok: true, index: 5 });
    expect(gas.locateRow_(sheet, { ...ref, idPelanggan: 'lain' }).ok).toBe(false);
    expect(gas.locateRow_(sheet, { ...ref, row: 99 }).ok).toBe(false);
  });
});

describe('administrator: arsip & pulihkan', () => {
  it('forceTextCells_ menjaga ID & sel produk tetap teks (tanpa apostrof ganda)', () => {
    const row = gas.buildRow_(validPayload(), 'F', 'T').map((v) => (typeof v === 'string' ? v.replace(/^'/, '') : v));
    const out = gas.forceTextCells_(row);
    expect(out[gas.HEADERS.indexOf('ID Pelanngan')]).toBe("'0008-08-000008961");
    expect(out[gas.HEADERS.indexOf('TICTAC 1000 PERBALL')]).toBe("'10/5/100.000");
    expect(out[gas.HEADERS.indexOf('SUKRO 1000 PERBALL')]).toBe('');
    expect(gas.forceTextCells_(out)[gas.HEADERS.indexOf('ID Pelanngan')]).toBe("'0008-08-000008961");
  });
  it('forceTextCells_ menulis kolom waktu (Date) sebagai "yyyy-MM-dd HH:mm:ss" agar formatnya tidak berubah', () => {
    const row = new Array(42).fill('');
    row[gas.HEADERS.indexOf('Tgl Survei')] = vm.runInContext('new Date(2026, 10, 30, 11, 14, 51)', gas); // Date milik konteks Code.gs
    row[gas.HEADERS.indexOf('Timestamp Server')] = '2026-11-30 14:36:46';
    const out = gas.forceTextCells_(row);
    expect(out[gas.HEADERS.indexOf('Tgl Survei')]).toBe('2026-10-28 10:00:00'); // stub formatDate
    expect(out[gas.HEADERS.indexOf('Timestamp Server')]).toBe('2026-11-30 14:36:46');
  });
  it('rowToResult_ membaca baris (Report maupun Arsip) dengan nomor baris', () => {
    const row = gas.buildRow_(validPayload(), 'F', 'T').map((v) => (typeof v === 'string' ? v.replace(/^'/, '') : v));
    const o = gas.rowToResult_(row, 7);
    expect(o.idPelanggan).toBe('0008-08-000008961');
    expect(o.row).toBe(7);
    expect({ ...o.items['TICTAC 1000 PERBALL'] }).toEqual({ qty: 10, pack: 5, harga: 100000 });
  });
});

describe('pengaturan batas Qty anomali', () => {
  const props = {};
  const withProps = (fn) => () => {
    const orig = gas.PropertiesService;
    gas.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) };
    try { fn(); } finally { gas.PropertiesService = orig; }
  };
  it('default 10.000 bila belum diatur atau isinya rusak', withProps(() => {
    expect(gas.readSettings_().anomalyQtyMax).toBe(10000);
    props.ANOMALY_QTY_MAX = 'abc';
    expect(gas.readSettings_().anomalyQtyMax).toBe(10000);
    props.ANOMALY_QTY_MAX = '5000';
    expect(gas.readSettings_().anomalyQtyMax).toBe(5000);
  }));
  it('hanya menerima bilangan bulat 1 – 100 juta', () => {
    expect(gas.validateSettings_({ anomalyQtyMax: 10000 })).toBe('');
    expect(gas.validateSettings_({ anomalyQtyMax: 0 })).not.toBe('');
    expect(gas.validateSettings_({ anomalyQtyMax: 1.5 })).not.toBe('');
    expect(gas.validateSettings_({ anomalyQtyMax: 'x' })).not.toBe('');
    expect(gas.validateSettings_({})).not.toBe('');
  });
});

describe('sinkron batas ke Tab Pengaturan', () => {
  it('menyimpan ke Script Properties lalu menulis B2 di Tab Pengaturan', () => {
    const props = {};
    const writes = [];
    const sheet = { getRange: (r, c) => ({ setValue: (v) => writes.push([r, c, v]), setValues: () => ({ setFontWeight: () => {} }) }) };
    const orig = { P: gas.PropertiesService, open: gas.openSpreadsheet_, log: gas.adminLogSheet_ };
    gas.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) };
    gas.openSpreadsheet_ = () => ({ getSheetByName: (n) => (n === 'Pengaturan' ? sheet : null) });
    gas.adminLogSheet_ = () => ({ appendRow: () => {} });
    try {
      const res = gas.saveSettings_({ anomalyQtyMax: 5000 }, 'tes');
      expect(res.status).toBe('success');
      expect(props.ANOMALY_QTY_MAX).toBe('5000');
      expect(writes).toContainEqual([2, 2, 5000]);
    } finally {
      gas.PropertiesService = orig.P; gas.openSpreadsheet_ = orig.open; gas.adminLogSheet_ = orig.log;
    }
  });
});
