import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  MapPin,
  Move,
  Box,
  Layers,
  Eye,
  RotateCw,
  Trash2,
  Unlink,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Copy,
  Plus,
  Search,
} from 'lucide-react';
import type { MapObject, Product } from '../types';
import { getCategoryMeta, OBJECT_TYPE_META, PALETTE_COLORS, splitImageUrls } from '../lib/categories';
import { createProductSearcher } from '../lib/search';
import { ProductImage } from './ProductImage';

interface InspectorPanelProps {
  selectedObject: MapObject | null;
  selectedProduct: Product | null;
  products: Product[];
  objects: MapObject[];
  isEditMode: boolean;
  readOnly?: boolean;
  movingProduct: Product | null;
  viewMode: '2d' | '3d';
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
  onStartMove: (product: Product) => void;
  onConfirmMove: (productId: string, objectId: string, levelNumber: number) => void;
  onUnassignProduct: (productId: string) => void;
  onUpdateObject: (id: string, patch: Partial<MapObject>) => void;
  onDuplicateObject: (obj: MapObject) => void;
  onDeleteObject: (id: string) => void;
  onSwitchTo3D: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedObject,
  selectedProduct,
  products,
  objects,
  isEditMode,
  readOnly = false,
  movingProduct,
  viewMode,
  onClose,
  onSelectProduct,
  onStartMove,
  onConfirmMove,
  onUnassignProduct,
  onUpdateObject,
  onDuplicateObject,
  onDeleteObject,
  onSwitchTo3D,
}) => {
  const [activeLevel, setActiveLevel] = useState<number | null>(null);
  const [imgIdx, setImgIdx] = useState(0);
  const [quickAssignOpen, setQuickAssignOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickOnlyUnmapped, setQuickOnlyUnmapped] = useState(true);

  // Sync active level when product changes
  useEffect(() => {
    setImgIdx(0);
    if (selectedProduct && selectedObject && selectedProduct.object_id === selectedObject.id) {
      setActiveLevel(selectedProduct.level_number || 1);
    } else {
      setActiveLevel(null);
    }
  }, [selectedProduct?.id, selectedObject?.id]);

  // Edit mode local draft sync
  const [draftName, setDraftName] = useState('');
  const [draftNote, setDraftNote] = useState('');
  useEffect(() => {
    if (selectedObject) {
      setDraftName(selectedObject.name);
      setDraftNote(selectedObject.visual_note || '');
    }
  }, [selectedObject?.id, selectedObject?.name, selectedObject?.visual_note]);

  const productsInObject = useMemo(() => {
    if (!selectedObject) return [];
    return products.filter((p) => p.object_id === selectedObject.id);
  }, [products, selectedObject]);

  const searcher = useMemo(() => createProductSearcher(products), [products]);
  const quickAssignCandidates = useMemo(() => {
    if (!quickAssignOpen || !selectedObject) return [];
    const base = quickQuery.trim() ? searcher(quickQuery) : products;
    return base
      .filter((p) => {
        if (quickOnlyUnmapped && p.object_id) return false;
        if (p.object_id === selectedObject.id && (p.level_number || 1) === (activeLevel || 1)) return false;
        return true;
      })
      .slice(0, 20);
  }, [quickAssignOpen, quickQuery, quickOnlyUnmapped, products, searcher, selectedObject, activeLevel]);

  const levelMap = useMemo(() => {
    const map = new Map<number, Product[]>();
    for (const p of productsInObject) {
      const lvl = Math.max(1, p.level_number || 1);
      const list = map.get(lvl) || [];
      list.push(p);
      map.set(lvl, list);
    }
    return map;
  }, [productsInObject]);

  if (!selectedObject && !selectedProduct) return null;

  const productLocationObj = selectedProduct?.object_id
    ? objects.find((o) => o.id === selectedProduct.object_id) || null
    : null;

  const imageUrls = splitImageUrls(selectedProduct?.image_url);
  const showMovePicker = movingProduct && selectedObject && selectedObject.type !== 'landmark';

  // Render levels top-to-bottom (N down to 1)
  const levelNumbers = selectedObject
    ? Array.from({ length: Math.max(1, selectedObject.levels_count) }, (_, i) => selectedObject.levels_count - i)
    : [];

  const filteredProducts =
    activeLevel !== null ? levelMap.get(activeLevel) || [] : productsInObject;

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200 bg-white shadow-xl lg:w-[360px] lg:shadow-none">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
            style={{ backgroundColor: selectedObject?.color || '#15803d' }}
          >
            {selectedObject ? <Layers className="h-4 w-4" /> : <Box className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">
              {selectedObject ? selectedObject.name : selectedProduct?.name}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500">
              {selectedObject
                ? `${OBJECT_TYPE_META[selectedObject.type].label} • ${selectedObject.width}m × ${selectedObject.height}m`
                : 'Detail Produk'}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="custom-scrollbar flex-1 overflow-y-auto p-4 space-y-4">
        {/* === 1-TAP MOVE DESTINATION PICKER === */}
        {showMovePicker && (
          <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/70 p-3.5 shadow-sm">
            <div className="flex items-start gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                <MapPin className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-emerald-900">
                  Pilih tingkat tujuan untuk:
                </p>
                <p className="truncate text-sm font-bold text-slate-900">
                  {movingProduct.name}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-1.5">
              {levelNumbers.map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => onConfirmMove(movingProduct.id, selectedObject.id, lvl)}
                  className="flex items-center justify-between rounded-lg border border-emerald-300 bg-white px-3 py-2.5 text-left text-xs font-bold text-emerald-900 transition hover:bg-emerald-600 hover:text-white active:scale-[0.98]"
                >
                  <span>
                    {selectedObject.type === 'floor_zone'
                      ? 'Taruh di Zona Lantai ini'
                      : `Taruh di Tingkat ${lvl}${lvl === 1 ? ' (Paling Bawah)' : lvl === selectedObject.levels_count ? ' (Paling Atas)' : ''}`}
                  </span>
                  <Check className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* === EDIT MODE OBJECT EDITOR === */}
        {isEditMode && selectedObject && (
          <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/60 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Edit Properti Objek
            </p>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Nama Objek / Rak</label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={() => {
                  if (draftName.trim() && draftName !== selectedObject.name) {
                    onUpdateObject(selectedObject.id, { name: draftName.trim() });
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Catatan Visual (Patokan Lapangan)</label>
              <textarea
                rows={2}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                onBlur={() => {
                  if (draftNote !== selectedObject.visual_note) {
                    onUpdateObject(selectedObject.id, { visual_note: draftNote });
                  }
                }}
                placeholder="Contoh: Sebelah kanan pintu, dekat tiang abu-abu..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
            {selectedObject.type !== 'landmark' && selectedObject.type !== 'floor_zone' && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Jumlah Tingkat Vertikal: <span className="font-bold text-slate-900">{selectedObject.levels_count}</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  value={selectedObject.levels_count}
                  onChange={(e) => onUpdateObject(selectedObject.id, { levels_count: Number(e.target.value) })}
                  className="w-full accent-emerald-600"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>1T</span><span>2T</span><span>3T</span><span>4T</span><span>5T</span><span>6T</span>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Lebar (m)</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={20}
                  value={selectedObject.width}
                  onChange={(e) => onUpdateObject(selectedObject.id, { width: Math.max(0.5, Number(e.target.value) || 0.5) })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Panjang (m)</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={20}
                  value={selectedObject.height}
                  onChange={(e) => onUpdateObject(selectedObject.id, { height: Math.max(0.5, Number(e.target.value) || 0.5) })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-600">Warna Pembeda</label>
              <div className="flex flex-wrap gap-1.5">
                {PALETTE_COLORS.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onUpdateObject(selectedObject.id, { color: hex })}
                    className={`h-6 w-6 rounded-full border-2 transition ${
                      selectedObject.color === hex ? 'scale-110 border-slate-900 shadow' : 'border-white'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() =>
                  onUpdateObject(selectedObject.id, {
                    width: selectedObject.height,
                    height: selectedObject.width,
                    rotation: selectedObject.rotation === 0 ? 90 : 0,
                  })
                }
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Putar 90°
              </button>
              <button
                onClick={() => onDuplicateObject(selectedObject)}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                title="Duplikat objek"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onDeleteObject(selectedObject.id)}
                className="flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </button>
            </div>
          </div>
        )}

        {/* === SELECTED PRODUCT VISUAL LOCATION CARD === */}
        {selectedProduct && !showMovePicker && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="relative flex items-center gap-3 p-3">
              <div className="relative shrink-0">
                <ProductImage
                  imageUrl={selectedProduct.image_url}
                  category={selectedProduct.category}
                  name={selectedProduct.name}
                  urlIndex={imgIdx}
                  className="h-20 w-20 rounded-xl shadow-sm"
                />
                {imageUrls.length > 1 && (
                  <div className="absolute -bottom-1.5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-slate-900/80 px-1.5 py-0.5 text-[10px] text-white">
                    <button onClick={() => setImgIdx((i) => (i - 1 + imageUrls.length) % imageUrls.length)}>
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <span>{imgIdx + 1}/{imageUrls.length}</span>
                    <button onClick={() => setImgIdx((i) => (i + 1) % imageUrls.length)}>
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${getCategoryMeta(selectedProduct.category).bg} ${getCategoryMeta(selectedProduct.category).text}`}
                >
                  {getCategoryMeta(selectedProduct.category).label}
                </span>
                <h3 className="mt-1 text-sm font-bold leading-snug text-slate-900">
                  {selectedProduct.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">{selectedProduct.unit || 'Kemasan standar'}</p>
                {selectedProduct.active_ingredients && (
                  <p className="mt-1 line-clamp-2 text-[11px] font-medium text-slate-500">
                    Bahan: {selectedProduct.active_ingredients}
                  </p>
                )}
              </div>
            </div>

            {/* Location Summary Banner */}
            <div className="border-t border-slate-200 bg-white px-3 py-2.5">
              {productLocationObj ? (
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900">
                      {productLocationObj.name}
                      {productLocationObj.type !== 'floor_zone' && (
                        <span className="ml-1.5 inline-flex rounded bg-orange-100 px-1.5 py-0.5 text-[11px] font-extrabold text-orange-700">
                          Tingkat {selectedProduct.level_number || 1}
                        </span>
                      )}
                    </p>
                    {productLocationObj.visual_note && (
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        {productLocationObj.visual_note}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                  <Info className="h-3.5 w-3.5" />
                  Barang ini belum ditempatkan di peta.
                </p>
              )}

              {/* Quick Actions */}
              <div className="mt-3 flex gap-2">
                {!readOnly && (
                <button
                  onClick={() => onStartMove(selectedProduct)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98]"
                >
                  <Move className="h-3.5 w-3.5" />
                  {productLocationObj ? 'Pindah Lokasi' : 'Tempatkan di Peta'}
                </button>
                )}
                {productLocationObj && viewMode === '2d' && (
                  <button
                    onClick={onSwitchTo3D}
                    className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    title="Sorot di tampilan 3D"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    3D
                  </button>
                )}
                {!readOnly && productLocationObj && (
                  <button
                    onClick={() => onUnassignProduct(selectedProduct.id)}
                    className="flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    title="Lepas dari lokasi ini"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* === VISUAL NOTE === */}
        {selectedObject?.visual_note && !isEditMode && (
          <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <p className="font-bold text-sky-950">Patokan Visual</p>
              <p className="mt-0.5 leading-relaxed">{selectedObject.visual_note}</p>
            </div>
          </div>
        )}

        {/* === VERTICAL RACK CROSS-SECTION INSPECTOR === */}
        {selectedObject && selectedObject.type !== 'landmark' && selectedObject.type !== 'floor_zone' && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Potongan Vertikal ({selectedObject.levels_count} Tingkat)
              </h4>
              {activeLevel !== null && (
                <button
                  onClick={() => setActiveLevel(null)}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline"
                >
                  Tampilkan Semua
                </button>
              )}
            </div>

            <div className="rounded-xl border-2 border-slate-300 bg-slate-100 p-2 space-y-1.5">
              {levelNumbers.map((lvl) => {
                const slotItems = levelMap.get(lvl) || [];
                const containsSelectedProd =
                  selectedProduct &&
                  selectedProduct.object_id === selectedObject.id &&
                  (selectedProduct.level_number || 1) === lvl;
                const isActive = activeLevel === lvl;

                return (
                  <button
                    key={lvl}
                    onClick={() => setActiveLevel(isActive ? null : lvl)}
                    className={`flex w-full items-center justify-between rounded-lg border-2 px-3 py-2.5 text-left transition ${
                      containsSelectedProd
                        ? 'highlight-pulse border-orange-500 bg-orange-50 text-orange-950'
                        : isActive
                        ? 'border-slate-900 bg-white text-slate-900 shadow-sm'
                        : 'border-slate-200 bg-white/90 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-6 w-7 items-center justify-center rounded font-mono text-xs font-extrabold ${
                          containsSelectedProd
                            ? 'bg-orange-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        T{lvl}
                      </span>
                      <div>
                        <p className="text-xs font-bold">
                          Tingkat {lvl}
                          {lvl === 1 && <span className="ml-1 font-normal text-slate-400">(Bawah)</span>}
                          {lvl === selectedObject.levels_count && lvl > 1 && (
                            <span className="ml-1 font-normal text-slate-400">(Atas)</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        slotItems.length > 0
                          ? containsSelectedProd
                            ? 'bg-orange-600 text-white'
                            : 'bg-slate-800 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {slotItems.length} brg
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* === PRODUCTS IN SELECTED OBJECT / LEVEL + FAST BATCH ASSIGN === */}
        {selectedObject && selectedObject.type !== 'landmark' && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {activeLevel !== null
                  ? `Isi Tingkat ${activeLevel} (${filteredProducts.length})`
                  : `Semua Barang di Sini (${productsInObject.length})`}
              </h4>
              {!isEditMode && !readOnly && !showMovePicker && (
                <button
                  onClick={() => setQuickAssignOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    quickAssignOpen
                      ? 'bg-slate-200 text-slate-800'
                      : 'bg-emerald-700 text-white hover:bg-emerald-800'
                  }`}
                >
                  <Plus className="h-3 w-3" />
                  {quickAssignOpen ? 'Tutup' : `Taruh ke T${activeLevel || 1}`}
                </button>
              )}
            </div>

            {quickAssignOpen && !isEditMode && !showMovePicker && (
              <div className="mb-3 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50/60 p-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    autoFocus
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder={`Cari barang untuk ditaruh di T${activeLevel || 1}...`}
                    className="w-full rounded-lg border border-emerald-200 bg-white py-1.5 pl-8 pr-2 text-xs font-medium focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-emerald-900">
                  <input
                    type="checkbox"
                    checked={quickOnlyUnmapped}
                    onChange={(e) => setQuickOnlyUnmapped(e.target.checked)}
                    className="rounded border-emerald-400 accent-emerald-700"
                  />
                  Hanya tampilkan yang Belum Ditempatkan
                </label>
                <div className="custom-scrollbar max-h-48 space-y-1 overflow-y-auto pr-0.5">
                  {quickAssignCandidates.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-slate-500">
                      Tidak ada produk tersedia.
                    </p>
                  ) : (
                    quickAssignCandidates.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white bg-white px-2 py-1.5 shadow-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-bold text-slate-900">{p.name}</p>
                          <p className="truncate text-[10px] text-slate-500">{p.unit || '-'}</p>
                        </div>
                        <button
                          onClick={() => onConfirmMove(p.id, selectedObject.id, activeLevel || 1)}
                          className="shrink-0 rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-800 active:scale-95"
                        >
                          + Taruh
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
            {filteredProducts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
                Belum ada barang di slot ini.
              </p>
            ) : (
              <div className="space-y-1.5">
                {filteredProducts.map((p) => {
                  const isCurr = selectedProduct?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => onSelectProduct(p)}
                      className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                        isCurr
                          ? 'border-orange-400 bg-orange-50'
                          : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40'
                      }`}
                    >
                      <ProductImage
                        imageUrl={p.image_url}
                        category={p.category}
                        name={p.name}
                        className="h-10 w-10 rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900">{p.name}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {p.unit || '-'}
                          {selectedObject.type !== 'floor_zone' && ` • T${p.level_number || 1}`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
