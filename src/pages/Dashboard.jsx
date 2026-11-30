import React, { useMemo, useState } from 'react';
import { BarChart3, Building2, CheckCircle2, ChevronRight, Globe, MapPin, Tag, Target, Users, XCircle } from 'lucide-react';
import { PRODUCT_CATEGORIES, PRODUCTS } from '../config';
import { formatRupiah, progressBy } from '../lib';
import { PageTitle } from '../components/ui';

const regionOf = (c) => String(c?.region || '').trim().toUpperCase();

export default function Dashboard({ customers, results }) {
  // Satu toko bisa disurvei ulang — pakai hasil terbaru per ID untuk progres & harga
  const latest = useMemo(() => {
    const m = new Map();
    // Hanya hasil yang sesuai list survei (Tab "Data") yang dihitung
    results.forEach((r) => (r.listStatus ?? 'ok') === 'ok' && m.set(r.idPelanggan, r));
    return [...m.values()];
  }, [results]);

  // KPI progres hanya menghitung toko yang ada di master (abaikan ID uji / toko di luar target)
  const inMaster = useMemo(() => {
    const ids = new Set(customers.map((c) => c.id));
    return latest.filter((r) => ids.has(r.idPelanggan));
  }, [customers, latest]);
  const total = customers.length;
  const done = inMaster.length;
  const valid = inMaster.filter((r) => r.statusLokasi === 'VALID').length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  // Progres bertingkat: Region → Depo → Kecamatan (di dalam depo)
  const doneIds = useMemo(() => new Set(latest.map((r) => r.idPelanggan)), [latest]);
  const perRegion = useMemo(() => progressBy(customers, doneIds, regionOf), [customers, doneIds]);
  const depoByRegion = useMemo(() => {
    const depos = progressBy(customers, doneIds, (c) => c.workplace).map((d) => {
      const inDepo = customers.filter((c) => (c.workplace || '-') === d.key);
      return { ...d, region: regionOf(inDepo[0]) || '-', kecamatan: progressBy(inDepo, doneIds, (c) => c.kecamatan) };
    });
    return perRegion.map((r) => ({ region: r.key, depos: depos.filter((d) => d.region === r.key) }));
  }, [customers, doneIds, perRegion]);
  const [openDepo, setOpenDepo] = useState(() => new Set());
  const toggleDepo = (key) =>
    setOpenDepo((s) => {
      const next = new Set(s);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  const singleDepo = depoByRegion.length === 1 && depoByRegion[0].depos.length === 1; // filter 1 depo → langsung terbuka

  // Market share by unit (Qty) per kategori + statistik harga per unit
  const shareByCat = useMemo(() => {
    const stats = PRODUCTS.map((p) => {
      const its = latest.map((r) => r.items?.[p.key]).filter(Boolean);
      const qtys = its.map((it) => Number(it.qty) || 0);
      const packs = its.map((it) => Number(it.pack) || 0);
      const prices = its.map((it) => Number(it.harga)).filter((v) => v > 0);
      return {
        ...p,
        outlets: its.filter((_, i) => qtys[i] > 0 || packs[i] > 0).length,
        qty: qtys.reduce((a, b) => a + b, 0),
        pack: packs.reduce((a, b) => a + b, 0),
        avg: prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : null,
        min: prices.length ? Math.min(...prices) : null,
        max: prices.length ? Math.max(...prices) : null,
      };
    });
    return PRODUCT_CATEGORIES.map((cat) => {
      const list = stats.filter((s) => s.cat === cat).sort((a, b) => b.qty - a.qty);
      const total = list.reduce((a, s) => a + s.qty, 0);
      return { cat, total, list: list.map((s) => ({ ...s, share: total ? (s.qty / total) * 100 : 0 })) };
    });
  }, [latest]);

  const perSurveyor = useMemo(() => {
    const m = {};
    results.forEach((r) => (m[r.surveyor || '-'] = (m[r.surveyor || '-'] || 0) + 1));
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [results]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <PageTitle icon={BarChart3} title="Dashboard Overview" subtitle="Ringkasan progres survei kompetitor" />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Target} value={total} label="Total Target" tone="slate" />
        <Kpi icon={CheckCircle2} value={done} label="Tersurvei" tone="emerald" badge={`${pct}%`} />
        <Kpi icon={MapPin} value={valid} label="Lokasi Valid" tone="violet" />
        <Kpi icon={XCircle} value={done - valid} label="Luar Radius" tone="rose" />
      </div>

      <Panel icon={Globe} title="Progres Pencapaian per Region">
        <div className="grid md:grid-cols-2 gap-x-10 gap-y-5">
          {perRegion.map((r) => <ProgressRow key={r.key} item={r} size="lg" />)}
        </div>
      </Panel>

      <Panel icon={Building2} title="Progres Pencapaian per Depo — klik depo untuk melihat per kecamatan">
        <div className="space-y-6">
          {depoByRegion.map(({ region, depos }) => (
            <div key={region}>
              {depoByRegion.length > 1 && (
                <div className="text-[10px] font-extrabold tracking-[0.2em] text-slate-400 uppercase mb-2">{region}</div>
              )}
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
                {depos.map((d) => {
                  const open = singleDepo || openDepo.has(d.key);
                  return (
                    <div key={d.key}>
                      <button type="button" onClick={() => toggleDepo(d.key)} aria-expanded={open}
                        className="w-full flex items-center gap-3 px-3 py-3 text-left hover:bg-slate-50">
                        <ChevronRight size={16} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`} />
                        <div className="flex-1 min-w-0"><ProgressRow item={d} /></div>
                      </button>
                      {open && (
                        <div className="grid md:grid-cols-2 gap-x-10 gap-y-4 px-10 pb-4 pt-1 bg-slate-50/60">
                          {d.kecamatan.map((k) => <ProgressRow key={k.key} item={k} size="sm" />)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel icon={Tag} title="Market Share by Unit (Qty) & Harga per Unit — hasil terbaru per toko">
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full text-sm min-w-[820px]">
            <thead>
              <tr className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase text-left border-b">
                <th className="py-2 pr-3">Produk</th>
                <th className="py-2 px-3 text-right">Qty Ball/Ctn</th>
                <th className="py-2 px-3">Market Share (Ball/Ctn)</th>
                <th className="py-2 px-3 text-right">Qty Pack/Rtg</th>
                <th className="py-2 px-3 text-right">Outlet</th>
                <th className="py-2 px-3 text-right">Harga Rata-rata</th>
                <th className="py-2 pl-3 text-right">Min – Max</th>
              </tr>
            </thead>
            {shareByCat.map(({ cat, total, list }) => (
              <tbody key={cat} className="divide-y divide-slate-100">
                <tr className="bg-slate-50">
                  <td className="py-2 pr-3 pl-2 text-[11px] font-black tracking-widest text-slate-500 uppercase">{cat}</td>
                  <td className="py-2 px-3 text-right text-xs font-bold text-slate-500 tabular-nums">{total.toLocaleString('id-ID')}</td>
                  <td colSpan={5} className="py-2 px-3 text-[11px] text-slate-400">share dihitung dari total Qty Ball/Ctn kategori {cat}</td>
                </tr>
                {list.map((s, i) => (
                  <tr key={s.key}>
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-800">{s.label}</div>
                      <div className="text-[10px] text-slate-400">per {s.unit}</div>
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums">{s.qty.toLocaleString('id-ID')}</td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-28 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div className={`h-full rounded-full ${i === 0 && s.qty ? 'bg-blue-600' : 'bg-blue-300'}`} style={{ width: `${s.share}%` }} />
                        </div>
                        <span className="text-xs font-bold text-slate-700 tabular-nums w-12">{s.share.toFixed(1)}%</span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700 tabular-nums">{s.pack.toLocaleString('id-ID')}</td>
                    <td className="py-2 px-3 text-right text-slate-600 tabular-nums">{s.outlets}</td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums">{formatRupiah(s.avg)}</td>
                    <td className="py-2 pl-3 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {s.min == null ? '-' : `${formatRupiah(s.min)} – ${formatRupiah(s.max)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Panel>

      <Panel icon={Users} title="Produktivitas Surveyor">
        {!perSurveyor.length ? <div className="text-sm text-slate-400">Belum ada data.</div> : (
          <div className="space-y-3">
            {perSurveyor.map(([name, n]) => (
              <div key={name} className="flex items-center gap-3">
                <span className="w-40 truncate text-sm font-semibold text-slate-700">{name}</span>
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${(n / perSurveyor[0][1]) * 100}%` }} />
                </div>
                <span className="text-sm font-bold text-slate-900 w-10 text-right">{n}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

const TONES = {
  slate: ['bg-slate-100 text-slate-600', 'text-slate-900', 'border-slate-200', 'bg-slate-50'],
  emerald: ['bg-emerald-100 text-emerald-600', 'text-emerald-600', 'border-emerald-200', 'bg-emerald-50'],
  violet: ['bg-violet-100 text-violet-600', 'text-violet-600', 'border-violet-200', 'bg-violet-50'],
  rose: ['bg-rose-100 text-rose-600', 'text-rose-600', 'border-rose-200', 'bg-rose-50'],
};

function Kpi({ icon: Icon, value, label, tone, badge }) {
  const [iconCls, valCls, border, blob] = TONES[tone];
  return (
    <div className={`relative overflow-hidden bg-white rounded-2xl border ${border} p-5 shadow-sm`}>
      <div className={`absolute -top-6 -right-6 w-20 h-20 rounded-full ${blob}`} />
      <div className={`relative w-10 h-10 rounded-xl flex items-center justify-center ${iconCls}`}><Icon size={20} /></div>
      {badge && <span className="absolute top-5 right-5 text-[10px] font-extrabold bg-emerald-50 text-emerald-600 border border-emerald-200 rounded-md px-1.5 py-0.5">{badge}</span>}
      <div className={`relative mt-4 text-3xl font-black ${valCls}`}>{value.toLocaleString('id-ID')}</div>
      <div className="relative text-[10px] font-extrabold tracking-widest text-slate-500 uppercase mt-1">{label}</div>
    </div>
  );
}

// Satu baris progres: nama, "done / total (pct%)", dan bar
function ProgressRow({ item: { key: name, done, total, pct }, size = 'md' }) {
  const text = size === 'lg' ? 'text-sm' : size === 'sm' ? 'text-[11px]' : 'text-xs';
  const bar = size === 'lg' ? 'h-2.5' : size === 'sm' ? 'h-1.5' : 'h-2';
  return (
    <div>
      <div className="flex justify-between items-center gap-2 mb-1.5">
        <span className={`${text} font-black text-slate-800 uppercase truncate`}>{name}</span>
        <span className="shrink-0 text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded-md px-1.5 py-0.5">
          {done.toLocaleString('id-ID')} / {total.toLocaleString('id-ID')} ({pct}%)
        </span>
      </div>
      <div className={`${bar} rounded-full bg-slate-100 overflow-hidden`}>
        <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Panel({ icon: Icon, title, children }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
      <div className="flex items-center gap-2 text-[11px] font-extrabold tracking-widest text-slate-700 uppercase mb-5">
        <Icon size={15} className="text-blue-500" /> {title}
      </div>
      {children}
    </section>
  );
}
