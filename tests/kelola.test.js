import { describe, expect, it } from 'vitest';
import { diffChanges, matchStatusFilter } from '../src/pages/KelolaData';

describe('Kelola Data: filter status', () => {
  it('LUAR RADIUS hanya "DI LUAR RADIUS"; data tanpa status masuk TANPA STATUS', () => {
    const s = (statusLokasi) => ({ statusLokasi });
    expect(matchStatusFilter(s('DI LUAR RADIUS'), 'luar')).toBe(true);
    expect(matchStatusFilter(s(''), 'luar')).toBe(false);
    expect(matchStatusFilter(s(''), 'lain')).toBe(true);
    expect(matchStatusFilter(s('MASTER TANPA KOORDINAT'), 'lain')).toBe(true);
    expect(matchStatusFilter(s('VALID'), 'lain')).toBe(false);
    expect(matchStatusFilter(s('VALID'), 'valid')).toBe(true);
    expect(matchStatusFilter(s(''), 'all')).toBe(true);
  });
});
import { PRODUCTS } from '../src/config';
import { adminRef } from '../src/lib';
import { duplicatesOnly, idCounts } from '../src/pages/resultFilters';

describe('Kelola Data: ID pelanggan ganda', () => {
  const rows = [
    { idPelanggan: 'B', tglSurvei: '2026-12-01 09:00:00', n: 1 },
    { idPelanggan: 'A', tglSurvei: '2026-12-02 10:00:00', n: 2 },
    { idPelanggan: ' B', tglSurvei: '2026-12-02 11:00:00', n: 3 },
    { idPelanggan: 'C', tglSurvei: '2026-12-02 12:00:00', n: 4 },
    { idPelanggan: '', tglSurvei: '2026-12-02 12:00:00', n: 5 },
    { idPelanggan: '', tglSurvei: '2026-12-02 13:00:00', n: 6 },
  ];
  it('menghitung per ID (spasi diabaikan, ID kosong tidak dihitung)', () => {
    const c = idCounts(rows);
    expect(c.get('B')).toBe(2);
    expect(c.get('A')).toBe(1);
    expect(c.has('')).toBe(false);
  });
  it('hanya ID ganda, dikelompokkan per ID lalu urut waktu', () => {
    const c = idCounts([...rows, { idPelanggan: 'A', tglSurvei: '2026-12-02 08:00:00', n: 7 }]);
    const out = duplicatesOnly([...rows, { idPelanggan: 'A', tglSurvei: '2026-12-02 08:00:00', n: 7 }], c, 'newest');
    expect(out.map((r) => r.n)).toEqual([2, 7, 3, 1]);
  });
});

const row = {
  surveyor: 'Asep', statusLokasi: 'DI LUAR RADIUS', alasanLokasi: 'Titik salah', promosi: '', catatan: '',
  items: { [PRODUCTS[0].key]: { qty: 10, pack: 0, harga: 51000 } },
};
const formOf = (r) => ({
  surveyor: r.surveyor, statusLokasi: r.statusLokasi, alasanLokasi: r.alasanLokasi, promosi: r.promosi, catatan: r.catatan,
  items: Object.fromEntries(PRODUCTS.map((p) => {
    const it = r.items[p.key] || {};
    return [p.key, { qty: String(it.qty ?? ''), pack: String(it.pack ?? ''), harga: String(it.harga ?? '') }];
  })),
});

describe('Kelola Data: diffChanges', () => {
  it('tanpa perubahan → objek kosong', () => {
    expect(diffChanges(row, formOf(row))).toEqual({});
  });
  it('hanya mengirim field & produk yang berubah', () => {
    const form = formOf(row);
    form.catatan = ' cek ulang ';
    form.statusLokasi = 'VALID';
    form.items[PRODUCTS[0].key].harga = '52000';
    form.items[PRODUCTS[1].key].pack = '3';
    expect(diffChanges(row, form)).toEqual({
      catatan: 'cek ulang',
      statusLokasi: 'VALID',
      items: {
        [PRODUCTS[0].key]: { qty: 10, pack: 0, harga: 52000 },
        [PRODUCTS[1].key]: { qty: '', pack: 3, harga: '' },
      },
    });
  });
  it('adminRef: Submission ID bila ada, selain itu baris + ID + waktu', () => {
    expect(adminRef({ submissionId: 's1', row: 9 })).toEqual({ submissionId: 's1' });
    expect(adminRef({ submissionId: '', row: 9, idPelanggan: 'X', tglSurvei: 'T' })).toEqual({ row: 9, idPelanggan: 'X', tglSurvei: 'T' });
  });
});

import { anomalyIndex, itemAnomalies } from '../src/pages/resultFilters';

describe('deteksi anomali isian produk', () => {
  it('status ANOMALI laporan hanya dari Qty, harga tidak dinilai', () => {
    const a = { items: { A: { qty: 5, pack: '', harga: 99999999 } } };
    const b = { items: { A: { qty: 48000, pack: '', harga: 19000 } } };
    const { map } = anomalyIndex([a, b]);
    expect(map.has(a)).toBe(false);
    expect(map.get(b).map((x) => x.field)).toEqual(['qty']);
    expect(anomalyIndex([b], 50000).map.size).toBe(0);
  });
  it('menandai qty mirip harga dan harga di luar 5× acuan', () => {
    const refs = { A: 20000 };
    expect(itemAnomalies({ A: { qty: 5, pack: '', harga: 20000 } }, refs)).toEqual([]);
    const list = itemAnomalies({ A: { qty: '48000', pack: 10001, harga: 22800000 } }, refs);
    expect(list.map((a) => a.field)).toEqual(['qty', 'pack', 'harga']);
    // default laporan: > 10.000; batas bisa diubah
    expect(itemAnomalies({ A: { qty: 10000 } }, refs)).toEqual([]);
    expect(itemAnomalies({ A: { qty: 1000 } }, refs, 999)).toHaveLength(1);
    expect(itemAnomalies({ A: { qty: 2, harga: 3000 } }, refs)[0].reason).toMatch(/rendah/);
  });
  it('tanpa acuan harga tidak dinilai', () => {
    expect(itemAnomalies({ B: { qty: 1, harga: 99999999 } }, {})).toEqual([]);
  });
});
