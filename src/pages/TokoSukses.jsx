import React, { useCallback, useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { PRODUCTS } from '../config';
import { exportResultsCsv, formatDistance, itemFilled } from '../lib';
import {
  AnomalyBadge, AnomalyToggle, ChannelBadge, DupBadge, Empty, ListBadge, LocationBadge, PageTitle, ResultDetailModal, ResultThumb, Segmented,
} from '../components/ui';
import { anomalyIndex, duplicatesOnly, filterByLocation, idCounts, matchSearch, SORT_OPTIONS, sortByTime } from './resultFilters';

const idOf = (r) => String(r.idPelanggan ?? '').trim();

export default function TokoSukses({ results, search, qtyMax, canExport = false }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [dupOnly, setDupOnly] = useState(false);
  const [anomOnly, setAnomOnly] = useState(false);
  const [detail, setDetail] = useState(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  const counts = useMemo(() => idCounts(results), [results]);
  const dupIds = useMemo(() => [...counts.values()].filter((n) => n > 1).length, [counts]);
  const { map: anomalies } = useMemo(() => anomalyIndex(results, qtyMax), [results, qtyMax]);
  const rows = useMemo(() => {
    const base = results.filter((r) => filterByLocation(r, filter) && matchSearch(r, search) && (!anomOnly || anomalies.has(r)));
    return dupOnly ? duplicatesOnly(base, counts, sort) : sortByTime(base, sort);
  }, [results, filter, search, sort, dupOnly, anomOnly, anomalies, counts]);
  const outOfList = rows.filter((r) => (r.listStatus ?? 'ok') !== 'ok').length;

  return (
    <div className="w-full">
      <PageTitle title="List Toko Tervalidasi"
        subtitle={`Total: ${rows.length - outOfList} toko${outOfList ? ` · ${outOfList} di luar list survei (tidak dihitung)` : ''}${
          dupIds ? ` · ${dupIds} ID pelanggan ganda` : ''}${anomalies.size ? ` · ${anomalies.size} data anomali` : ''}`}
        right={
          <div className="flex flex-wrap gap-2">
            <Segmented value={sort} onChange={setSort} options={SORT_OPTIONS} />
            <Segmented value={filter} onChange={setFilter} options={[['all', 'SEMUA'], ['valid', 'VALID'], ['luar', 'LUAR RADIUS']]} />
            <button onClick={() => setDupOnly((v) => !v)} aria-pressed={dupOnly}
              title="Tampilkan hanya ID Pelanggan yang disurvei lebih dari sekali, dikelompokkan per ID"
              className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider px-3 py-2 rounded-xl border ${
                dupOnly ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              <Copy size={14} /> ID GANDA ({dupIds})
            </button>
            <AnomalyToggle qtyMax={qtyMax} active={anomOnly} count={anomalies.size} onClick={() => setAnomOnly((v) => !v)} />
            {canExport && (
              <button onClick={() => exportResultsCsv(rows)} disabled={!rows.length}
                className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-extrabold tracking-wider px-4 py-2.5 rounded-xl shadow-lg shadow-emerald-500/30 disabled:opacity-50">
                <Download size={15} /> EXPORT DATA (.CSV)
              </button>
            )}
          </div>
        } />
      {!rows.length ? <Empty text={anomOnly ? 'Tidak ada data anomali.' : dupOnly ? 'Tidak ada ID pelanggan ganda.' : undefined} /> : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm min-w-[1100px]">
            <thead>
              <tr className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase text-left border-b">
                <th className="pl-5 pr-2 py-4">Foto</th>
                <th className="px-3 py-4">Nama Toko</th>
                <th className="px-3 py-4">Channel</th>
                <th className="px-3 py-4">Depo</th>
                <th className="px-3 py-4">Kecamatan</th>
                <th className="px-3 py-4">Surveyor</th>
                <th className="px-3 py-4">Waktu Validasi</th>
                <th className="px-3 py-4">Jarak Validasi</th>
                <th className="px-3 py-4">Produk Terisi</th>
                <th className="px-5 py-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => {
                const filled = PRODUCTS.filter((p) => itemFilled(r.items?.[p.key])).length;
                const n = counts.get(idOf(r)) || 0;
                const anom = anomalies.get(r);
                return (
                  <tr key={r.submissionId || `${r.tglSurvei}|${r.idPelanggan}|${i}`} onClick={() => setDetail(r)} className="hover:bg-slate-50 cursor-pointer">
                    <td className="pl-5 pr-2 py-2"><ResultThumb row={r} onClick={() => setDetail(r)} /></td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 uppercase">{r.namaPelanggan}</span>
                        <LocationBadge status={r.statusLokasi} />
                      </div>
                      <div className="text-[11px] text-slate-400">{r.idPelanggan}</div>
                      {(n > 1 || anom || (r.listStatus && r.listStatus !== 'ok')) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {n > 1 && <DupBadge count={n} />}
                          <AnomalyBadge list={anom} />
                          <ListBadge status={r.listStatus} />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3"><ChannelBadge channel={r.channel} /></td>
                    <td className="px-3 py-3 text-slate-600">{r.workplace || '-'}</td>
                    <td className="px-3 py-3 text-slate-600">{r.kecamatan}</td>
                    <td className="px-3 py-3 text-slate-700 font-semibold">{r.surveyor}</td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{r.tglSurvei}</td>
                    <td className={`px-3 py-3 font-bold ${r.statusLokasi === 'VALID' ? 'text-emerald-600' : 'text-rose-500'}`}>{formatDistance(r.jarakMeter)}</td>
                    <td className="px-3 py-3 text-slate-600">{filled}/{PRODUCTS.length}</td>
                    <td className="px-5 py-3">
                      {(r.listStatus ?? 'ok') === 'ok'
                        ? <span className="mx-auto w-7 h-7 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center"><Check size={15} /></span>
                        : <span title="Tidak dihitung" className="mx-auto w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center"><X size={15} /></span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ResultDetailModal row={detail} onClose={closeDetail} />
    </div>
  );
}
