import React, { useCallback, useMemo, useState } from 'react';
import { driveThumb, formatDistance } from '../lib';
import { AnomalyBadge, AnomalyToggle, Empty, ListBadge, LocationBadge, PageTitle, ResultDetailModal, Segmented } from '../components/ui';
import { anomalyIndex, filterByLocation, matchSearch, SORT_OPTIONS, sortByTime } from './resultFilters';

export default function Gallery({ results, search, qtyMax }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [anomOnly, setAnomOnly] = useState(false);
  const [detail, setDetail] = useState(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  const { map: anomalies } = useMemo(() => anomalyIndex(results, qtyMax), [results, qtyMax]);
  const withPhoto = useMemo(() => results.filter((r) => r.foto), [results]);
  const anomCount = useMemo(() => withPhoto.filter((r) => anomalies.has(r)).length, [withPhoto, anomalies]);
  const rows = useMemo(
    () => sortByTime(withPhoto.filter((r) => filterByLocation(r, filter) && matchSearch(r, search) && (!anomOnly || anomalies.has(r))), sort),
    [withPhoto, filter, search, sort, anomOnly, anomalies]
  );

  return (
    <div className="w-full">
      <PageTitle title="Data Gallery" subtitle={`Total: ${rows.length} foto${anomCount ? ` · ${anomCount} data anomali` : ''}`}
        right={
          <div className="flex flex-wrap gap-2">
            <Segmented value={sort} onChange={setSort} options={SORT_OPTIONS} />
            <Segmented value={filter} onChange={setFilter} options={[['all', 'SEMUA'], ['valid', 'VALID'], ['luar', 'LUAR RADIUS']]} />
            <AnomalyToggle qtyMax={qtyMax} active={anomOnly} count={anomCount} onClick={() => setAnomOnly((v) => !v)} />
          </div>
        } />
      {!rows.length && <Empty text={anomOnly ? 'Tidak ada data anomali.' : undefined} />}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 min-[1800px]:grid-cols-6">
        {rows.map((r, i) => (
          <button key={r.submissionId || `${r.tglSurvei}|${r.idPelanggan}|${i}`} onClick={() => setDetail(r)}
            className="text-left bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition">
            <div className="relative aspect-[4/3] bg-slate-100">
              <img src={driveThumb(r.foto, 500)} alt="" loading="lazy" className="w-full h-full object-cover" />
              <LocationBadge status={r.statusLokasi} className="absolute top-2 left-2" />
              <span className="absolute top-2 right-2 bg-slate-900/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">{r.tglSurvei}</span>
            </div>
            <div className="p-3">
              <div className="font-black text-xs text-slate-900 uppercase truncate">{r.namaPelanggan}</div>
              <ListBadge status={r.listStatus} className="mt-1" />
              {anomalies.has(r) && <AnomalyBadge list={anomalies.get(r)} className="mt-1" />}
              <div className="text-[11px] text-slate-600 font-semibold truncate mt-1" title={`${r.workplace || '-'} · ${r.kecamatan || '-'}`}>
                {r.workplace || '-'} <span className="text-slate-300">·</span> {r.kecamatan || '-'}
              </div>
              <div className="flex justify-between gap-2 text-[11px] mt-0.5">
                <span className="text-slate-500 truncate">By: {r.surveyor}</span>
                <span className={`font-bold ${r.statusLokasi === 'VALID' ? 'text-emerald-600' : 'text-rose-500'}`}>{formatDistance(r.jarakMeter)}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      <ResultDetailModal row={detail} onClose={closeDetail} />
    </div>
  );
}
