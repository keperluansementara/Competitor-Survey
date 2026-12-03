import { PRODUCTS } from '../config';

export const filterByLocation = (r, filter) =>
  filter === 'all' || (filter === 'valid' ? r.statusLokasi === 'VALID' : r.statusLokasi !== 'VALID');

export const SORT_OPTIONS = [['newest', 'TERBARU'], ['oldest', 'TERLAMA']];

/** Urutkan berdasarkan waktu validasi ("yyyy-MM-dd HH:mm:ss"); baris tanpa waktu selalu di akhir. */
export const sortByTime = (rows, order) =>
  [...rows].sort((a, b) => {
    const ta = String(a.tglSurvei || '');
    const tb = String(b.tglSurvei || '');
    if (!ta || !tb) return !ta - !tb;
    return order === 'oldest' ? ta.localeCompare(tb) : tb.localeCompare(ta);
  });

export const matchSearch = (r, search) => {
  const s = (search || '').toLowerCase();
  return !s || [r.namaPelanggan, r.idPelanggan, r.surveyor, r.kecamatan, r.region].some((v) => String(v || '').toLowerCase().includes(s));
};

const idKey = (r) => String(r.idPelanggan ?? '').trim();

/** Jumlah hasil survei per ID Pelanggan: Map(id → jumlah). ID kosong diabaikan. */
export const idCounts = (rows) => {
  const m = new Map();
  rows.forEach((r) => {
    const id = idKey(r);
    if (id) m.set(id, (m.get(id) || 0) + 1);
  });
  return m;
};

/** Hanya baris dengan ID Pelanggan ganda, dikelompokkan per ID (ID diurut, di dalamnya urut waktu). */
export const duplicatesOnly = (rows, counts, order) =>
  sortByTime(rows.filter((r) => counts.get(idKey(r)) > 1), order)
    .sort((a, b) => idKey(a).localeCompare(idKey(b)));

// ---- Deteksi input anomali (mis. harga diketik di kolom Qty) ----
/**
 * Batas default Qty anomali di laporan: Qty Ball/Ctn atau Pack/Rtg DI ATAS angka ini ditandai (biasanya harga
 * yang diketik di kolom Qty). Nilai aktif diatur admin di Kelola Data (disimpan di server, sama untuk semua user).
 */
export const QTY_MAX = 10000;
/** Form survei memperingatkan surveyor lebih awal: jumlah ≥ 1.000. */
export const FORM_QTY_MAX = 999;
/** Harga dianggap anomali bila > FACTOR× atau < 1/FACTOR dari harga acuan (median) produk itu. */
export const PRICE_FACTOR = 5;
const MIN_PRICE_SAMPLES = 20;

/** Harga acuan per produk = median harga > 0 di semua hasil. Produk dengan sampel < 20 tidak punya acuan. */
export const priceRefs = (rows) => {
  const byKey = {};
  rows.forEach((r) => Object.entries(r.items || {}).forEach(([k, it]) => {
    const h = Number(it?.harga);
    if (h > 0) (byKey[k] ??= []).push(h);
  }));
  const refs = {};
  Object.entries(byKey).forEach(([k, a]) => {
    if (a.length < MIN_PRICE_SAMPLES) return;
    a.sort((x, y) => x - y);
    const mid = a.length >> 1;
    refs[k] = a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  });
  return refs;
};

/**
 * Daftar isian produk yang janggal: [{key, field: 'qty'|'pack'|'harga', value, reason}].
 * `items` = {produk: {qty, pack, harga}} (angka atau string angka); `refs` = hasil priceRefs.
 */
export const itemAnomalies = (items, refs, qtyMax = QTY_MAX) => {
  const out = [];
  Object.entries(items || {}).forEach(([key, it]) => {
    if (!it) return;
    ['qty', 'pack'].forEach((field) => {
      const v = Number(it[field]);
      if (v > qtyMax) out.push({ key, field, value: v, reason: 'Qty terlalu besar (kemungkinan harga diisi di kolom Qty)' });
    });
    const h = Number(it.harga);
    const ref = refs?.[key];
    if (h > 0 && ref) {
      if (h > ref * PRICE_FACTOR) out.push({ key, field: 'harga', value: h, reason: 'Harga terlalu tinggi (kemungkinan total, bukan per Ball/Ctn)' });
      else if (h < ref / PRICE_FACTOR) out.push({ key, field: 'harga', value: h, reason: 'Harga terlalu rendah (kemungkinan harga per Pack/Rtg atau Qty)' });
    }
  });
  return out;
};

const LABEL = Object.fromEntries(PRODUCTS.map((p) => [p.key, p.label]));
const FIELD_LABEL = { qty: 'Qty Ball/Ctn', pack: 'Qty Pack/Rtg', harga: 'Harga' };
const fmtNum = (v) => Number(v).toLocaleString('id-ID');
/** Ringkasan anomali satu baris untuk tooltip (satu isian per baris). */
export const anomalyText = (list) =>
  list.map((a) => `${LABEL[a.key] || a.key} · ${FIELD_LABEL[a.field]} ${fmtNum(a.value)}: ${a.reason}`).join('\n');

/** Harga acuan + Map(baris → daftar anomali) untuk semua baris yang punya isian janggal. */
export const anomalyIndex = (rows, qtyMax = QTY_MAX) => {
  const refs = priceRefs(rows);
  const map = new Map();
  rows.forEach((r) => {
    const list = itemAnomalies(r.items, refs, qtyMax);
    if (list.length) map.set(r, list);
  });
  return { refs, map };
};
