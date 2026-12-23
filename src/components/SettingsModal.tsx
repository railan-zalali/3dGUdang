import React, { useEffect, useState } from 'react';
import {
  X,
  Upload,
  Download,
  Wifi,
  HardDriveDownload,
  Plus,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  Building2,
} from 'lucide-react';
import type { ImageCacheStatus, NetworkInfo, Warehouse } from '../types';
import { api } from '../lib/api';

interface SettingsModalProps {
  open: boolean;
  warehouse: Warehouse;
  onClose: () => void;
  onDataChanged: () => void;
  onWarehouseCreated: (w: Warehouse) => void;
  onWarehouseUpdated: (w: Warehouse) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  warehouse,
  onClose,
  onDataChanged,
  onWarehouseCreated,
  onWarehouseUpdated,
  onToast,
}) => {
  const [tab, setTab] = useState<'excel' | 'offline' | 'manage'>('excel');
  const [info, setInfo] = useState<NetworkInfo | null>(null);
  const [cacheStatus, setCacheStatus] = useState<ImageCacheStatus | null>(null);
  const [warming, setWarming] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);

  // Manual product form
  const [pName, setPName] = useState('');
  const [pCat, setPCat] = useState('pestisida');
  const [pUnit, setPUnit] = useState('');
  const [pActive, setPActive] = useState('');
  const [pImg, setPImg] = useState('');

  // Warehouse size form
  const [wWidth, setWWidth] = useState(warehouse.width_m);
  const [wLen, setWLen] = useState(warehouse.length_m);
  const [newWhName, setNewWhName] = useState('');

  useEffect(() => {
    if (!open) return;
    setWWidth(warehouse.width_m);
    setWLen(warehouse.length_m);
    api.getInfo().then(setInfo).catch(() => {});
    api.getImageCacheStatus().then(setCacheStatus).catch(() => {});
  }, [open, warehouse.id, warehouse.width_m, warehouse.length_m]);

  if (!open) return null;

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await api.importExcel(file);
      const msg = `Berhasil sinkron ${res.totalRows} baris: ${res.inserted} produk baru (Belum Ditempatkan), ${res.updated} diperbarui (lokasi lama aman).`;
      setImportResult(msg);
      onDataChanged();
      onToast('Import Excel selesai', 'success');
    } catch (err: any) {
      onToast(err.message || 'Gagal import Excel', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleWarmCache = async () => {
    setWarming(true);
    try {
      const res = await api.warmImageCache();
      setCacheStatus({ totalUrls: res.totalUrls, cachedCount: res.cachedCount });
      onToast(
        `Cache selesai: ${res.cachedCount}/${res.totalUrls} foto tersimpan offline${res.failed ? ` (${res.failed} gagal/offline)` : ''}.`,
        res.failed && res.downloaded === 0 ? 'error' : 'success'
      );
    } catch {
      onToast('Gagal mengunduh cache foto. Pastikan PC terhubung internet.', 'error');
    } finally {
      setWarming(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    try {
      await api.createProduct({
        name: pName.trim(),
        category: pCat,
        unit: pUnit.trim(),
        active_ingredients: pActive.trim(),
        image_url: pImg.trim(),
      });
      setPName('');
      setPUnit('');
      setPActive('');
      setPImg('');
      onDataChanged();
      onToast('Produk ditambahkan ke daftar Belum Ditempatkan', 'success');
    } catch (err: any) {
      onToast(err.message || 'Gagal menambah produk', 'error');
    }
  };

  const handleSaveSize = async () => {
    try {
      const updated = await api.updateWarehouse(warehouse.id, { width_m: wWidth, length_m: wLen });
      onWarehouseUpdated(updated);
      onToast('Ukuran gudang diperbarui', 'success');
    } catch (err: any) {
      onToast(err.message || 'Gagal memperbarui ukuran', 'error');
    }
  };

  const handleCreateWarehouse = async () => {
    if (!newWhName.trim()) return;
    try {
      const created = await api.createWarehouse({ name: newWhName.trim(), width_m: 20, length_m: 15 });
      setNewWhName('');
      onWarehouseCreated(created);
      onToast(`Gudang "${created.name}" dibuat`, 'success');
    } catch (err: any) {
      onToast(err.message || 'Gagal membuat gudang', 'error');
    }
  };

  const [confirmAction, setConfirmAction] = useState<'placements' | 'layout' | null>(null);

  const handleResetPlacements = async () => {
    await api.resetPlacements();
    setConfirmAction(null);
    onDataChanged();
    onToast('Semua penempatan produk telah direset', 'success');
  };

  const handleClearLayout = async () => {
    await api.clearWarehouseLayout(warehouse.id);
    setConfirmAction(null);
    onDataChanged();
    onToast(`Seluruh layout "${warehouse.name}" telah dikosongkan`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">Data, Import Excel & Jaringan LAN</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-200 bg-slate-50 px-5 pt-2">
          {[
            { id: 'excel', label: 'Import / Export Excel' },
            { id: 'offline', label: 'Wi-Fi LAN & Foto Offline' },
            { id: 'manage', label: 'Produk & Gudang' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`rounded-t-lg border-b-2 px-3.5 py-2.5 text-xs font-bold transition ${
                tab === t.id
                  ? 'border-emerald-700 bg-white text-emerald-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="custom-scrollbar flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'excel' && (
            <div className="space-y-4">
              <div className="rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 p-5 text-center">
                <Upload className="mx-auto h-8 w-8 text-emerald-700" />
                <p className="mt-2 text-sm font-bold text-slate-900">Import Data Produk (.xlsx / .csv)</p>
                <p className="mt-1 text-xs text-slate-600">
                  Mendukung format kolom Tani Makmur (<code className="font-mono">id, name, category, unit, activeIngredients, images</code>).
                  Upsert otomatis berdasarkan <code className="font-mono">id</code> — lokasi produk lama tetap aman!
                </p>
                <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-800">
                  {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {importing ? 'Memproses...' : 'Pilih File Excel'}
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImport} className="hidden" disabled={importing} />
                </label>
                {importResult && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-left text-xs text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{importResult}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-sm font-bold text-slate-900">Backup Peta ke Excel</p>
                  <p className="text-xs text-slate-500">Unduh seluruh produk beserta lokasi rak & tingkatnya.</p>
                </div>
                <a
                  href="/api/export-excel"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-4 w-4" />
                  Export .xlsx
                </a>
              </div>
            </div>
          )}

          {tab === 'offline' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Wifi className="h-4 w-4 text-emerald-700" />
                  Akses dari HP / Laptop di Wi-Fi Gudang
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Pastikan HP terhubung ke router Wi-Fi yang sama, lalu buka alamat berikut di browser HP:
                </p>
                <div className="mt-2.5 space-y-1.5">
                  {(info?.lanUrls?.length ? info.lanUrls : [`http://localhost:${info?.port || 3000}`]).map((u) => (
                    <div
                      key={u}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-emerald-800"
                    >
                      <span>{u}</span>
                       <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                         tukang angkut/atasan: {u}/lihat
                       </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <HardDriveDownload className="h-4 w-4 text-sky-600" />
                      Cache Foto Produk (Hybrid Offline)
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Foto produk dari URL Supabase otomatis di-cache ke PC saat dibuka online.
                      Klik tombol di bawah untuk mengunduh semuanya sekaligus agar tetap tampil saat internet mati.
                    </p>
                  </div>
                </div>
                {cacheStatus && (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                      <span>Tersimpan di lokal</span>
                      <span>
                        {cacheStatus.cachedCount} / {cacheStatus.totalUrls} foto
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-emerald-600 transition-all"
                        style={{
                          width: `${cacheStatus.totalUrls ? Math.min(100, (cacheStatus.cachedCount / cacheStatus.totalUrls) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                <button
                  onClick={handleWarmCache}
                  disabled={warming}
                  className="mt-3.5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {warming ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDriveDownload className="h-4 w-4" />}
                  {warming ? 'Mengunduh Foto...' : 'Cache Semua Foto untuk Offline'}
                </button>
              </div>
            </div>
          )}

          {tab === 'manage' && (
            <div className="space-y-5">
              {/* Manual Add Product */}
              <form onSubmit={handleAddProduct} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Produk Manual Satuan
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="Nama produk *"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <select
                    value={pCat}
                    onChange={(e) => setPCat(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="pestisida">Pestisida</option>
                    <option value="benih">Benih</option>
                    <option value="pupuk">Pupuk</option>
                    <option value="zpt">ZPT</option>
                    <option value="perekat">Perekat</option>
                    <option value="pembenah tanah">Pembenah Tanah</option>
                    <option value="lainnya">Lainnya</option>
                  </select>
                  <input
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value)}
                    placeholder="Kemasan (mis: botol 250ml)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    value={pActive}
                    onChange={(e) => setPActive(e.target.value)}
                    placeholder="Bahan aktif"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
                <input
                  value={pImg}
                  onChange={(e) => setPImg(e.target.value)}
                  placeholder="URL foto kemasan (opsional)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  + Simpan Produk
                </button>
              </form>

              {/* Warehouse Dimensions & Add Floor */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <Building2 className="h-3.5 w-3.5" />
                  Ukuran Denah "{warehouse.name}"
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">Lebar (m)</label>
                    <input
                      type="number"
                      min={6}
                      max={60}
                      value={wWidth}
                      onChange={(e) => setWWidth(Number(e.target.value))}
                      className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">Panjang (m)</label>
                    <input
                      type="number"
                      min={6}
                      max={60}
                      value={wLen}
                      onChange={(e) => setWLen(Number(e.target.value))}
                      className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <button
                    onClick={handleSaveSize}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Simpan Ukuran
                  </button>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-600">Tambah Area / Gudang Baru</p>
                  <div className="flex gap-2">
                    <input
                      value={newWhName}
                      onChange={(e) => setNewWhName(e.target.value)}
                      placeholder="Contoh: Gudang Pupuk Belakang"
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      onClick={handleCreateWarehouse}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-900"
                    >
                      Tambah
                    </button>
                  </div>
                </div>
              </div>

              {/* Danger Zone */}
              <div className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <div>
                      <p className="text-xs font-bold text-red-900">Kosongkan Penempatan Barang</p>
                      <p className="text-[11px] text-red-700">Barang kembali ke Belum Ditempatkan (denah rak tetap aman).</p>
                    </div>
                  </div>
                  {confirmAction === 'placements' ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        onClick={handleResetPlacements}
                        className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                      >
                        Ya, Reset
                      </button>
                      <button
                        onClick={() => setConfirmAction(null)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmAction('placements')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-red-200/70 pt-2.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                    <div>
                      <p className="text-xs font-bold text-red-950">Kosongkan Seluruh Layout Denah</p>
                      <p className="text-[11px] text-red-800">Hapus semua rak, palet, zona lantai & patokan di "{warehouse.name}".</p>
                    </div>
                  </div>
                  {confirmAction === 'layout' ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        onClick={handleClearLayout}
                        className="rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-800"
                      >
                        Ya, Hapus Semua
                      </button>
                      <button
                        onClick={() => setConfirmAction(null)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmAction('layout')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-400 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Kosongkan
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
