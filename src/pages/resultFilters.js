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
