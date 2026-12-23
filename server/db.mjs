import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_PART_1 } from './seed-part1.mjs';
import { SEED_PART_2 } from './seed-part2.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const IMAGE_CACHE_DIR = path.join(DATA_DIR, 'image-cache');
const DB_PATH = path.join(DATA_DIR, 'gudang.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(IMAGE_CACHE_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS warehouses (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    width_m REAL DEFAULT 20,
    length_m REAL DEFAULT 15
  );

  CREATE TABLE IF NOT EXISTS map_objects (
    id TEXT PRIMARY KEY,
    warehouse_id TEXT NOT NULL,
    type TEXT NOT NULL,         -- 'rack' | 'pallet' | 'floor_zone' | 'landmark'
    name TEXT NOT NULL,
    visual_note TEXT DEFAULT '',
    color TEXT DEFAULT '#15803d',
    x REAL NOT NULL,
    y REAL NOT NULL,
    width REAL NOT NULL,
    height REAL NOT NULL,
    rotation INTEGER DEFAULT 0, -- 0 | 90 (determines front face; width/height always in world X/Y)
    levels_count INTEGER DEFAULT 1,
    FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'lainnya',
    unit TEXT DEFAULT '',
    tag TEXT DEFAULT '',
    active_ingredients TEXT DEFAULT '',
    image_url TEXT DEFAULT '',
    object_id TEXT,
    level_number INTEGER,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (object_id) REFERENCES map_objects(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_products_object_id ON products(object_id);
  CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
  CREATE INDEX IF NOT EXISTS idx_map_objects_warehouse ON map_objects(warehouse_id);
`);

export const DEFAULT_WAREHOUSE_ID = 'gudang-utama';

export const STARTER_OBJECTS = [
  // Landmarks
  {
    id: 'lm-pintu',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'landmark',
    name: 'Pintu Masuk',
    visual_note: 'Rolling door hijau depan, jalur bongkar muat utama',
    color: '#64748b',
    x: 8.5,
    y: 14.0,
    width: 3.5,
    height: 1.0,
    rotation: 0,
    levels_count: 1,
  },
  {
    id: 'lm-meja-admin',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'landmark',
    name: 'Meja Admin',
    visual_note: 'Sebelah kanan pintu masuk, ada komputer kasir & kipas angin',
    color: '#0ea5e9',
    x: 13.0,
    y: 12.2,
    width: 2.6,
    height: 1.3,
    rotation: 0,
    levels_count: 1,
  },
  {
    id: 'lm-tiang-1',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'landmark',
    name: 'Tiang A',
    visual_note: 'Tiang beton abu-abu tengah kiri dekat lorong',
    color: '#475569',
    x: 7.5,
    y: 6.5,
    width: 0.7,
    height: 0.7,
    rotation: 0,
    levels_count: 1,
  },
  {
    id: 'lm-tiang-2',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'landmark',
    name: 'Tiang B',
    visual_note: 'Tiang beton tengah kanan dekat area pupuk',
    color: '#475569',
    x: 13.0,
    y: 6.5,
    width: 0.7,
    height: 0.7,
    rotation: 0,
    levels_count: 1,
  },
  // Racks (High shelving)
  {
    id: 'rak-benih-1',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'rack',
    name: 'Rak Benih Sayuran',
    visual_note: 'Rak besi hijau tepat di kiri dinding depan, dekat pintu masuk',
    color: '#16a34a',
    x: 1.0,
    y: 8.5,
    width: 1.2,
    height: 4.5,
    rotation: 90,
    levels_count: 5,
  },
  {
    id: 'rak-benih-2',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'rack',
    name: 'Rak Benih Cabai & Tomat',
    visual_note: 'Sebelah utara Rak Benih Sayuran, kotak warna biru & merah',
    color: '#15803d',
    x: 1.0,
    y: 2.0,
    width: 1.2,
    height: 5.0,
    rotation: 90,
    levels_count: 5,
  },
  {
    id: 'rak-pestisida-a',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'rack',
    name: 'Rak Pestisida A (Insektisida)',
    visual_note: 'Lorong tengah kiri, menghadap ke lorong utama. Botol 100ml–1L',
    color: '#dc2626',
    x: 4.5,
    y: 2.0,
    width: 1.4,
    height: 6.5,
    rotation: 90,
    levels_count: 4,
  },
  {
    id: 'rak-pestisida-b',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'rack',
    name: 'Rak Pestisida B (Fungisida & Herbisida)',
    visual_note: 'Berhadapan dengan Rak Pestisida A, sisi kanan Tiang A',
    color: '#ea580c',
    x: 8.5,
    y: 1.5,
    width: 4.5,
    height: 1.3,
    rotation: 0,
    levels_count: 4,
  },
  {
    id: 'rak-pupuk-kecil',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'rack',
    name: 'Rak Pupuk Kemasan & ZPT',
    visual_note: 'Tepat di belakang Meja Admin, botol & bungkus 500gr–2kg',
    color: '#2563eb',
    x: 14.5,
    y: 2.0,
    width: 4.2,
    height: 1.3,
    rotation: 0,
    levels_count: 4,
  },
  // Pallets (Heavy sacks)
  {
    id: 'palet-urea',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'pallet',
    name: 'Palet Urea & NPK A',
    visual_note: 'Palet kayu biru belakang kanan, tumpukan sak 50 kg',
    color: '#d97706',
    x: 14.5,
    y: 5.5,
    width: 2.2,
    height: 2.2,
    rotation: 0,
    levels_count: 3,
  },
  {
    id: 'palet-fosfat',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'pallet',
    name: 'Palet KCL & TSP B',
    visual_note: 'Sebelah kanan Palet Urea, dekat dinding timur',
    color: '#ca8a04',
    x: 17.2,
    y: 5.5,
    width: 2.2,
    height: 2.2,
    rotation: 0,
    levels_count: 3,
  },
  // Floor Zone
  {
    id: 'zona-dolomit',
    warehouse_id: DEFAULT_WAREHOUSE_ID,
    type: 'floor_zone',
    name: 'Zona Lantai Dolomit & Sak Besar',
    visual_note: 'Garis lantai kuning pojok kanan belakang dekat jalur troli',
    color: '#0891b2',
    x: 14.5,
    y: 8.8,
    width: 4.8,
    height: 2.6,
    rotation: 0,
    levels_count: 1,
  },
];

// Starter placements (~28 real products so search/2D/3D/inspector immediately shine)
const STARTER_PLACEMENTS = {
  // Rak Benih Sayuran
  'kangkung-shanghai': ['rak-benih-1', 1],
  'kangkug-bisi': ['rak-benih-1', 2],
  'kangkung-bangkok': ['rak-benih-1', 2],
  'bayam-maestro-500gr': ['rak-benih-1', 3],
  'bayam-retina-500gr': ['rak-benih-1', 3],
  'sawi-larissa': ['rak-benih-1', 4],
  'pakcoy-emone-15-gr': ['rak-benih-1', 4],
  'seledri-bamby-50gr': ['rak-benih-1', 5],
  // Rak Benih Cabai & Tomat
  'cabai-keriting-tm-999': ['rak-benih-2', 2],
  'cabai-rawit-ori-212': ['rak-benih-2', 2],
  'cabai-pilar': ['rak-benih-2', 3],
  'tomat-servo': ['rak-benih-2', 4],
  'tomat-nona': ['rak-benih-2', 4],
  'timun-bandana': ['rak-benih-2', 1],
  // Rak Pestisida A (Insektisida)
  'abacel-18-ec-1l': ['rak-pestisida-a', 1],
  'abacel-18-ec-250-ml': ['rak-pestisida-a', 2],
  'abacel-18-ec-100-ml': ['rak-pestisida-a', 3],
  'emacel-1l': ['rak-pestisida-a', 1],
  'alika-247-zc-100-ml': ['rak-pestisida-a', 3],
  'curacron-500-ec-100ml': ['rak-pestisida-a', 3],
  'prevathon-50-sc,-250-ml': ['rak-pestisida-a', 2],
  'regent-50-sc,-250-ml': ['rak-pestisida-a', 2],
  'sumo-50-ec-100-ml': ['rak-pestisida-a', 4],
  // Rak Pestisida B (Fungisida & Herbisida)
  'amistar-top-325-sc,-250-ml': ['rak-pestisida-b', 2],
  'score-250-ec,-250-ml': ['rak-pestisida-b', 2],
  'round-up-486-sl-200ml': ['rak-pestisida-b', 1],
  'gramoxon-276-sl,-1-ltr': ['rak-pestisida-b', 1],
  'antracol-70-wp,-1-kg': ['rak-pestisida-b', 3],
  // Rak Pupuk Kemasan & ZPT
  'kno3-merah,-2-kg': ['rak-pupuk-kecil', 1],
  'meroke-mkp,-1-kg': ['rak-pupuk-kecil', 2],
  'calsiblue-emulsion,-1-kg': ['rak-pupuk-kecil', 2],
  'atonik-6.5l,-500-ml': ['rak-pupuk-kecil', 3],
  'em-4,-1-ltr': ['rak-pupuk-kecil', 1],
  'vitaflex,-500-gr': ['rak-pupuk-kecil', 4],
  // Palet & Zona Lantai
  'npk-16:16:16,-50-kg': ['palet-urea', 1],
  'npk-15:15:15,-50-kg': ['palet-urea', 2],
  'nitrea,-50-kg': ['palet-urea', 3],
  'kcl,-50-kg': ['palet-fosfat', 1],
  'fertiphos,-50-kg': ['palet-fosfat', 2],
  'za-non-subsidi,-50-kg': ['palet-fosfat', 3],
  'dolomit,-50-kg': ['zona-dolomit', 1],
  'pupuk-urea-prill-50kg': ['zona-dolomit', 1],
};

function seedIfNeeded() {
  const whCount = db.prepare('SELECT COUNT(*) AS cnt FROM warehouses').get().cnt;
  if (whCount === 0) {
    db.prepare('INSERT INTO warehouses (id, name, width_m, length_m) VALUES (?, ?, ?, ?)').run(
      DEFAULT_WAREHOUSE_ID,
      'Gudang Utama Tani Makmur',
      20,
      15
    );
  }

  const objCount = db.prepare('SELECT COUNT(*) AS cnt FROM map_objects').get().cnt;
  if (objCount === 0) {
    const insertObj = db.prepare(`
      INSERT INTO map_objects (id, warehouse_id, type, name, visual_note, color, x, y, width, height, rotation, levels_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const o of STARTER_OBJECTS) {
      insertObj.run(
        o.id, o.warehouse_id, o.type, o.name, o.visual_note, o.color,
        o.x, o.y, o.width, o.height, o.rotation, o.levels_count
      );
    }
  }

  const prodCount = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  if (prodCount === 0) {
    const allSeed = [...SEED_PART_1, ...SEED_PART_2];
    const insertProd = db.prepare(`
      INSERT OR IGNORE INTO products (id, name, category, unit, tag, active_ingredients, image_url, object_id, level_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    db.exec('BEGIN TRANSACTION;');
    try {
      for (const p of allSeed) {
        const placement = STARTER_PLACEMENTS[p.id];
        insertProd.run(
          p.id,
          p.name,
          p.category,
          p.unit,
          p.tag || '',
          p.active_ingredients || '',
          p.image_url || '',
          placement ? placement[0] : null,
          placement ? placement[1] : null
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
    console.log(`[DB] Seeded ${allSeed.length} products and ${STARTER_OBJECTS.length} starter map objects.`);
  }
}

seedIfNeeded();

export function getAllProductsSeed() {
  return [...SEED_PART_1, ...SEED_PART_2];
}
