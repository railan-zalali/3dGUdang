import type { MapObjectType } from '../types';

export type CategoryFilterKey = 'all' | 'pestisida' | 'benih' | 'pupuk' | 'zpt_perekat' | 'lainnya';

export const CATEGORY_FILTERS: { key: CategoryFilterKey; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'pestisida', label: 'Pestisida' },
  { key: 'benih', label: 'Benih' },
  { key: 'pupuk', label: 'Pupuk' },
  { key: 'zpt_perekat', label: 'ZPT & Perekat' },
  { key: 'lainnya', label: 'Lainnya' },
];

export function matchCategoryFilter(category: string, filter: CategoryFilterKey): boolean {
  if (filter === 'all') return true;
  const c = (category || '').toLowerCase();
  if (filter === 'pestisida') return c === 'pestisida' || c === 'akarisida' || c === 'fungisida-hayati' || c === 'rodentisida' || c === 'moluskisida';
  if (filter === 'benih') return c === 'benih';
  if (filter === 'pupuk') return c.startsWith('pupuk');
  if (filter === 'zpt_perekat') return c === 'zpt' || c === 'perekat';
  return !['pestisida', 'akarisida', 'fungisida-hayati', 'rodentisida', 'moluskisida', 'benih', 'zpt', 'perekat'].includes(c) && !c.startsWith('pupuk');
}

export function getCategoryMeta(category: string): { label: string; bg: string; text: string; dot: string } {
  const c = (category || '').toLowerCase();
  if (c === 'benih') return { label: 'Benih', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: '#16a34a' };
  if (c === 'pestisida' || c === 'akarisida' || c === 'rodentisida' || c === 'moluskisida') {
    return { label: c.charAt(0).toUpperCase() + c.slice(1), bg: 'bg-red-50', text: 'text-red-700', dot: '#dc2626' };
  }
  if (c === 'fungisida-hayati') return { label: 'Fungisida Hayati', bg: 'bg-orange-50', text: 'text-orange-700', dot: '#ea580c' };
  if (c.startsWith('pupuk')) return { label: c.replace('-', ' ').replace(/\b\w/g, (l) => l.toUpperCase()), bg: 'bg-blue-50', text: 'text-blue-700', dot: '#2563eb' };
  if (c === 'zpt') return { label: 'ZPT', bg: 'bg-purple-50', text: 'text-purple-700', dot: '#9333ea' };
  if (c === 'perekat') return { label: 'Perekat', bg: 'bg-cyan-50', text: 'text-cyan-700', dot: '#0891b2' };
  if (c === 'pembenah tanah') return { label: 'Pembenah Tanah', bg: 'bg-amber-50', text: 'text-amber-700', dot: '#d97706' };
  return { label: category || 'Lainnya', bg: 'bg-slate-100', text: 'text-slate-700', dot: '#64748b' };
}

export const OBJECT_TYPE_META: Record<MapObjectType, { label: string; shortLabel: string; defaultColor: string; defaultW: number; defaultH: number; defaultLevels: number }> = {
  rack: { label: 'Rak Tinggi', shortLabel: 'Rak', defaultColor: '#15803d', defaultW: 4.0, defaultH: 1.2, defaultLevels: 4 },
  pallet: { label: 'Tumpukan Palet', shortLabel: 'Palet', defaultColor: '#d97706', defaultW: 2.2, defaultH: 2.2, defaultLevels: 3 },
  floor_zone: { label: 'Zona Lantai', shortLabel: 'Zona', defaultColor: '#0891b2', defaultW: 4.0, defaultH: 2.5, defaultLevels: 1 },
  landmark: { label: 'Patokan Visual', shortLabel: 'Patokan', defaultColor: '#64748b', defaultW: 2.2, defaultH: 1.0, defaultLevels: 1 },
};

export const PALETTE_COLORS = [
  '#15803d',
  '#16a34a',
  '#dc2626',
  '#ea580c',
  '#d97706',
  '#ca8a04',
  '#2563eb',
  '#0891b2',
  '#7c3aed',
  '#475569',
];

export function splitImageUrls(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('http://') || s.startsWith('https://'));
}
