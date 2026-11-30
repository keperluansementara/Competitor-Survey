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
