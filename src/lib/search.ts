import Fuse from 'fuse.js';
import type { Product } from '../types';

export function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[,.\-_/()[\]:;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface SearchableProduct {
  product: Product;
  normName: string;
  normCategory: string;
  normUnit: string;
  normActive: string;
  normTag: string;
}

export function createProductSearcher(products: Product[]) {
  const indexed: SearchableProduct[] = products.map((p) => ({
    product: p,
    normName: normalizeText(p.name),
    normCategory: normalizeText(p.category),
    normUnit: normalizeText(p.unit),
    normActive: normalizeText(p.active_ingredients),
    normTag: normalizeText(p.tag),
  }));

  const fuse = new Fuse(indexed, {
    includeScore: true,
    shouldSort: true,
    threshold: 0.38,
    ignoreLocation: true,
    minMatchCharLength: 2,
    keys: [
      { name: 'normName', weight: 0.55 },
      { name: 'normActive', weight: 0.25 },
      { name: 'normCategory', weight: 0.08 },
      { name: 'normTag', weight: 0.07 },
      { name: 'normUnit', weight: 0.05 },
    ],
  });

  return function search(query: string): Product[] {
    const clean = normalizeText(query);
    if (!clean) return products;
    // 1) Cocok persis/awalan/substring lebih dulu (hasil yang bisa diprediksi),
    // 2) lalu hasil fuzzy (toleran typo) untuk sisanya.
    const tokens = clean.split(' ');
    const direct: { p: Product; rank: number; len: number }[] = [];
    for (const it of indexed) {
      const hay = `${it.normName} ${it.normActive} ${it.normTag}`;
      if (!tokens.every((t) => hay.includes(t))) continue;
      const n = it.normName;
      const rank = n === clean ? 0 : n.startsWith(clean) ? 1 : n.includes(clean) ? 2 : 3;
      direct.push({ p: it.product, rank, len: n.length });
    }
    direct.sort((a, b) => a.rank - b.rank || a.len - b.len);
    const seen = new Set(direct.map((d) => d.p.id));
    const fuzzy = fuse
      .search(clean)
      .map((r) => r.item.product)
      .filter((p) => !seen.has(p.id));
    return [...direct.map((d) => d.p), ...fuzzy];
  };
}
