import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, SlidersHorizontal, KeyRound, Pencil, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { PRODUCTS } from '../config';
import { adminRef, adminRequest } from '../lib';
import { AnomalyBadge, AnomalyToggle, ChannelBadge, DupBadge, Empty, ListBadge, LocationBadge, PageTitle, ResultDetailModal, ResultThumb, Segmented } from '../components/ui';
import { anomalyIndex, duplicatesOnly, idCounts, itemAnomalies, matchSearch, SORT_OPTIONS, sortByTime } from './resultFilters';

const fmtNum = (v) => Number(v).toLocaleString('id-ID');

const PAGE_SIZE = 50;
const STATUS_OPTIONS = ['VALID', 'DI LUAR RADIUS'];
const TEXT_FIELDS = [
  ['surveyor', 'Nama Surveyor'],
  ['alasanLokasi', 'Alasan Lokasi'],
  ['promosi', 'Keterangan Promosi Kompetitor'],
  ['catatan', 'Catatan'],
];
const ITEM_GRID = 'grid grid-cols-[1fr_1fr_1.6fr] gap-2';
const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const STICKY = 'sticky right-0 bg-white shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.15)]';

// Kunci Admin hanya disimpan di memori tab ini (hilang saat halaman dimuat ulang) — tidak di localStorage.
let sessionKey = '';

const digits = (v) => String(v ?? '').replace(/[^\d]/g, '');
const itemOf = (r, key) => {
  const it = r.items?.[key] || {};
  return { qty: digits(it.qty), pack: digits(it.pack), harga: digits(it.harga) };
};

/** Hanya field yang benar-benar berubah yang dikirim ke server. */
export const diffChanges = (row, form) => {
  const changes = {};
  TEXT_FIELDS.forEach(([f]) => {
    if (String(form[f] ?? '').trim() !== String(row[f] ?? '').trim()) changes[f] = String(form[f] ?? '').trim();
  });
  if (form.statusLokasi && form.statusLokasi !== row.statusLokasi) changes.statusLokasi = form.statusLokasi;
  const items = {};
  PRODUCTS.forEach((p) => {
    const a = itemOf(row, p.key);
    const b = form.items[p.key];
    if (a.qty !== b.qty || a.pack !== b.pack || a.harga !== b.harga) {
      items[p.key] = { qty: b.qty === '' ? '' : Number(b.qty), pack: b.pack === '' ? '' : Number(b.pack), harga: b.harga === '' ? '' : Number(b.harga) };
    }
  });
  if (Object.keys(items).length) changes.items = items;
  return changes;
};

const changeCount = ({ items, ...fields }) => Object.keys(fields).length + Object.keys(items || {}).length;

// Filter status yang tepat (data impor lama tidak punya status → "TANPA STATUS", bukan "LUAR RADIUS")
const STATUS_FILTERS = [['all', 'SEMUA'], ['valid', 'VALID'], ['luar', 'LUAR RADIUS'], ['lain', 'TANPA STATUS']];
export const matchStatusFilter = (r, f) =>
  f === 'all' || (f === 'valid' ? r.statusLokasi === 'VALID'
    : f === 'luar' ? r.statusLokasi === 'DI LUAR RADIUS'
      : !STATUS_OPTIONS.includes(r.statusLokasi));

export default function KelolaData({ results, search, qtyMax, onSettings, onChanged, showToast }) {
  const [adminKey, setAdminKey] = useState(sessionKey);
  const [view, setView] = useState('aktif'); // aktif | arsip
  const [sort, setSort] = useState('newest');
  const [status, setStatus] = useState('all');
  const [dupOnly, setDupOnly] = useState(false);
  const [anomOnly, setAnomOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [detail, setDetail] = useState(null);
  const closeDetail = useCallback(() => setDetail(null), []);

  const counts = useMemo(() => idCounts(results), [results]);
  const dupIds = useMemo(() => [...counts.values()].filter((n) => n > 1).length, [counts]);
  const { refs, map: anomalies } = useMemo(() => anomalyIndex(results, qtyMax), [results, qtyMax]);
  const rows = useMemo(() => {
    const base = results.filter((r) => matchStatusFilter(r, status) && matchSearch(r, search) && (!anomOnly || anomalies.has(r)));
    return dupOnly ? duplicatesOnly(base, counts, sort) : sortByTime(base, sort);
  }, [results, status, search, sort, dupOnly, anomOnly, anomalies, counts]);

  const lock = useCallback((msg) => {
    sessionKey = '';
    setAdminKey('');
    if (msg) showToast(msg, 'warn');
  }, [showToast]);
  // Jalankan aksi admin; kunci ditolak server → kembali ke layar kunci. Mengembalikan JSON atau null.
  const run = useCallback(async (type, body, okMsg) => {
    try {
      const json = await adminRequest(type, adminKey, body);
      if (okMsg) showToast(okMsg, 'success');
      return json;
    } catch (err) {
      if (err.auth === false) lock(err.message);
      else showToast(err.message, 'warn');
      return null;
    }
  }, [adminKey, lock, showToast]);
  const mutate = async (type, body, okMsg) => {
    const ok = await run(type, body, okMsg);
    if (ok) onChanged(); // muat ulang data di latar belakang; dialog langsung ditutup
    return !!ok;
  };
  const resetPaging = (fn) => (v) => {
    fn(v);
    setLimit(PAGE_SIZE);
  };

  if (!adminKey) {
    return <KeyGate onUnlock={(k) => { sessionKey = k; setAdminKey(k); }} />;
  }

  return (
    <div className="w-full">
      <PageTitle icon={ShieldCheck} title="Kelola Data Survei"
        subtitle={view === 'aktif'
          ? `Administrator · ${rows.length} data${dupIds ? ` · ${dupIds} ID pelanggan ganda` : ''}${anomalies.size ? ` · ${anomalies.size} data anomali` : ''}`
          : 'Administrator · data yang dihapus (Tab "Arsip Hapus")'}
        right={
          <div className="flex flex-wrap gap-2">
            <Segmented value={view} onChange={setView} options={[['aktif', 'DATA AKTIF'], ['arsip', 'ARSIP HAPUS']]} />
            <button onClick={() => lock()} className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50">
              <KeyRound size={14} /> KUNCI
            </button>
          </div>
        } />

      {view === 'arsip' ? (
        <ArchiveView search={search} run={run} onRestored={onChanged} onDetail={setDetail} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Segmented value={sort} onChange={setSort} options={SORT_OPTIONS} />
            <Segmented value={status} onChange={resetPaging(setStatus)} options={STATUS_FILTERS} />
            <button onClick={() => resetPaging(setDupOnly)(!dupOnly)} aria-pressed={dupOnly}
              title="Tampilkan hanya ID Pelanggan yang disurvei lebih dari sekali, dikelompokkan per ID"
              className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider px-3 py-2 rounded-xl border ${
                dupOnly ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              <Copy size={14} /> ID GANDA ({dupIds})
            </button>
            <AnomalyToggle qtyMax={qtyMax} active={anomOnly} count={anomalies.size} onClick={() => resetPaging(setAnomOnly)(!anomOnly)} />
            <AnomalySetting qtyMax={qtyMax} onSave={async (n) => {
              const json = await run('admin_settings', { settings: { anomalyQtyMax: n } }, 'Batas anomali tersimpan');
              if (json) onSettings(json.settings?.anomalyQtyMax ?? n);
              return !!json;
            }} />
          </div>
          {!rows.length ? <Empty text={anomOnly ? 'Tidak ada data anomali.' : dupOnly ? 'Tidak ada ID pelanggan ganda.' : undefined} /> : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
              <table className="w-full text-sm min-w-[1000px]">
                <thead>
                  <tr className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase text-left border-b">
                    <th className="pl-5 pr-2 py-4">Foto</th>
                    <th className="px-3 py-4">Nama Toko</th>
                    <th className="px-3 py-4">Channel</th>
                    <th className="px-3 py-4">Depo</th>
                    <th className="px-3 py-4">Surveyor</th>
                    <th className="px-3 py-4">Waktu Survei</th>
                    <th className="px-3 py-4">Status</th>
                    <th className={`px-5 py-4 text-right ${STICKY}`}>Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.slice(0, limit).map((r, i) => {
                    const n = counts.get(String(r.idPelanggan ?? '').trim()) || 0;
                    const anom = anomalies.get(r);
                    return (
                      <tr key={r.submissionId || `${r.row}|${r.idPelanggan}|${i}`} className="hover:bg-slate-50">
                        <td className="pl-5 pr-2 py-2"><ResultThumb row={r} onClick={() => setDetail(r)} /></td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-900 uppercase">{r.namaPelanggan}</div>
                          <div className="text-[11px] text-slate-400">{r.idPelanggan}</div>
                          {(n > 1 || anom || (r.listStatus && r.listStatus !== 'ok')) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {n > 1 && <DupBadge count={n} />}
                              <AnomalyBadge list={anom} onClick={() => setEditing(r)} />
                              <ListBadge status={r.listStatus} />
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3"><ChannelBadge channel={r.channel} /></td>
                        <td className="px-3 py-3 text-slate-600">{r.workplace || '-'}</td>
                        <td className="px-3 py-3 text-slate-700 font-semibold">{r.surveyor}</td>
                        <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{r.tglSurvei}</td>
                        <td className="px-3 py-3"><LocationBadge status={r.statusLokasi} /></td>
                        <td className={`px-5 py-3 ${STICKY}`}>
                          <div className="flex justify-end gap-2">
                            <button onClick={() => setEditing(r)} aria-label={`Edit ${r.namaPelanggan}`}
                              className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100">
                              <Pencil size={13} /> Edit
                            </button>
                            <button onClick={() => setDeleting(r)} aria-label={`Hapus ${r.namaPelanggan}`}
                              className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100">
                              <Trash2 size={13} /> Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > limit && (
                <button onClick={() => setLimit((n) => n + PAGE_SIZE)} className="w-full py-3 text-xs font-extrabold tracking-wider text-blue-600 hover:bg-blue-50 border-t">
                  TAMPILKAN {Math.min(PAGE_SIZE, rows.length - limit)} LAGI ({rows.length - limit} tersisa)
                </button>
              )}
            </div>
          )}
        </>
      )}
      {editing && (
        <EditModal row={editing} refs={refs} qtyMax={qtyMax} onClose={() => setEditing(null)}
          onSave={async (changes, alasan) => {
            if (await mutate('admin_update', { ref: adminRef(editing), changes, alasan }, 'Perubahan tersimpan')) setEditing(null);
          }} />
      )}
      {deleting && (
        <DeleteModal row={deleting} onClose={() => setDeleting(null)}
          onConfirm={async (alasan) => {
            if (await mutate('admin_delete', { ref: adminRef(deleting), alasan }, 'Data dihapus (dipindah ke Arsip Hapus)')) setDeleting(null);
          }} />
      )}
      <ResultDetailModal row={detail} onClose={closeDetail} />
    </div>
  );
}

/** Pengaturan batas Qty anomali (berlaku untuk semua user; disimpan di server). */
function AnomalySetting({ qtyMax, onSave }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(String(qtyMax));
  const [busy, setBusy] = useState(false);
  const n = Number(val);
  const valid = Number.isInteger(n) && n >= 1 && n <= 100000000;
  if (!open) {
    return (
      <button onClick={() => { setVal(String(qtyMax)); setOpen(true); }} title="Ubah batas Qty anomali (berlaku untuk semua user)"
        className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
        <SlidersHorizontal size={14} /> BATAS QTY &gt; {Number(qtyMax).toLocaleString('id-ID')}
      </button>
    );
  }
  const save = async () => {
    setBusy(true);
    const ok = await onSave(n);
    setBusy(false);
    if (ok) setOpen(false);
  };
  return (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-blue-300 bg-blue-50">
      <span className="text-[11px] font-extrabold tracking-wider text-slate-600">ANOMALI BILA QTY &gt;</span>
      <input inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value.replace(/\D/g, ''))} aria-label="Batas Qty anomali"
        onKeyDown={(e) => { if (e.key === 'Enter' && valid && !busy) save(); if (e.key === 'Escape') setOpen(false); }}
        className="w-28 border border-slate-200 rounded-lg px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500" />
      <button onClick={save} disabled={!valid || busy || n === qtyMax}
        className="text-xs font-extrabold px-3 py-1 rounded-lg bg-blue-600 text-white disabled:opacity-50">{busy ? 'Menyimpan…' : 'Simpan'}</button>
      <button onClick={() => setOpen(false)} className="text-xs font-bold px-2 py-1 rounded-lg text-slate-500 hover:bg-white">Batal</button>
    </div>
  );
}

/** Isi Tab "Arsip Hapus" + tombol Pulihkan (kembali ke Report Hasil Survei). */
function ArchiveView({ search, run, onRestored, onDetail }) {
  const [rows, setRows] = useState(null);
  const [busyRow, setBusyRow] = useState(0);
  const load = useCallback(async () => {
    const json = await run('admin_archive', {});
    setRows(json ? json.data || [] : []);
  }, [run]);
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () => (rows || []).filter((r) => matchSearch(r, search))
      .sort((a, b) => String(b.dihapusPada).localeCompare(String(a.dihapusPada))),
    [rows, search]
  );
  const restore = async (r) => {
    if (!window.confirm(`Kembalikan survei "${r.namaPelanggan}" (${r.idPelanggan}) ke Report Hasil Survei?`)) return;
    setBusyRow(r.archiveRow);
    const ok = await run('admin_restore',
      { ref: { archiveRow: r.archiveRow, idPelanggan: r.idPelanggan, tglSurvei: r.tglSurvei } },
      'Data dikembalikan ke Report Hasil Survei');
    setBusyRow(0);
    if (ok) {
      onRestored();
      load(); // nomor baris arsip bergeser setelah dipulihkan
    }
  };

  if (rows === null) return <div className="text-center text-slate-400 py-16">Memuat arsip…</div>;
  if (!shown.length) return <Empty text="Arsip kosong — belum ada data yang dihapus." />;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
      <table className="w-full text-sm min-w-[1000px]">
        <thead>
          <tr className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase text-left border-b">
            <th className="pl-5 pr-2 py-4">Foto</th>
            <th className="px-3 py-4">Nama Toko</th>
            <th className="px-3 py-4">Channel</th>
            <th className="px-3 py-4">Depo</th>
            <th className="px-3 py-4">Waktu Survei</th>
            <th className="px-3 py-4">Dihapus</th>
            <th className={`px-5 py-4 text-right ${STICKY}`}>Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shown.map((r) => (
            <tr key={r.archiveRow} className="hover:bg-slate-50">
              <td className="pl-5 pr-2 py-2"><ResultThumb row={r} onClick={() => onDetail(r)} /></td>
              <td className="px-3 py-3">
                <div className="font-bold text-slate-900 uppercase">{r.namaPelanggan}</div>
                <div className="text-[11px] text-slate-400">{r.idPelanggan} · {r.surveyor}</div>
              </td>
              <td className="px-3 py-3"><ChannelBadge channel={r.channel} /></td>
              <td className="px-3 py-3 text-slate-600">{r.workplace || '-'}</td>
              <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{r.tglSurvei}</td>
              <td className="px-3 py-3 text-slate-600">
                <div className="whitespace-nowrap">{r.dihapusPada}</div>
                {r.alasanHapus && <div className="text-[11px] text-slate-400">{r.alasanHapus}</div>}
              </td>
              <td className={`px-5 py-3 ${STICKY}`}>
                <div className="flex justify-end">
                  <button onClick={() => restore(r)} disabled={!!busyRow} aria-label={`Pulihkan ${r.namaPelanggan}`}
                    className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                    <RotateCcw size={13} /> {busyRow === r.archiveRow ? 'Memulihkan…' : 'Pulihkan'}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KeyGate({ onUnlock }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!key.trim()) return;
    setBusy(true);
    setError('');
    try {
      await adminRequest('admin_check', key.trim());
      onUnlock(key.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="max-w-md mx-auto mt-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center"><ShieldCheck size={20} /></div>
        <div>
          <div className="font-black text-slate-900">Mode Administrator</div>
          <div className="text-xs text-slate-500">Masukkan Kunci Admin untuk mengedit / menghapus hasil survei.</div>
        </div>
      </div>
      <label className="block">
        <span className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">Kunci Admin</span>
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" className={`${inputCls} mt-1`} />
      </label>
      {error && <div role="alert" className="text-sm text-rose-600 bg-rose-50 rounded-lg px-3 py-2">{error}</div>}
      <button disabled={busy || !key.trim()} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm rounded-xl py-2.5 disabled:opacity-50">
        {busy ? 'Memeriksa…' : 'Buka Kelola Data'}
      </button>
      <p className="text-[11px] text-slate-400">Kunci diatur di Apps Script → Project Settings → Script Properties (ADMIN_KEY), terpisah dari PIN login.</p>
    </form>
  );
}

function Modal({ title, subtitle, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-[1000] bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl shadow-xl">
        <div className="border-b px-5 py-3 flex items-center justify-between">
          <div className="min-w-0">
            <div className="font-black text-slate-900 truncate">{title}</div>
            <div className="text-xs text-slate-500 truncate">{subtitle}</div>
          </div>
          <button onClick={onClose} aria-label="Tutup" className="p-2 rounded-lg hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
        <div className="border-t px-5 py-3 flex justify-end gap-2">{footer}</div>
      </div>
    </div>
  );
}

function EditModal({ row, refs, qtyMax, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    surveyor: row.surveyor || '', alasanLokasi: row.alasanLokasi || '', promosi: row.promosi || '', catatan: row.catatan || '',
    statusLokasi: STATUS_OPTIONS.includes(row.statusLokasi) ? row.statusLokasi : '',
    items: Object.fromEntries(PRODUCTS.map((p) => [p.key, itemOf(row, p.key)])),
  }));
  const [alasan, setAlasan] = useState('');
  const [busy, setBusy] = useState(false);
  const changes = useMemo(() => diffChanges(row, form), [row, form]);
  const changed = Object.keys(changes).length > 0;
  // Anomali dihitung dari isian form saat ini → tanda merah hilang begitu angka dibetulkan.
  const anom = useMemo(() => itemAnomalies(form.items, refs, qtyMax), [form.items, refs, qtyMax]);
  const anomOf = (key, f) => anom.find((a) => a.key === key && a.field === f);
  const setItem = (key, f, v) => setForm((s) => ({ ...s, items: { ...s.items, [key]: { ...s.items[key], [f]: digits(v) } } }));
  const save = async () => {
    setBusy(true);
    await onSave(changes, alasan.trim());
    setBusy(false);
  };

  return (
    <Modal title={`Edit: ${row.namaPelanggan}`} subtitle={`${row.idPelanggan} · ${row.tglSurvei} · ${row.workplace || '-'}`} onClose={onClose}
      footer={<>
        <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100">Batal</button>
        <button onClick={save} disabled={!changed || busy || !form.surveyor.trim()}
          className="px-4 py-2 rounded-xl text-sm font-extrabold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">
          {busy ? 'Menyimpan…' : 'Simpan Perubahan'}
        </button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        {TEXT_FIELDS.slice(0, 1).map(([f, label]) => (
          <Field key={f} label={label}>
            <input value={form[f]} onChange={(e) => setForm((s) => ({ ...s, [f]: e.target.value }))} className={inputCls} />
          </Field>
        ))}
        <Field label="Status Lokasi">
          <select value={form.statusLokasi} onChange={(e) => setForm((s) => ({ ...s, statusLokasi: e.target.value }))} className={inputCls}>
            {!form.statusLokasi && <option value="">-</option>}
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
      </div>
      {TEXT_FIELDS.slice(1).map(([f, label]) => (
        <Field key={f} label={label}>
          <textarea rows={2} value={form[f]} onChange={(e) => setForm((s) => ({ ...s, [f]: e.target.value }))} className={inputCls} />
        </Field>
      ))}
      <div>
        {anom.length > 0 && (
          <div className="mb-2 flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>{anom.length} isian janggal ditandai merah. Arahkan kursor ke kotaknya untuk melihat alasan dan harga acuan.</span>
          </div>
        )}
        <div className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase mb-2">
          <span className="flex-1">Produk</span>
          <div className={`${ITEM_GRID} w-[17rem] text-center`}><span>Qty Ball/Ctn</span><span>Qty Pack/Rtg</span><span>Harga</span></div>
        </div>
        <div className="space-y-1.5">
          {PRODUCTS.map((p) => {
            const it = form.items[p.key];
            return (
              <div key={p.key} className="flex items-center gap-2">
                <span className="flex-1 text-sm text-slate-700 truncate">{p.label} <span className="text-[10px] text-slate-400">/{p.unit}</span></span>
                <div className={`${ITEM_GRID} w-[17rem]`}>
                  {['qty', 'pack', 'harga'].map((f) => {
                    const bad = anomOf(p.key, f);
                    const ref = refs?.[p.key];
                    return (
                      <input key={f} inputMode="numeric" aria-label={`${p.label} ${f}`} placeholder={f === 'harga' ? 'Rp' : '0'}
                        aria-invalid={!!bad}
                        title={bad ? `${bad.reason}${f === 'harga' && ref ? ` · acuan ±Rp ${fmtNum(ref)}` : ''}` : undefined}
                        value={f === 'harga' && it.harga ? Number(it.harga).toLocaleString('id-ID') : it[f]}
                        onChange={(e) => setItem(p.key, f, e.target.value)}
                        className={`w-full border rounded-lg px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-2 ${
                          bad ? 'border-rose-400 bg-rose-50 text-rose-700 font-bold focus:ring-rose-500' : 'border-slate-200 focus:ring-blue-500'}`} />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Field label="Alasan perubahan (dicatat di Tab Log Admin)">
        <input value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. salah input harga" className={inputCls} />
      </Field>
      <p className="text-[11px] text-slate-400">Identitas toko, koordinat, foto & tanda tangan tidak bisa diedit. {changed ? `${changeCount(changes)} perubahan.` : 'Belum ada perubahan.'}</p>
    </Modal>
  );
}

function DeleteModal({ row, onClose, onConfirm }) {
  const [alasan, setAlasan] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    await onConfirm(alasan.trim());
    setBusy(false);
  };
  return (
    <Modal title="Hapus hasil survei?" subtitle={`${row.namaPelanggan} · ${row.idPelanggan}`} onClose={onClose}
      footer={<>
        <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100">Batal</button>
        <button onClick={confirm} disabled={busy}
          className="px-4 py-2 rounded-xl text-sm font-extrabold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50">
          {busy ? 'Menghapus…' : 'Ya, Hapus'}
        </button>
      </>}>
      <div className="text-sm text-slate-700 space-y-1">
        <div><b>{row.namaPelanggan}</b> ({row.idPelanggan})</div>
        <div className="text-slate-500">{row.tglSurvei} · oleh {row.surveyor} · {row.workplace || '-'}</div>
      </div>
      <div className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
        Baris dipindah ke Tab "Arsip Hapus" dan bisa dikembalikan lewat tombol <b>ARSIP HAPUS → Pulihkan</b>. Toko ini kembali berstatus belum tersurvei bila tidak ada survei lain.
      </div>
      <Field label="Alasan hapus (dicatat)">
        <input value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. survei ganda / data uji" className={inputCls} />
      </Field>
    </Modal>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
