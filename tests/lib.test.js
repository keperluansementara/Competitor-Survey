import { describe, expect, it } from 'vitest';
import {
  accountRegions, checkResultsAgainstList, csvSafe, outletKey, sameOutlet, driveThumb, findAccount, formatDistance, formatItem, gmapsValidationRoute, haversine, itemFilled, matchCustomer, matchStatus,
  outboxAfterSync, progressBy, sameRegion, surveyorsForDepo, toNum,
} from '../src/lib';
import { tilesFor } from '../src/components/ui';
import { sortByTime } from '../src/pages/resultFilters';
import { EXPORT_ROLES, PINS, ROLE_ACCESS } from '../src/config';

describe('konfigurasi role', () => {
  const PAGES = ['list', 'map', 'gallery', 'sukses', 'dashboard', 'about', 'feedback'];
  it('setiap role di PINS punya daftar halaman di ROLE_ACCESS', () => {
    Object.values(PINS).forEach(({ role }) => expect(ROLE_ACCESS[role], `role "${role}"`).toBeDefined());
  });
  it('hanya admin yang boleh export CSV', () => {
    expect(EXPORT_ROLES).toEqual(['admin']);
  });
  it('PIN ditulis huruf kecil tanpa spasi di ujung (agar bisa dicocokkan saat login)', () => {
    Object.keys(PINS).forEach((pin) => expect(pin, `PIN "${pin}"`).toBe(pin.trim().toLowerCase()));
  });
  it('setiap akun punya region (teks atau daftar teks; kosong = semua region)', () => {
    Object.entries(PINS).forEach(([pin, a]) => {
      const list = Array.isArray(a.region) ? a.region : [a.region];
      list.forEach((r) => expect(typeof r, `PIN "${pin}"`).toBe('string'));
    });
  });
  it('semua kunci halaman di ROLE_ACCESS valid (cegah salah ketik)', () => {
    Object.entries(ROLE_ACCESS).forEach(([role, pages]) =>
      pages.forEach((p) => expect(PAGES, `role "${role}" halaman "${p}"`).toContain(p))
    );
  });
});

describe('akun per region', () => {
  const pins = {
    '1234-jatakalbar': { role: 'surveyor', region: 'JATAKALBAR' },
    'admin-shp': { role: 'admin', region: '' },
  };
  it('findAccount tidak peka huruf besar/kecil & spasi', () => {
    expect(findAccount(pins, ' 1234-JATAKALBAR ')).toEqual({ role: 'surveyor', region: 'JATAKALBAR' });
    expect(findAccount(pins, 'Admin-SHP')).toEqual({ role: 'admin', region: '' });
    expect(findAccount(pins, '1234')).toBeNull();
    expect(findAccount(pins, '')).toBeNull();
  });
  it('sameRegion: region kosong = semua; perbandingan rapi', () => {
    expect(sameRegion('JATAKALBAR', ' jatakalbar')).toBe(true);
    expect(sameRegion('JATAKALBAR', 'JABAR')).toBe(false);
    expect(sameRegion('JATAKALBAR', undefined)).toBe(false);
    expect(sameRegion('', 'JABAR')).toBe(true);
  });
  it('akun beberapa region: hanya region di daftar', () => {
    const ps = ['PS JABAR1', 'ps kalbar '];
    expect(accountRegions(ps)).toEqual(['PS JABAR1', 'PS KALBAR']);
    expect(accountRegions('')).toBeNull();
    expect(accountRegions(['', ' '])).toBeNull();
    expect(sameRegion(ps, 'PS KALBAR')).toBe(true);
    expect(sameRegion(ps, 'JABAR1')).toBe(false);
  });
});

describe('surveyorsForDepo', () => {
  const list = [
    { nama: 'Uyo', workplace: 'DEPO A' },
    { nama: 'Budi', workplace: '' },
    { nama: 'Andi', workplace: 'DEPO B' },
  ];
  it('menampilkan surveyor depo tersebut + surveyor tanpa depo, urut abjad', () => {
    expect(surveyorsForDepo(list, 'DEPO A')).toEqual(['Budi', 'Uyo']);
  });
  it('depo tanpa surveyor khusus tetap mendapat surveyor umum', () => {
    expect(surveyorsForDepo(list, 'DEPO C')).toEqual(['Budi']);
  });
  it('daftar kosong → [] (form kembali ke input teks)', () => {
    expect(surveyorsForDepo([], 'DEPO A')).toEqual([]);
  });
});

describe('progressBy', () => {
  it('menghitung progres per kelompok, urut abjad; kosong → "-"', () => {
    const cs = [
      { id: 1, workplace: 'DEPO B' }, { id: 2, workplace: 'DEPO A' },
      { id: 3, workplace: 'DEPO A' }, { id: 4, workplace: '' },
    ];
    expect(progressBy(cs, new Set([2, 4]), (c) => c.workplace)).toEqual([
      { key: '-', total: 1, done: 1, pct: 100 },
      { key: 'DEPO A', total: 2, done: 1, pct: 50 },
      { key: 'DEPO B', total: 1, done: 0, pct: 0 },
    ]);
  });
});

describe('validasi ke list survei (Tab Data)', () => {
  const customers = [
    { id: '0025-12-000001044', nama: 'ZAENUDIN / BAGJA' },
    { id: '0022-03-000000448', nama: 'WIHANTA' },
    { id: '8109-14-000000506', nama: 'SUKAESIH' },
  ];
  it('ok bila ID ada & nama sama (abaikan [..], tanda baca, tambahan nama)', () => {
    const out = checkResultsAgainstList([
      { idPelanggan: '0025-12-000001044', namaPelanggan: 'ZAENUDIN / BAGJA [O]' },
      { idPelanggan: ' 0022-03-000000448', namaPelanggan: 'WIHANTA FIT SBK' },
      { idPelanggan: '8109-14-000000506', namaPelanggan: 'MAMAN HAJI' },
      { idPelanggan: '0024-13-000002907', namaPelanggan: 'ODY JAYA TK' },
    ], customers);
    expect(out.map((r) => r.listStatus)).toEqual(['ok', 'ok', 'changed', 'missing']);
  });
  it('master kosong (gagal dimuat) → semua dianggap ok', () => {
    expect(checkResultsAgainstList([{ idPelanggan: 'x' }], [])[0].listStatus).toBe('ok');
  });
  it('nama sangat pendek tidak dianggap cocok hanya karena termuat', () => {
    expect(sameOutlet('AB', 'ABADI JAYA')).toBe(false);
    expect(outletKey('Toko (Pak) Budi [OO]')).toBe('TOKOBUDI');
  });
});

describe('sortByTime', () => {
  const rows = [
    { id: 'b', tglSurvei: '2026-11-05 15:18:28' },
    { id: 'x', tglSurvei: '' },
    { id: 'c', tglSurvei: '2026-11-23 00:00:00' },
    { id: 'a', tglSurvei: '2026-11-05 13:12:30' },
  ];
  it('terbaru → terlama, dan sebaliknya; tanpa waktu selalu di akhir', () => {
    expect(sortByTime(rows, 'newest').map((r) => r.id)).toEqual(['c', 'b', 'a', 'x']);
    expect(sortByTime(rows, 'oldest').map((r) => r.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(rows[0].id).toBe('b'); // array asli tidak diubah
  });
});

describe('matchStatus', () => {
  it('memfilter Semua | Belum | Selesai', () => {
    expect(matchStatus(undefined, 'all')).toBe(true);
    expect(matchStatus(undefined, 'belum')).toBe(true);
    expect(matchStatus('sent', 'belum')).toBe(false);
    expect(matchStatus('sent', 'selesai')).toBe(true);
    expect(matchStatus('pending', 'selesai')).toBe(true);
    expect(matchStatus(undefined, 'selesai')).toBe(false);
  });
});

describe('haversine', () => {
  it('jarak 0 untuk titik yang sama', () => {
    expect(haversine(-6.17394, 106.6664572, -6.17394, 106.6664572)).toBe(0);
  });
  it('1 derajat lintang ≈ 111,2 km', () => {
    expect(haversine(0, 106, 1, 106)).toBeCloseTo(111195, -1);
  });
  it('menghitung jarak pendek dalam meter (validasi radius 100 m)', () => {
    const d = haversine(-6.17394, 106.6664572, -6.1741, 106.6666);
    expect(d).toBeGreaterThan(20);
    expect(d).toBeLessThan(40);
  });
});

describe('format Qty/Harga', () => {
  it('format sama dengan sel sheet: qtyBallCtn/qtyPackRtg/harga', () => {
    expect(formatItem({ qty: 10, pack: 5, harga: 100000 })).toBe('10/5/100.000');
    expect(formatItem({ qty: 10, harga: 100000 })).toBe('10/0/100.000'); // data lama tanpa pack
    expect(formatItem({ qty: '', pack: 3, harga: 98000 })).toBe('0/3/98.000');
    expect(formatItem({ qty: 5, pack: '', harga: '' })).toBe('5/0/-');
    expect(formatItem({ qty: '', pack: '', harga: '' })).toBe('-');
  });
  it('itemFilled mengenali qty 0 / pack saja sebagai terisi', () => {
    expect(itemFilled({ qty: 0, harga: '' })).toBe(true);
    expect(itemFilled({ qty: '', pack: 2, harga: '' })).toBe(true);
    expect(itemFilled({ qty: '', pack: '', harga: '' })).toBe(false);
    expect(itemFilled(undefined)).toBe(false);
  });
});

describe('outboxAfterSync', () => {
  const a = { submissionId: 'a' };
  const b = { submissionId: 'b' };
  const c = { submissionId: 'c' }; // disimpan saat Sync berjalan

  it('membuang item terkirim tanpa menghapus item yang masuk selama Sync', () => {
    const next = outboxAfterSync([a, b, c], new Set(['a', 'b']));
    expect(next).toEqual([c]);
  });
  it('menandai item gagal dengan pesan error terakhir', () => {
    const next = outboxAfterSync([a, b], new Set(['a']), { b: 'Koneksi timeout' });
    expect(next).toEqual([{ submissionId: 'b', lastError: 'Koneksi timeout' }]);
  });
});

describe('utilitas lain', () => {
  it('driveThumb mengambil ID file Drive', () => {
    expect(driveThumb('https://drive.google.com/file/d/AbC_12-x/view?usp=drivesdk', 400))
      .toBe('https://drive.google.com/thumbnail?id=AbC_12-x&sz=w400');
    expect(driveThumb('')).toBe('');
  });
  it('csvSafe mencegah formula injection hanya pada teks', () => {
    expect(csvSafe('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(csvSafe('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(csvSafe('Toko Biasa')).toBe('Toko Biasa');
    expect(csvSafe(-6.17)).toBe(-6.17); // angka negatif tidak diubah
  });
  it('matchCustomer mencari di nama/ID/alamat tanpa peka huruf besar', () => {
    const c = { nama: 'BENNY MART', id: '0008-10', alamat: 'Jl. Poris', kelurahan: 'X', kecamatan: 'CIPONDOH' };
    expect(matchCustomer(c, 'benny')).toBe(true);
    expect(matchCustomer(c, 'cipondoh')).toBe(true);
    expect(matchCustomer(c, 'tangerang')).toBe(false);
    expect(matchCustomer(c, '')).toBe(true);
  });
  it('gmapsValidationRoute: rute titik toko → titik aktual; koordinat kosong → ""', () => {
    expect(gmapsValidationRoute('-6.81', '107.14', -6.813710, '107,147184')).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=-6.81,107.14&destination=-6.81371,107.147184&travelmode=walking'
    );
    expect(gmapsValidationRoute('', '107.14', -6.8, 107.1)).toBe('');
  });
  it('toNum menerima koma desimal', () => {
    expect(toNum('-6,17')).toBe(-6.17);
    expect(toNum('abc')).toBeNull();
  });
  it('formatDistance', () => {
    expect(formatDistance(35.4)).toBe('35 meter');
    expect(formatDistance(7405)).toBe('7.4 km');
    expect(formatDistance('')).toBe('-');
  });
  it('MiniMap hanya memuat tile yang terlihat', () => {
    // titik di tengah tile, kotak 520×112 → 3 kolom × 1 baris
    expect(tilesFor(128 + 256 * 10, 128 + 256 * 10, 520, 112)).toHaveLength(3);
  });
});
