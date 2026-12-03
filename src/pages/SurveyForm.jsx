import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, ChevronLeft, Crosshair, Navigation, Send } from 'lucide-react';
import { MAX_DISTANCE_M, PRODUCT_CATEGORIES, PRODUCTS } from '../config';
import { formatDateTime, getCurrentPosition, gmapsRoute, haversine, itemFilled, postToGas, surveyorsForDepo, uuid, watermarkImage } from '../lib';
import { MiniMap, SignaturePad } from '../components/ui';
import { FORM_QTY_MAX, itemAnomalies } from './resultFilters';

// Kolom input produk: Jumlah (satu satuan yang dipilih) | Harga per Ball/Ctn (header & baris memakai grid yang sama)
const ITEM_GRID = 'grid grid-cols-[1fr_1.3fr] gap-2 sm:w-[19rem]';
const SMALL_UNIT = 'Pack/Rtg';
// Harga acuan per produk (config) → dipakai untuk peringatan harga; berfungsi juga saat offline.
const PRICE_REFS = Object.fromEntries(PRODUCTS.filter((p) => p.refHarga).map((p) => [p.key, p.refHarga]));
const rp = (v) => `Rp ${Number(v).toLocaleString('id-ID')}`;

/** "Teh Rio 1000" → {name: 'Teh Rio', price: 1000}: angka harga eceran dipisah dari nama agar tidak ikut diketik. */
export const splitPriceLabel = (label) => {
  const m = String(label).match(/^(.*?)\s+(\d{3,5})(\s+\(.*\))?$/);
  return m ? { name: `${m[1]}${m[3] || ''}`, price: Number(m[2]) } : { name: label, price: null };
};

/**
 * Isian form {satuan: 'besar'|'kecil', qty, harga} → format data lama {qty, pack, harga}.
 * Hanya satu satuan yang terisi: Ball/Ctn (default) atau Pack/Rtg.
 */
export const toPayloadItem = (it) => {
  const num = (v) => (v === '' || v == null ? '' : Number(v));
  const small = it.satuan === 'kecil';
  return { qty: small ? '' : num(it.qty), pack: small ? num(it.qty) : '', harga: num(it.harga) };
};

/** Pesan peringatan yang mudah dipahami surveyor untuk satu anomali. */
export const anomalyMessage = (a, p) => {
  if (a.field !== 'harga') {
    const unit = a.field === 'pack' ? 'pack/renteng' : p.unit.toLowerCase();
    return `${Number(a.value).toLocaleString('id-ID')} ${unit}? Kolom ini jumlah barang yang diambil, bukan harga.`;
  }
  const ref = PRICE_REFS[p.key];
  const hint = a.value > ref ? 'bukan total belanja' : 'bukan harga per pack/pcs';
  return `${rp(a.value)} per ${p.unit.toLowerCase()}? Harga umumnya ±${rp(ref)}. Pastikan harga 1 ${p.unit.toLowerCase()}, ${hint}.`;
};

const makeInitialForm = () => ({
  items: Object.fromEntries(PRODUCTS.map((p) => [p.key, { satuan: 'besar', qty: '', harga: '' }])),
  promosi: '',
  catatan: '',
  alasanLokasi: '',
});

const Card = ({ children, className = '' }) => (
  <section className={`bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm ${className}`}>{children}</section>
);

export default function SurveyForm({ customer, surveyor, setSurveyor, surveyors = [], online, onClose, onSubmitted }) {
  // Dropdown bila admin sudah mengisi tab "Surveyor"; jika kosong → input teks bebas (perilaku lama)
  const nameOptions = useMemo(() => surveyorsForDepo(surveyors, customer.workplace), [surveyors, customer.workplace]);
  const useDropdown = nameOptions.length > 0;
  // Nama tersimpan yang tidak ada di daftar dianggap belum dipilih (mencegah nama lama/typo ikut terkirim)
  const surveyorName = useDropdown ? (nameOptions.includes(surveyor) ? surveyor : '') : surveyor.trim();
  const [formData, setFormData] = useState(makeInitialForm);
  const [gps, setGps] = useState(null); // {lat, lng, acc}
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [foto, setFoto] = useState('');
  const [fotoLoading, setFotoLoading] = useState(false);
  const [ttd, setTtd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [review, setReview] = useState(false); // dialog "Periksa sebelum kirim"
  const [confirmed, setConfirmed] = useState(false);

  const hasMaster = customer.lat != null && customer.lng != null;
  const distance = useMemo(
    () => (gps && hasMaster ? Math.round(haversine(gps.lat, gps.lng, customer.lat, customer.lng)) : null),
    [gps, hasMaster, customer]
  );
  const statusLokasi = !gps ? '' : !hasMaster ? 'MASTER TANPA KOORDINAT' : distance <= MAX_DISTANCE_M ? 'VALID' : 'DI LUAR RADIUS';
  const outOfRange = statusLokasi === 'DI LUAR RADIUS';

  const getLocation = () => {
    setGpsLoading(true);
    setGpsError('');
    getCurrentPosition()
      .then(setGps)
      .catch((err) => setGpsError(err.message))
      .finally(() => setGpsLoading(false));
  };

  useEffect(getLocation, []);

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!gps) return alert('Ambil lokasi GPS terlebih dahulu sebelum memotret.');
    if (!surveyorName) return alert('Isi Nama Surveyor terlebih dahulu — nama dicetak di watermark foto.');
    setFotoLoading(true);
    try {
      const b64 = await watermarkImage(file, [
        `TOKO: ${customer.nama} (${customer.id})`,
        `WAKTU: ${formatDateTime()}`,
        `KOORDINAT: ${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)} (Akurasi ±${gps.acc}m${distance != null ? `, Jarak: ${distance} m` : ''})`,
        `SURVEYOR: ${surveyorName}`,
      ]);
      setFoto(b64);
    } catch (err) {
      alert('Gagal memproses foto: ' + err.message);
    } finally {
      setFotoLoading(false);
    }
  };

  const setItem = (key, field, raw) => {
    const value = field === 'satuan' ? raw : raw.replace(/\D/g, '');
    setFormData((f) => ({ ...f, items: { ...f.items, [key]: { ...f.items[key], [field]: value } } }));
  };

  const payloadItems = useMemo(
    () => Object.fromEntries(PRODUCTS.map((p) => [p.key, toPayloadItem(formData.items[p.key])])),
    [formData.items]
  );
  const anomalies = useMemo(() => itemAnomalies(payloadItems, PRICE_REFS, FORM_QTY_MAX), [payloadItems]);
  const anomaliesOf = (key) => anomalies.filter((a) => a.key === key);
  const filledCount = PRODUCTS.filter((p) => itemFilled(payloadItems[p.key])).length;
  const missingQty = (it) => it.harga && !it.qty;
  const priceWithoutQty = PRODUCTS.filter((p) => missingQty(formData.items[p.key]));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!surveyorName) return alert(useDropdown ? 'Pilih Nama Surveyor dari daftar.' : 'Nama Surveyor wajib diisi.');
    if (!gps) return alert('Lokasi GPS belum didapat.');
    if (outOfRange && !formData.alasanLokasi.trim())
      return alert(`Posisi Anda ${distance} m dari titik master (> ${MAX_DISTANCE_M} m). Isi alasan lokasi.`);
    if (filledCount === 0 && !formData.catatan.trim())
      return alert('Isi minimal 1 produk (Qty/Harga), atau tulis catatan jika toko tidak menjual produk apa pun.');
    if (priceWithoutQty.length)
      return alert(`Jumlah belum diisi untuk: ${priceWithoutQty.map((p) => p.label).join(', ')}. Isi jumlah yang diambil (boleh 0).`);
    if (!foto) return alert('Foto bukti wajib diambil.');
    if (!ttd) return alert('Tanda tangan wajib diisi.');
    // Semua lengkap → tampilkan ringkasan untuk diperiksa sebelum benar-benar dikirim
    setConfirmed(false);
    setReview(true);
  };

  const send = async () => {
    setReview(false);
    // ---- Mapping payload JSON (urutan field dipetakan ulang di Code.gs → rowData) ----
    const payload = {
      submissionId: uuid(),
      tglSurvei: formatDateTime(),
      surveyor: surveyorName,
      region: customer.region,
      workplace: customer.workplace,
      idPelanggan: customer.id,
      namaPelanggan: customer.nama,
      channel: customer.channel,
      alamat: customer.alamat,
      kecamatan: customer.kecamatan,
      kelurahan: customer.kelurahan,
      latMaster: customer.lat ?? '',
      longMaster: customer.lng ?? '',
      latAktual: gps.lat,
      longAktual: gps.lng,
      akurasiGps: gps.acc,
      jarakMeter: distance ?? '',
      statusLokasi,
      alasanLokasi: formData.alasanLokasi.trim(),
      items: payloadItems,
      promosi: formData.promosi.trim(),
      catatan: formData.catatan.trim(),
      foto,
      ttd,
    };

    setSubmitting(true);
    let status = 'pending';
    if (navigator.onLine) {
      try {
        await postToGas(payload);
        status = 'sent';
      } catch (err) {
        console.warn('Kirim gagal, masuk Outbox:', err);
      }
    }
    setSubmitting(false);
    onSubmitted(payload, status);
  };

  const groups = PRODUCT_CATEGORIES;

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl mx-auto space-y-4 pb-28">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onClose} aria-label="Kembali ke daftar" className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50">
          <ChevronLeft size={18} />
        </button>
        <div className="min-w-0">
          <div className="font-black text-lg text-slate-900 truncate">{customer.nama}</div>
          <div className="text-xs text-slate-500 truncate">{customer.id} · {customer.channel} · {customer.workplace}</div>
        </div>
      </div>

      <Card className="!p-0 overflow-hidden">
        <MiniMap lat={customer.lat} lng={customer.lng} height={160} maxWidth={700} />
        <div className="p-4 space-y-1 text-sm">
          <div className="text-slate-700">{customer.alamat}</div>
          <div className="text-xs text-slate-500">{customer.kelurahan}, {customer.kecamatan} · {customer.region}</div>
          {hasMaster && (
            <a href={gmapsRoute(customer.lat, customer.lng)} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 mt-2 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg">
              <Navigation size={14} /> Navigasi ke Toko (Google Maps)
            </a>
          )}
        </div>
      </Card>

      <Card>
        <label htmlFor="surveyor-name" className="block text-sm font-bold mb-1">Nama Surveyor *</label>
        {useDropdown ? (
          <>
            <select id="surveyor-name" value={nameOptions.includes(surveyor) ? surveyor : ''} onChange={(e) => setSurveyor(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">— Pilih nama Anda —</option>
              {nameOptions.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <div className="text-[11px] text-slate-400 mt-1">Nama tidak ada di daftar? Hubungi admin untuk ditambahkan di tab "Surveyor".</div>
          </>
        ) : (
          <input id="surveyor-name" value={surveyor} onChange={(e) => setSurveyor(e.target.value)} placeholder="Nama lengkap"
            className="w-full border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
        )}
      </Card>

      {/* GPS + Smart Validation */}
      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Lokasi GPS *</span>
          <button type="button" onClick={getLocation} disabled={gpsLoading}
            className="inline-flex items-center gap-1 text-xs font-bold bg-blue-600 text-white px-3 py-1.5 rounded-lg disabled:opacity-50">
            <Crosshair size={14} className={gpsLoading ? 'animate-spin' : ''} /> {gpsLoading ? 'Mencari…' : 'Perbarui'}
          </button>
        </div>
        {gpsError && <div className="text-xs text-rose-600">{gpsError}</div>}
        {gps && <div className="text-xs text-slate-600">{gps.lat.toFixed(6)}, {gps.lng.toFixed(6)} (akurasi ±{gps.acc} m)</div>}
        {statusLokasi && (
          <div className={`flex items-center gap-2 text-sm font-bold rounded-xl px-3 py-2 ${
            statusLokasi === 'VALID' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
            {statusLokasi === 'VALID' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            {statusLokasi}{distance != null && ` · ${distance} m dari titik master`}
          </div>
        )}
        {outOfRange && (
          <textarea value={formData.alasanLokasi} rows={2}
            onChange={(e) => setFormData((f) => ({ ...f, alasanLokasi: e.target.value }))}
            placeholder="Alasan posisi di luar radius (mis. toko pindah, titik master salah) *"
            className="w-full border border-amber-300 rounded-xl px-3 py-2 text-sm" />
        )}
      </Card>

      {/* Harga produk kompetitor */}
      <Card className="space-y-3">
        <div>
          <div className="text-sm font-bold">Pengambilan & Harga Produk Kompetitor</div>
          <div className="text-xs text-slate-500">
            Isi <b>jumlah yang diambil</b> dalam <b>Ball/Karton</b>. Pilih <b>Pack/Rtg</b> hanya jika toko tidak mengambil per Ball/Karton.
            Harga selalu <b>harga 1 Ball/Karton</b>. Kosongkan jika produk tidak dijual. ({filledCount}/{PRODUCTS.length} terisi)
          </div>
        </div>
        {groups.map((g) => (
          <div key={g}>
            <div className="sm:flex sm:items-end sm:gap-3 mb-1 text-[11px] font-extrabold uppercase tracking-widest text-slate-400">
              <div className="sm:flex-1">{g}</div>
              <div className={`${ITEM_GRID} mt-1 sm:mt-0 text-center text-[10px] leading-tight tracking-wider`}>
                <span>Jumlah<br />diambil</span>
                <span>Harga<br />1 Ball/Karton</span>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {PRODUCTS.filter((p) => p.cat === g).map((p) => {
                const it = formData.items[p.key];
                const small = it.satuan === 'kecil';
                const unitLabel = small ? SMALL_UNIT : p.unit;
                const { name, price } = splitPriceLabel(p.label);
                const warns = anomaliesOf(p.key);
                const qtyBad = missingQty(it) || warns.some((a) => a.field !== 'harga');
                const hargaBad = warns.some((a) => a.field === 'harga');
                const box = (bad) => `w-full border rounded-lg py-1.5 text-sm focus:outline-none focus:ring-2 ${
                  bad ? 'border-amber-400 bg-amber-50 focus:ring-amber-500' : 'border-slate-200 focus:ring-blue-500'}`;
                return (
                  <div key={p.key} className="py-2">
                    <div className="sm:flex sm:items-center sm:gap-3">
                      <div className="sm:flex-1 min-w-0 mb-1.5 sm:mb-0">
                        <div className="text-sm font-semibold leading-tight line-clamp-2">
                          {name}
                          {price && <span className="ml-1.5 align-middle text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">eceran {rp(price)}</span>}
                        </div>
                        <div className="mt-1 inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px] font-bold" role="group" aria-label={`Satuan jumlah ${p.label}`}>
                          {[['besar', p.unit], ['kecil', SMALL_UNIT]].map(([v, l]) => (
                            <button key={v} type="button" onClick={() => setItem(p.key, 'satuan', v)} aria-pressed={it.satuan === v}
                              className={`px-2 py-0.5 rounded-md ${it.satuan === v ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className={ITEM_GRID}>
                        <div className="relative">
                          <input inputMode="numeric" value={it.qty} onChange={(e) => setItem(p.key, 'qty', e.target.value)} placeholder="0"
                            aria-label={`Jumlah ${unitLabel} ${p.label}`} className={`${box(qtyBad)} pl-2 pr-14 text-right`} />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">{unitLabel}</span>
                        </div>
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">Rp</span>
                          <input inputMode="numeric" value={it.harga ? Number(it.harga).toLocaleString('id-ID') : ''}
                            onChange={(e) => setItem(p.key, 'harga', e.target.value)} placeholder="0" aria-label={`Harga per ${p.unit} ${p.label}`}
                            className={`${box(hargaBad)} pl-7 pr-2 text-right`} />
                        </div>
                      </div>
                    </div>
                    {warns.map((a) => (
                      <div key={a.field} className="mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 rounded-lg px-2 py-1">
                        <AlertTriangle size={13} className="mt-px shrink-0" /> {anomalyMessage(a, p)}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </Card>

      <Card className="space-y-3">
        <div>
          <label className="block text-sm font-bold mb-1">Keterangan Promosi Kompetitor</label>
          <textarea rows={3} value={formData.promosi}
            onChange={(e) => setFormData((f) => ({ ...f, promosi: e.target.value }))}
            placeholder="Mis. Teh Gelas beli 10 karton gratis 1, potongan Rp 2.000/karton, hadiah langsung…"
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-bold mb-1">Catatan Tambahan</label>
          <textarea rows={2} value={formData.catatan}
            onChange={(e) => setFormData((f) => ({ ...f, catatan: e.target.value }))}
            placeholder="Kondisi toko, display, stok kosong, dll."
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" />
        </div>
      </Card>

      {/* Foto + watermark */}
      <Card className="space-y-2">
        <div className="text-sm font-bold">Foto Bukti (auto-watermark) *</div>
        <label className={`flex items-center justify-center gap-2 border-2 border-dashed rounded-xl py-3 text-sm font-semibold cursor-pointer ${
          gps ? 'border-blue-300 text-blue-700' : 'border-slate-200 text-slate-400 pointer-events-none'}`}>
          <Camera size={18} /> {fotoLoading ? 'Memproses…' : foto ? 'Ambil Ulang Foto' : 'Ambil Foto'}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhoto} />
        </label>
        {!gps && <div className="text-xs text-slate-400">Kamera aktif setelah GPS didapat.</div>}
        {foto && <img src={foto} alt="Foto bukti" className="w-full rounded-xl" />}
      </Card>

      <Card className="space-y-2">
        <div className="text-sm font-bold">Tanda Tangan *</div>
        <SignaturePad value={ttd} onChange={setTtd} />
      </Card>

      <div className="fixed bottom-0 right-0 left-0 lg:left-64 bg-white/95 backdrop-blur border-t border-slate-200 p-3 z-20">
        <button type="submit" disabled={submitting}
          className="w-full max-w-2xl mx-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-extrabold tracking-wide py-3 rounded-xl shadow-lg shadow-blue-600/30 disabled:opacity-50">
          <Send size={18} /> {submitting ? 'MENGIRIM…' : online ? 'KIRIM SURVEI' : 'SIMPAN KE OUTBOX (OFFLINE)'}
        </button>
      </div>

      {review && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Periksa sebelum kirim">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[90vh] flex flex-col">
            <div className="p-4 border-b">
              <div className="font-black text-slate-900">Periksa sebelum kirim</div>
              <div className="text-xs text-slate-500">{customer.nama} · {filledCount} produk terisi</div>
            </div>
            <div className="p-4 overflow-y-auto space-y-2 text-sm">
              {!filledCount && <div className="text-slate-500">Tidak ada produk yang diisi (toko tidak menjual produk). Catatan: {formData.catatan || '-'}</div>}
              {PRODUCTS.filter((p) => itemFilled(payloadItems[p.key])).map((p) => {
                const it = formData.items[p.key];
                const unit = (it.satuan === 'kecil' ? 'pack/renteng' : p.unit).toLowerCase();
                const warns = anomaliesOf(p.key);
                return (
                  <div key={p.key} className={`rounded-xl px-3 py-2 ${warns.length ? 'bg-amber-50 border border-amber-300' : 'bg-slate-50'}`}>
                    <div><b>{splitPriceLabel(p.label).name}</b>: ambil <b>{Number(it.qty || 0).toLocaleString('id-ID')} {unit}</b>
                      {it.harga ? <>, harga <b>{rp(it.harga)}</b> per {p.unit.toLowerCase()}</> : ', harga tidak diisi'}</div>
                    {warns.map((a) => (
                      <div key={a.field} className="mt-1 flex items-start gap-1.5 text-[11px] font-semibold text-amber-700">
                        <AlertTriangle size={13} className="mt-px shrink-0" /> {anomalyMessage(a, p)}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
            <div className="p-4 border-t space-y-3">
              {anomalies.length > 0 && (
                <label className="flex items-start gap-2 text-xs font-semibold text-amber-800">
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
                  Ada {anomalies.length} angka yang tidak biasa. Saya sudah cek ulang dan angkanya memang benar.
                </label>
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => setReview(false)}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold border border-slate-200 text-slate-700 hover:bg-slate-50">Perbaiki</button>
                <button type="button" onClick={send} disabled={anomalies.length > 0 && !confirmed}
                  className="flex-1 py-2.5 rounded-xl text-sm font-extrabold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">
                  {online ? 'Ya, Kirim' : 'Ya, Simpan ke Outbox'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
