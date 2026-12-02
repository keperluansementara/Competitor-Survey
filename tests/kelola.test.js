import { describe, expect, it } from 'vitest';
import { diffChanges } from '../src/pages/KelolaData';
import { PRODUCTS } from '../src/config';
import { adminRef } from '../src/lib';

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
