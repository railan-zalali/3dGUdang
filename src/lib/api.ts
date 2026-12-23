import type { ImageCacheStatus, MapObject, NetworkInfo, Product, Warehouse } from '../types';
import { READ_ONLY } from './mode';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (!(options?.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  // Server menolak perubahan data tanpa header ini (halaman /lihat tidak mengirimkannya)
  if (!READ_ONLY) headers['X-Admin-Mode'] = '1';
  const res = await fetch(url, {
    ...options,
    headers,
  });
  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore parse error
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  getInfo: () => request<NetworkInfo>('/api/info'),
  getWarehouses: () => request<Warehouse[]>('/api/warehouses'),
  createWarehouse: (body: { name: string; width_m: number; length_m: number }) =>
    request<Warehouse>('/api/warehouses', { method: 'POST', body: JSON.stringify(body) }),
  updateWarehouse: (id: string, body: Partial<Warehouse>) =>
    request<Warehouse>(`/api/warehouses/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  getMapObjects: (warehouseId: string) =>
    request<MapObject[]>(`/api/map-objects?warehouseId=${encodeURIComponent(warehouseId)}`),
  createMapObject: (body: Partial<MapObject>) =>
    request<MapObject>('/api/map-objects', { method: 'POST', body: JSON.stringify(body) }),
  updateMapObject: (id: string, body: Partial<MapObject>) =>
    request<MapObject>(`/api/map-objects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteMapObject: (id: string) =>
    request<{ deleted: boolean }>(`/api/map-objects/${id}`, { method: 'DELETE' }),
  clearWarehouseLayout: (warehouseId: string) =>
    request<{ ok: boolean; deletedCount: number }>('/api/map-objects/clear', {
      method: 'POST',
      body: JSON.stringify({ warehouse_id: warehouseId }),
    }),
  seedStarterLayout: (warehouseId: string) =>
    request<{ ok: boolean; count: number }>('/api/map-objects/seed-starter', {
      method: 'POST',
      body: JSON.stringify({ warehouse_id: warehouseId }),
    }),

  getProducts: () => request<Product[]>('/api/products'),
  createProduct: (body: Partial<Product>) =>
    request<Product>('/api/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (id: string, body: Partial<Product>) =>
    request<Product>(`/api/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProduct: (id: string) =>
    request<{ deleted: boolean }>(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  resetPlacements: () =>
    request<{ ok: boolean }>('/api/products/reset-placements', { method: 'POST' }),

  importExcel: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; sheet: string; totalRows: number; inserted: number; updated: number; skipped: number }>(
      '/api/import-excel',
      { method: 'POST', body: fd }
    );
  },

  getImageCacheStatus: () => request<ImageCacheStatus>('/api/image-cache/status'),
  warmImageCache: () =>
    request<{ totalUrls: number; cachedCount: number; downloaded: number; failed: number }>(
      '/api/image-cache/warm',
      { method: 'POST' }
    ),
};
