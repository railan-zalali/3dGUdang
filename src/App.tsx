import React, { useEffect, useMemo, useState, useCallback, useRef, useDeferredValue, Suspense } from 'react';
import { Highlight } from './components/Highlight';
import { READ_ONLY } from './lib/mode';
import {
  Search,
  Map as MapIcon,
  Box,
  Pencil,
  Check,
  Database,
  X,
  MapPin,
  PackageX,
  Menu,
  ChevronDown,
  Move,
} from 'lucide-react';
import type { MapObject, MapObjectType, Product, Warehouse } from './types';
import { api } from './lib/api';
import { createProductSearcher } from './lib/search';
import { CATEGORY_FILTERS, type CategoryFilterKey, getCategoryMeta, matchCategoryFilter, OBJECT_TYPE_META } from './lib/categories';
import { ProductImage } from './components/ProductImage';
import { WarehouseCanvas2D } from './components/WarehouseCanvas2D';
import { InspectorPanel } from './components/InspectorPanel';
import { SettingsModal } from './components/SettingsModal';

const WarehouseView3D = React.lazy(() =>
  import('./components/WarehouseView3D').then((m) => ({ default: m.WarehouseView3D }))
);

export function App() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [activeWarehouseId, setActiveWarehouseId] = useState<string>('');
  const [objects, setObjects] = useState<MapObject[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [isEditMode, setIsEditMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Search & filters
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterKey>('all');
  const [listTab, setListTab] = useState<'all' | 'unmapped'>('all');

  // Selection & Move workflow
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [movingProductId, setMovingProductId] = useState<string | null>(null);

  // Mobile drawers
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // In-app confirm dialog (replaces native window.confirm which can be blocked in some views)
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Toast
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const showToast = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => setToast((prev) => (prev?.msg === msg ? null : prev)), 3200);
  }, []);

  const loadData = useCallback(async (whId?: string) => {
    const [whList, prodList] = await Promise.all([api.getWarehouses(), api.getProducts()]);
    setWarehouses(whList);
    setProducts(prodList);
    const chosenId = whId || activeWarehouseId || whList[0]?.id || 'gudang-utama';
    setActiveWarehouseId(chosenId);
    const objList = await api.getMapObjects(chosenId);
    setObjects(objList);
    setLoading(false);
  }, [activeWarehouseId]);

  useEffect(() => {
    loadData().catch((err) => {
      console.error(err);
      setLoading(false);
      showToast('Gagal memuat data server lokal', 'error');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSwitchWarehouse = async (whId: string) => {
    setActiveWarehouseId(whId);
    setSelectedObjectId(null);
    const objList = await api.getMapObjects(whId);
    setObjects(objList);
  };

  const activeWarehouse = warehouses.find((w) => w.id === activeWarehouseId) || {
    id: 'gudang-utama',
    name: 'Gudang Utama Tani Makmur',
    width_m: 20,
    length_m: 15,
  };

  const objectsById = useMemo(() => {
    const m = new Map<string, MapObject>();
    for (const o of objects) m.set(o.id, o);
    return m;
  }, [objects]);

  const searcher = useMemo(() => createProductSearcher(products), [products]);

  const unmappedCount = useMemo(() => products.filter((p) => !p.object_id).length, [products]);
  const mappedCount = products.length - unmappedCount;

  // Ketikan tetap responsif: pencarian dihitung dengan prioritas rendah
  const deferredQuery = useDeferredValue(query);
  const filteredProducts = useMemo(() => {
    const base = deferredQuery.trim() ? searcher(deferredQuery) : products;
    return base.filter((p) => {
      if (listTab === 'unmapped' && p.object_id) return false;
      return matchCategoryFilter(p.category, categoryFilter);
    });
  }, [deferredQuery, searcher, products, listTab, categoryFilter]);

  const selectedObject = selectedObjectId ? objectsById.get(selectedObjectId) || null : null;
  const selectedProduct = selectedProductId ? products.find((p) => p.id === selectedProductId) || null : null;
  const movingProduct = movingProductId ? products.find((p) => p.id === movingProductId) || null : null;

  const highlightedObjectId = selectedProduct?.object_id || null;
  const highlightedLevel = selectedProduct?.level_number || null;

  const handleSelectProductFromList = (p: Product) => {
    setSelectedProductId(p.id);
    setSelectedObjectId(p.object_id || null);
    setMobileSearchOpen(false);
    if (isEditMode) setIsEditMode(false);
  };

  const handleSelectObjectFromMap = (obj: MapObject | null) => {
    if (!obj) {
      if (!movingProductId) {
        setSelectedObjectId(null);
      }
      return;
    }
    setSelectedObjectId(obj.id);
    // Keep selectedProduct if it lives inside this object, else clear when browsing normally
    if (!movingProductId && selectedProduct && selectedProduct.object_id !== obj.id) {
      setSelectedProductId(null);
    }
  };

  const handleUpdateObject = async (id: string, patch: Partial<MapObject>) => {
    // Optimistic update
    setObjects((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    try {
      const updated = await api.updateMapObject(id, patch);
      setObjects((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan objek', 'error');
      const refreshed = await api.getMapObjects(activeWarehouseId);
      setObjects(refreshed);
    }
  };

  const handleAddObject = async (type: MapObjectType) => {
    const meta = OBJECT_TYPE_META[type];
    try {
      const created = await api.createMapObject({
        warehouse_id: activeWarehouseId,
        type,
        name: `${meta.shortLabel} Baru`,
        color: meta.defaultColor,
        x: Math.max(1, Math.round(activeWarehouse.width_m / 2 - meta.defaultW / 2)),
        y: Math.max(1, Math.round(activeWarehouse.length_m / 2 - meta.defaultH / 2)),
        width: meta.defaultW,
        height: meta.defaultH,
        rotation: 0,
        levels_count: meta.defaultLevels,
      });
      setObjects((prev) => [...prev, created]);
      setSelectedObjectId(created.id);
      showToast(`${meta.label} ditambahkan ke tengah denah`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Gagal menambah objek', 'error');
    }
  };

  const handleDeleteObject = (id: string) => {
    const objName = objectsById.get(id)?.name || 'objek ini';
    setConfirmDialog({
      title: `Hapus "${objName}"?`,
      message: 'Objek akan dihapus dari denah. Produk yang tersimpan di dalamnya akan kembali ke daftar Belum Ditempatkan.',
      confirmLabel: 'Ya, Hapus',
      onConfirm: async () => {
        try {
          await api.deleteMapObject(id);
          setObjects((prev) => prev.filter((o) => o.id !== id));
          setProducts((prev) =>
            prev.map((p) => (p.object_id === id ? { ...p, object_id: null, level_number: null } : p))
          );
          if (selectedObjectId === id) setSelectedObjectId(null);
          showToast(`"${objName}" dihapus dari denah`, 'success');
        } catch (err: any) {
          showToast(err.message || 'Gagal menghapus objek', 'error');
        }
      },
    });
  };

  const handleDuplicateObject = async (obj: MapObject) => {
    try {
      const created = await api.createMapObject({
        warehouse_id: obj.warehouse_id,
        type: obj.type,
        name: `${obj.name} (Copy)`,
        visual_note: obj.visual_note,
        color: obj.color,
        x: Math.min(activeWarehouse.width_m - obj.width, obj.x + 1),
        y: Math.min(activeWarehouse.length_m - obj.height, obj.y + 1),
        width: obj.width,
        height: obj.height,
        rotation: obj.rotation,
        levels_count: obj.levels_count,
      });
      setObjects((prev) => [...prev, created]);
      setSelectedObjectId(created.id);
      showToast(`"${obj.name}" diduplikat`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Gagal menduplikat objek', 'error');
    }
  };

  const handleRestoreStarterLayout = async () => {
    try {
      await api.seedStarterLayout(activeWarehouseId);
      const refreshed = await api.getMapObjects(activeWarehouseId);
      setObjects(refreshed);
      showToast('Denah contoh awal berhasil dimuat', 'success');
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat denah contoh', 'error');
    }
  };

  const handleClearLayout = () => {
    setConfirmDialog({
      title: 'Kosongkan Seluruh Layout?',
      message: `Semua ${objects.length} objek (rak, palet, zona lantai & patokan) di "${activeWarehouse.name}" akan dihapus. Semua barang di dalamnya kembali ke daftar Belum Ditempatkan.`,
      confirmLabel: 'Ya, Kosongkan Semua',
      onConfirm: async () => {
        try {
          const res = await api.clearWarehouseLayout(activeWarehouseId);
          setObjects([]);
          setSelectedObjectId(null);
          setProducts((prev) => {
            const removedIds = new Set(objects.map((o) => o.id));
            return prev.map((p) =>
              p.object_id && removedIds.has(p.object_id) ? { ...p, object_id: null, level_number: null } : p
            );
          });
          showToast(`${res.deletedCount} objek layout berhasil dihapus`, 'success');
        } catch (err: any) {
          showToast(err.message || 'Gagal mengosongkan layout', 'error');
        }
      },
    });
  };

  const handleStartMove = (p: Product) => {
    setMovingProductId(p.id);
    setSelectedProductId(p.id);
    setIsEditMode(false);
    setViewMode('2d');
    setMobileSearchOpen(false);
    showToast(`Ketuk rak/palet tujuan untuk "${p.name}"`, 'success');
  };

  const handleConfirmMove = async (productId: string, objectId: string, levelNumber: number) => {
    try {
      const updated = await api.updateProduct(productId, {
        object_id: objectId,
        level_number: levelNumber,
      });
      setProducts((prev) => prev.map((p) => (p.id === productId ? updated : p)));
      setMovingProductId(null);
      setSelectedObjectId(objectId);
      setSelectedProductId(productId);
      const targetName = objectsById.get(objectId)?.name || 'lokasi baru';
      showToast(`"${updated.name}" dipindahkan ke ${targetName} (T${levelNumber})`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Gagal memindahkan barang', 'error');
    }
  };

  const handleUnassignProduct = async (productId: string) => {
    try {
      const updated = await api.updateProduct(productId, { object_id: null, level_number: null });
      setProducts((prev) => prev.map((p) => (p.id === productId ? updated : p)));
      showToast(`"${updated.name}" dilepas ke Belum Ditempatkan`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Gagal melepas barang', 'error');
    }
  };

  // Global keyboard shortcuts for fast warehouse lookup & editing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (!isTyping && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === 'Escape') {
        if (confirmDialog) setConfirmDialog(null);
        else if (movingProductId) setMovingProductId(null);
        else if (settingsOpen) setSettingsOpen(false);
        else if (mobileSearchOpen) setMobileSearchOpen(false);
        else {
          setSelectedObjectId(null);
          setSelectedProductId(null);
        }
        return;
      }
      if (!isTyping && isEditMode && selectedObjectId) {
        const sel = objectsById.get(selectedObjectId);
        if (!sel) return;
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          handleUpdateObject(sel.id, {
            width: sel.height,
            height: sel.width,
            rotation: sel.rotation === 0 ? 90 : 0,
          });
        } else if (e.key === 'Delete') {
          e.preventDefault();
          handleDeleteObject(sel.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmDialog, movingProductId, settingsOpen, mobileSearchOpen, isEditMode, selectedObjectId, objectsById]);

  const showInspector = Boolean(selectedObject || selectedProduct);

  // Shared product list content (rendered in desktop sidebar or mobile sheet)
  const renderProductList = () => (
    <div className="flex h-full flex-col bg-white">
      {/* Search Box */}
      <div className="border-b border-slate-200 p-3 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredProducts.length > 0) {
                handleSelectProductFromList(filteredProducts[0]);
              }
            }}
            placeholder="Cari barang / bahan aktif..."
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-9 pr-12 text-base font-medium sm:py-2.5 sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
          {query ? (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400 sm:inline">
              /
            </kbd>
          )}
        </div>

        {/* All vs Unmapped Tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            onClick={() => setListTab('all')}
            className={`rounded-lg py-1.5 text-xs font-bold transition ${
              listTab === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Semua ({products.length})
          </button>
          <button
            onClick={() => setListTab('unmapped')}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition ${
              listTab === 'unmapped' ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <PackageX className="h-3.5 w-3.5" />
            Belum ({unmappedCount})
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setCategoryFilter(cat.key)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                categoryFilter === cat.key
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      {query.trim() && !loading && (
        <p className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500">
          {filteredProducts.length} hasil
          {filteredProducts.length > 0 && ' \u2022 Enter membuka yang teratas'}
        </p>
      )}
      <div
        className={`custom-scrollbar flex-1 space-y-1 overflow-y-auto p-2 transition-opacity ${
          query !== deferredQuery ? 'opacity-60' : ''
        }`}
      >
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Memuat data produk...</div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            <Search className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            <p className="font-semibold text-slate-700">Tidak ada produk yang cocok</p>
            <p className="mt-1">Coba kata lain, periksa ejaan, atau longgarkan filter.</p>
            {(query || categoryFilter !== 'all' || listTab !== 'all') && (
              <button
                onClick={() => {
                  setQuery('');
                  setCategoryFilter('all');
                  setListTab('all');
                }}
                className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Reset pencarian &amp; filter
              </button>
            )}
          </div>
        ) : (
          filteredProducts.slice(0, 150).map((p) => {
            const loc = p.object_id ? objectsById.get(p.object_id) : null;
            const isActive = selectedProductId === p.id;
            const catMeta = getCategoryMeta(p.category);
            return (
              <button
                key={p.id}
                onClick={() => handleSelectProductFromList(p)}
                className={`flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition active:scale-[0.99] ${
                  isActive
                    ? 'border-orange-400 bg-orange-50 shadow-sm'
                    : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                }`}
              >
                <ProductImage
                  imageUrl={p.image_url}
                  category={p.category}
                  name={p.name}
                  className="h-11 w-11 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-slate-900">
                    <Highlight text={p.name} query={deferredQuery} />
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${catMeta.bg} ${catMeta.text}`}>
                      {catMeta.label}
                    </span>
                    <span className="truncate">{p.unit}</span>
                  </div>
                  {loc ? (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-emerald-700">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {loc.name}
                        {loc.type !== 'floor_zone' ? ` • T${p.level_number || 1}` : ''}
                      </span>
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[10px] font-semibold text-amber-600">
                      Belum ditempatkan
                    </p>
                  )}
                </div>
              </button>
            );
          })
        )}
        {filteredProducts.length > 150 && (
          <p className="py-2 text-center text-[11px] text-slate-400">
            Menampilkan 150 dari {filteredProducts.length} produk — ketik untuk mempersempit.
          </p>
        )}
      </div>

      {/* Footer Mapping Progress */}
      <div className="border-t border-slate-200 bg-slate-50 px-3 py-2">
        <div className="mb-1 flex justify-between text-[10px] font-bold text-slate-600">
          <span>Progres Pemetaan</span>
          <span>
            {mappedCount} / {products.length} ({products.length ? Math.round((mappedCount / products.length) * 100) : 0}%)
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{ width: `${products.length ? (mappedCount / products.length) * 100 : 0}%` }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#f4f6f8]">
      {/* Top Header Bar */}
      <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 shadow-sm sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            onClick={() => setMobileSearchOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
            title="Cari produk"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
            <MapIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-900">
                Tani Makmur
              </h1>
              <span className="hidden rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 sm:inline">
                {READ_ONLY ? 'Mode Lihat' : 'Peta Gudang'}
              </span>
            </div>
            {warehouses.length > 1 ? (
              <div className="relative flex items-center">
                <select
                  value={activeWarehouseId}
                  onChange={(e) => handleSwitchWarehouse(e.target.value)}
                  className="appearance-none bg-transparent pr-4 text-[11px] font-medium text-slate-500 focus:outline-none"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-0 h-3 w-3 text-slate-400" />
              </div>
            ) : (
              <p className="truncate text-[11px] font-medium text-slate-500">
                {activeWarehouse.name}
              </p>
            )}
          </div>
        </div>

        {/* Center/Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* 2D / 3D Segmented Toggle */}
          <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <button
              onClick={() => setViewMode('2d')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                viewMode === '2d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>2D</span>
            </button>
            <button
              onClick={() => {
                setViewMode('3d');
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                viewMode === '3d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D</span>
            </button>
          </div>

          {/* Edit Layout Toggle (2D & 3D) */}
          {!READ_ONLY && (
            <button
              onClick={() => {
                setIsEditMode((v) => !v);
                setMovingProductId(null);
              }}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition sm:px-3 ${
                isEditMode
                  ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isEditMode ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isEditMode ? 'Selesai Edit' : 'Edit Layout'}</span>
            </button>
          )}

          {/* Data / Excel / LAN Settings */}
          <button
            onClick={() => setSettingsOpen(true)}
            className={`${READ_ONLY ? 'hidden' : 'flex'} items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:px-3`}
            title="Import Excel, Cache Offline & Info Wi-Fi"
          >
            <Database className="h-3.5 w-3.5 text-emerald-700" />
            <span className="hidden md:inline">Data & LAN</span>
          </button>
        </div>
      </header>

      {/* Mobile Quick Search Bar */}
      <div className="border-b border-slate-200 bg-white px-3 py-2 lg:hidden">
        <button
          onClick={() => setMobileSearchOpen(true)}
          className="flex w-full items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-500"
        >
          <Search className="h-4 w-4 text-slate-400" />
          <span className="flex-1 truncate">
            {query ? query : 'Cari barang atau bahan aktif (≤ 5 detik)...'}
          </span>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
            {unmappedCount} blm
          </span>
        </button>
      </div>

      {/* Mode Banners */}
      {movingProduct && (
        <div className="z-10 flex items-center justify-between gap-2 bg-emerald-700 px-4 py-2 text-white shadow">
          <div className="flex min-w-0 items-center gap-2 text-xs font-bold">
            <Move className="h-4 w-4 shrink-0 animate-pulse" />
            <span className="truncate">
              Mode Pindah: ketuk rak / palet tujuan untuk <span className="underline">{movingProduct.name}</span>
            </span>
          </div>
          <button
            onClick={() => setMovingProductId(null)}
            className="shrink-0 rounded-lg bg-white/20 px-2.5 py-1 text-xs font-bold hover:bg-white/30"
          >
            Batal
          </button>
        </div>
      )}

      {isEditMode && !movingProduct && (
        <div className="z-10 flex items-center justify-between bg-amber-100 px-4 py-1.5 text-xs font-semibold text-amber-900 border-b border-amber-300">
          <span>
            {viewMode === '3d'
              ? 'Mode Edit 3D \u2014 seret rak/palet di lantai untuk memindahkan (snap 0,5 m). Putar kamera dengan menyeret area kosong.'
              : 'Mode Edit Layout Aktif \u2014 seret rak untuk memindahkan (snap 0,5m), tarik sudut untuk ubah ukuran.'}
          </span>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Sidebar */}
        <div className="hidden h-full w-[320px] shrink-0 border-r border-slate-200 lg:block xl:w-[340px]">
          {renderProductList()}
        </div>

        {/* Center Map Area (2D / 3D) */}
        <main className="relative min-w-0 flex-1">
          {viewMode === '2d' ? (
            <WarehouseCanvas2D
              warehouse={activeWarehouse}
              objects={objects}
              products={products}
              selectedObjectId={selectedObjectId}
              highlightedObjectId={highlightedObjectId}
              isEditMode={isEditMode}
              movingProduct={movingProduct}
              onSelectObject={handleSelectObjectFromMap}
              onUpdateObject={handleUpdateObject}
              onAddObject={handleAddObject}
              onDuplicateObject={handleDuplicateObject}
              onDeleteObject={handleDeleteObject}
              onClearLayout={handleClearLayout}
              onEnterEditMode={() => setIsEditMode(true)}
              onRestoreStarter={handleRestoreStarterLayout}
            />
          ) : (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center bg-slate-100 text-sm font-semibold text-slate-600">
                  Memuat tampilan 3D...
                </div>
              }
            >
              <WarehouseView3D
                warehouse={activeWarehouse}
                objects={objects}
                products={products}
                selectedObjectId={selectedObjectId}
                highlightedObjectId={highlightedObjectId}
                highlightedLevel={highlightedLevel}
                highlightedProductName={selectedProduct?.name}
                isEditMode={isEditMode}
                onUpdateObject={handleUpdateObject}
                onAddObject={handleAddObject}
                onDuplicateObject={handleDuplicateObject}
                onDeleteObject={handleDeleteObject}
                onSelectObject={(obj) => handleSelectObjectFromMap(obj)}
              />
            </Suspense>
          )}
        </main>

        {/* Desktop Right Inspector */}
        {showInspector && (
          <div className="hidden h-full shrink-0 lg:block">
            <InspectorPanel
              selectedObject={selectedObject}
              selectedProduct={selectedProduct}
              products={products}
              objects={objects}
              isEditMode={isEditMode}
              movingProduct={movingProduct}
              readOnly={READ_ONLY}
              viewMode={viewMode}
              onClose={() => {
                setSelectedObjectId(null);
                setSelectedProductId(null);
              }}
              onSelectProduct={(p) => setSelectedProductId(p.id)}
              onStartMove={handleStartMove}
              onConfirmMove={handleConfirmMove}
              onUnassignProduct={handleUnassignProduct}
              onUpdateObject={handleUpdateObject}
              onDuplicateObject={handleDuplicateObject}
              onDeleteObject={handleDeleteObject}
              onSwitchTo3D={() => {
                setViewMode('3d');
                setIsEditMode(false);
              }}
            />
          </div>
        )}

        {/* Mobile Bottom Sheet Inspector */}
        {showInspector && !mobileSearchOpen && (
          <div className="fixed inset-x-0 bottom-0 z-30 max-h-[68vh] overflow-hidden rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl lg:hidden">
            <div className="mx-auto my-2 h-1 w-10 rounded-full bg-slate-300" />
            <div className="h-[calc(68vh-20px)]">
              <InspectorPanel
                selectedObject={selectedObject}
                selectedProduct={selectedProduct}
                products={products}
                objects={objects}
                isEditMode={isEditMode}
                movingProduct={movingProduct}
                readOnly={READ_ONLY}
                viewMode={viewMode}
                onClose={() => {
                  setSelectedObjectId(null);
                  setSelectedProductId(null);
                }}
                onSelectProduct={(p) => setSelectedProductId(p.id)}
                onStartMove={handleStartMove}
                onConfirmMove={handleConfirmMove}
                onUnassignProduct={handleUnassignProduct}
                onUpdateObject={handleUpdateObject}
                onDuplicateObject={handleDuplicateObject}
                onDeleteObject={handleDeleteObject}
                onSwitchTo3D={() => {
                  setViewMode('3d');
                  setIsEditMode(false);
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Mobile Search Drawer */}
      {mobileSearchOpen && (
        <div className="fixed inset-0 z-40 flex flex-col bg-white lg:hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <span className="text-sm font-bold text-slate-900">Cari Produk</span>
            <button
              onClick={() => setMobileSearchOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1">{renderProductList()}</div>
        </div>
      )}

      {/* Settings / Import Excel / Offline Modal */}
      <SettingsModal
        open={settingsOpen}
        warehouse={activeWarehouse}
        onClose={() => setSettingsOpen(false)}
        onDataChanged={() => loadData(activeWarehouseId)}
        onWarehouseCreated={(w) => {
          setWarehouses((prev) => [...prev, w]);
          handleSwitchWarehouse(w.id);
        }}
        onWarehouseUpdated={(w) => {
          setWarehouses((prev) => prev.map((x) => (x.id === w.id ? w : x)));
        }}
        onToast={showToast}
      />

      {/* In-App Confirm Modal */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-extrabold text-slate-900">{confirmDialog.title}</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{confirmDialog.message}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setConfirmDialog(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  await fn();
                }}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2">
          <div
            className={`rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg ${
              toast.tone === 'error' ? 'bg-red-600' : 'bg-slate-900'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
