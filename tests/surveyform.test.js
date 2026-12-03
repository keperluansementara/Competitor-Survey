import { describe, expect, it } from 'vitest';
import { anomalyMessage, splitPriceLabel, toPayloadItem } from '../src/pages/SurveyForm';
import { PRODUCTS } from '../src/config';

describe('form survei: satu satuan jumlah', () => {
  it('Ball/Ctn (default) → qty; Pack/Rtg → pack; satuan lain dikosongkan', () => {
    expect(toPayloadItem({ satuan: 'besar', qty: '5', harga: '19800' })).toEqual({ qty: 5, pack: '', harga: 19800 });
    expect(toPayloadItem({ satuan: 'kecil', qty: '3', harga: '' })).toEqual({ qty: '', pack: 3, harga: '' });
    expect(toPayloadItem({ satuan: 'besar', qty: '', harga: '' })).toEqual({ qty: '', pack: '', harga: '' });
  });
  it('angka harga eceran dipisah dari nama produk', () => {
    expect(splitPriceLabel('Teh Rio 1000')).toEqual({ name: 'Teh Rio', price: 1000 });
    expect(splitPriceLabel('Roma Malkist 1000 (All)')).toEqual({ name: 'Roma Malkist (All)', price: 1000 });
    expect(splitPriceLabel('Beng-Beng Drink RTS 2000')).toEqual({ name: 'Beng-Beng Drink RTS', price: 2000 });
  });
  it('pesan peringatan jumlah menyebut satuan yang dipilih', () => {
    const rio = PRODUCTS.find((p) => p.label === 'Teh Rio 1000');
    expect(anomalyMessage({ field: 'pack', value: 1000 }, rio)).toBe('1.000 pack/renteng? Kolom ini jumlah barang yang diambil, bukan harga.');
    expect(anomalyMessage({ field: 'qty', value: 19800 }, rio)).toMatch(/^19\.800 karton\?/);
  });
});
