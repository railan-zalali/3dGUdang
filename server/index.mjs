import express from 'express';
import cors from 'cors';
import multer from 'multer';
import * as XLSX from 'xlsx';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { db, ROOT_DIR, IMAGE_CACHE_DIR, DEFAULT_WAREHOUSE_ID, STARTER_OBJECTS } from './db.mjs';
import { makeBackup, listBackups, startDailyBackup, BACKUP_DIR } from './backup.mjs';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// CORS: hanya localhost & alamat jaringan privat (LAN)
function isLanHost(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true;
  const m = hostname.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    try { return cb(null, isLanHost(new URL(origin).hostname)); } catch { return cb(null, false); }
  },
}));
app.use(express.json({ limit: '5mb' }));

// Mode lihat (/lihat) tidak mengirim header admin -> semua perubahan data ditolak.
// Ini pencegah salah ketuk/salah akses, BUKAN autentikasi.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-admin-mode') === '1') return next();
  res.status(403).json({ error: 'Mode lihat: perubahan data hanya bisa dilakukan dari halaman admin.' });
});

// Helper: hash URL -> local cache filename
function cacheFileForUrl(rawUrl) {
  const hash = crypto.createHash('sha1').update(rawUrl).digest('hex');
  const extMatch = rawUrl.split('?')[0].match(/\.(webp|jpg|jpeg|png|gif)$/i);
  const ext = extMatch ? extMatch[0].toLowerCase() : '.webp';
  return path.join(IMAGE_CACHE_DIR, `${hash}${ext}`);
}

function isAllowedImageUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    // Cegah SSRF: tolak localhost/IP privat (DNS yang me-resolve ke IP privat belum dicek)
    return !isLanHost(parsed.hostname) && !/^(169\.254\.|0\.)/.test(parsed.hostname) && !parsed.hostname.endsWith('.local');
  } catch {
    return false;
  }
}

async function fetchAndCacheImage(rawUrl) {
  if (!isAllowedImageUrl(rawUrl)) return null;
  const filePath = cacheFileForUrl(rawUrl);
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
    return filePath;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(rawUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) return null;
    fs.writeFileSync(filePath, buf);
    return filePath;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// --- API: Health & Network Info ---
app.get('/api/info', (_req, res) => {
  const ips = getLanIps();
  const totalProducts = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  const mappedProducts = db.prepare('SELECT COUNT(*) AS cnt FROM products WHERE object_id IS NOT NULL').get().cnt;
  res.json({
    lanUrls: ips.map((ip) => `http://${ip}:${PORT}`),
    port: PORT,
    totalProducts,
    mappedProducts,
    unmappedProducts: totalProducts - mappedProducts,
  });
});

// --- API: Image Cache Proxy (Hybrid Offline/Online) ---
app.get('/api/image-cache', async (req, res) => {
  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl || !isAllowedImageUrl(rawUrl)) {
    return res.status(400).send('Invalid image URL');
  }
  const filePath = cacheFileForUrl(rawUrl);
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(filePath);
  }
  const fetched = await fetchAndCacheImage(rawUrl);
  if (fetched) {
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(fetched);
  }
  return res.status(404).send('Image unavailable offline');
});

app.get('/api/image-cache/status', (_req, res) => {
  const rows = db.prepare("SELECT image_url FROM products WHERE image_url IS NOT NULL AND image_url != ''").all();
  const uniqueUrls = new Set();
  for (const r of rows) {
    for (const part of String(r.image_url).split(';')) {
      const clean = part.trim();
      if (isAllowedImageUrl(clean)) uniqueUrls.add(clean);
    }
  }
  let cachedCount = 0;
  for (const u of uniqueUrls) {
    const f = cacheFileForUrl(u);
    if (fs.existsSync(f) && fs.statSync(f).size > 0) cachedCount++;
  }
  res.json({ totalUrls: uniqueUrls.size, cachedCount });
});

app.post('/api/image-cache/warm', async (_req, res) => {
  const rows = db.prepare("SELECT image_url FROM products WHERE image_url IS NOT NULL AND image_url != ''").all();
  const uniqueUrls = [];
  const seen = new Set();
  for (const r of rows) {
    for (const part of String(r.image_url).split(';')) {
      const clean = part.trim();
      if (isAllowedImageUrl(clean) && !seen.has(clean)) {
        seen.add(clean);
        uniqueUrls.push(clean);
      }
    }
  }

  let cached = 0;
  let downloaded = 0;
  let failed = 0;
  const concurrency = 6;
  let idx = 0;

  async function worker() {
    while (idx < uniqueUrls.length) {
      const current = uniqueUrls[idx++];
      const fp = cacheFileForUrl(current);
      if (fs.existsSync(fp) && fs.statSync(fp).size > 0) {
        cached++;
        continue;
      }
      const result = await fetchAndCacheImage(current);
      if (result) {
        downloaded++;
        cached++;
      } else {
        failed++;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  res.json({ totalUrls: uniqueUrls.length, cachedCount: cached, downloaded, failed });
});

// --- API: Warehouses ---
app.get('/api/warehouses', (_req, res) => {
  const rows = db.prepare('SELECT * FROM warehouses ORDER BY rowid ASC').all();
  res.json(rows);
});

app.post('/api/warehouses', (req, res) => {
  const { name, width_m = 20, length_m = 15 } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Nama gudang wajib diisi' });
  }
  const id = `wh-${Date.now()}`;
  db.prepare('INSERT INTO warehouses (id, name, width_m, length_m) VALUES (?, ?, ?, ?)').run(
    id,
    String(name).trim(),
    Number(width_m) || 20,
    Number(length_m) || 15
  );
  res.status(201).json(db.prepare('SELECT * FROM warehouses WHERE id = ?').get(id));
});

app.patch('/api/warehouses/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM warehouses WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Gudang tidak ditemukan' });
  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  const width_m = req.body.width_m !== undefined ? Math.max(6, Number(req.body.width_m) || 20) : existing.width_m;
  const length_m = req.body.length_m !== undefined ? Math.max(6, Number(req.body.length_m) || 15) : existing.length_m;
  db.prepare('UPDATE warehouses SET name = ?, width_m = ?, length_m = ? WHERE id = ?').run(name, width_m, length_m, id);
  res.json(db.prepare('SELECT * FROM warehouses WHERE id = ?').get(id));
});

// --- API: Map Objects ---
app.get('/api/map-objects', (req, res) => {
  const warehouseId = String(req.query.warehouseId || DEFAULT_WAREHOUSE_ID);
  const rows = db.prepare('SELECT * FROM map_objects WHERE warehouse_id = ? ORDER BY rowid ASC').all(warehouseId);
  res.json(rows);
});

app.post('/api/map-objects', (req, res) => {
  const b = req.body || {};
  const id = b.id || `${b.type || 'obj'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const warehouseId = b.warehouse_id || DEFAULT_WAREHOUSE_ID;
  const type = ['rack', 'pallet', 'floor_zone', 'landmark'].includes(b.type) ? b.type : 'rack';
  const name = String(b.name || 'Objek Baru').trim();
  const visual_note = String(b.visual_note || '');
  const color = String(b.color || '#15803d');
  const x = Number(b.x ?? 2);
  const y = Number(b.y ?? 2);
  const width = Math.max(0.5, Number(b.width ?? (type === 'rack' ? 3.5 : type === 'pallet' ? 2 : 3)));
  const height = Math.max(0.5, Number(b.height ?? (type === 'rack' ? 1.2 : type === 'pallet' ? 2 : 2)));
  const rotation = Number(b.rotation) === 90 ? 90 : 0;
  const levels_count = type === 'landmark' || type === 'floor_zone' ? 1 : Math.min(6, Math.max(1, Number(b.levels_count || (type === 'rack' ? 4 : 2))));

  db.prepare(`
    INSERT INTO map_objects (id, warehouse_id, type, name, visual_note, color, x, y, width, height, rotation, levels_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, warehouseId, type, name, visual_note, color, x, y, width, height, rotation, levels_count);

  res.status(201).json(db.prepare('SELECT * FROM map_objects WHERE id = ?').get(id));
});

app.patch('/api/map-objects/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM map_objects WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Objek peta tidak ditemukan' });

  const b = req.body || {};
  const next = {
    name: b.name !== undefined ? String(b.name).trim() : existing.name,
    visual_note: b.visual_note !== undefined ? String(b.visual_note) : existing.visual_note,
    color: b.color !== undefined ? String(b.color) : existing.color,
    x: b.x !== undefined ? Number(b.x) : existing.x,
    y: b.y !== undefined ? Number(b.y) : existing.y,
    width: b.width !== undefined ? Math.max(0.5, Number(b.width)) : existing.width,
    height: b.height !== undefined ? Math.max(0.5, Number(b.height)) : existing.height,
    rotation: b.rotation !== undefined ? (Number(b.rotation) === 90 ? 90 : 0) : existing.rotation,
    levels_count: b.levels_count !== undefined
      ? (existing.type === 'landmark' || existing.type === 'floor_zone' ? 1 : Math.min(6, Math.max(1, Number(b.levels_count))))
      : existing.levels_count,
  };

  db.prepare(`
    UPDATE map_objects
    SET name = ?, visual_note = ?, color = ?, x = ?, y = ?, width = ?, height = ?, rotation = ?, levels_count = ?
    WHERE id = ?
  `).run(
    next.name, next.visual_note, next.color, next.x, next.y, next.width, next.height,
    next.rotation, next.levels_count, id
  );

  // Clamp products whose level_number exceeds new levels_count
  db.prepare('UPDATE products SET level_number = ? WHERE object_id = ? AND level_number > ?').run(
    next.levels_count,
    id,
    next.levels_count
  );

  res.json(db.prepare('SELECT * FROM map_objects WHERE id = ?').get(id));
});

app.post('/api/map-objects/clear', (req, res) => {
  const warehouseId = String(req.body?.warehouse_id || DEFAULT_WAREHOUSE_ID);
  try { makeBackup('pre-clear'); } catch (e) { return res.status(500).json({ error: `Backup gagal: ${e.message}` }); }
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      UPDATE products
      SET object_id = NULL, level_number = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE object_id IN (SELECT id FROM map_objects WHERE warehouse_id = ?)
    `).run(warehouseId);
    const info = db.prepare('DELETE FROM map_objects WHERE warehouse_id = ?').run(warehouseId);
    db.exec('COMMIT;');
    res.json({ ok: true, deletedCount: info.changes });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/map-objects/seed-starter', (req, res) => {
  const warehouseId = String(req.body?.warehouse_id || DEFAULT_WAREHOUSE_ID);
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM map_objects WHERE warehouse_id = ?').get(warehouseId).cnt;
  if (existing > 0) {
    return res.status(409).json({ error: 'Kosongkan layout terlebih dahulu sebelum memulihkan denah contoh.' });
  }
  const insertObj = db.prepare(`
    INSERT INTO map_objects (id, warehouse_id, type, name, visual_note, color, x, y, width, height, rotation, levels_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  db.exec('BEGIN TRANSACTION;');
  try {
    for (const o of STARTER_OBJECTS) {
      const id = warehouseId === DEFAULT_WAREHOUSE_ID ? o.id : `${warehouseId}-${o.id}`;
      insertObj.run(
        id, warehouseId, o.type, o.name, o.visual_note, o.color,
        o.x, o.y, o.width, o.height, o.rotation, o.levels_count
      );
    }
    db.exec('COMMIT;');
    res.json({ ok: true, count: STARTER_OBJECTS.length });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/map-objects/:id', (req, res) => {
  const { id } = req.params;
  db.prepare('UPDATE products SET object_id = NULL, level_number = NULL WHERE object_id = ?').run(id);
  const info = db.prepare('DELETE FROM map_objects WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Objek tidak ditemukan' });
  res.json({ deleted: true, id });
});

// --- API: Products ---
app.get('/api/products', (_req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY name ASC').all();
  res.json(rows);
});

// Pastikan objek ada dan tingkat rak tidak melebihi levels_count
function validatePlacement(objectId, level) {
  const obj = db.prepare('SELECT levels_count FROM map_objects WHERE id = ?').get(objectId);
  if (!obj) return { error: 'Objek peta tujuan tidak ditemukan' };
  const n = Math.floor(Number(level) || 1);
  if (n < 1 || n > obj.levels_count) return { error: `Tingkat harus 1–${obj.levels_count}` };
  return { level: n };
}

app.post('/api/products', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Nama produk wajib diisi' });
  const id = b.id && String(b.id).trim()
    ? String(b.id).trim()
    : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);

  const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
  if (existing) return res.status(409).json({ error: 'ID produk sudah ada' });
  const placeCheck = b.object_id ? validatePlacement(b.object_id, b.level_number) : null;
  if (placeCheck?.error) return res.status(400).json({ error: placeCheck.error });

  db.prepare(`
    INSERT INTO products (id, name, category, unit, tag, active_ingredients, image_url, object_id, level_number)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name,
    String(b.category || 'lainnya').trim().toLowerCase(),
    String(b.unit || '').trim(),
    String(b.tag || '').trim(),
    String(b.active_ingredients || '').trim(),
    String(b.image_url || '').trim(),
    b.object_id || null,
    placeCheck ? placeCheck.level : null
  );

  res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
});

app.patch('/api/products/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Produk tidak ditemukan' });

  const b = req.body || {};
  const objectId = b.object_id !== undefined ? (b.object_id || null) : existing.object_id;
  let levelNumber = existing.level_number;
  if (objectId === null) {
    levelNumber = null;
  } else {
    const check = validatePlacement(
      objectId,
      b.level_number !== undefined ? b.level_number : (b.object_id !== undefined ? 1 : levelNumber || 1)
    );
    if (check.error) return res.status(400).json({ error: check.error });
    levelNumber = check.level;
  }

  db.prepare(`
    UPDATE products
    SET name = ?, category = ?, unit = ?, tag = ?, active_ingredients = ?, image_url = ?,
        object_id = ?, level_number = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    b.name !== undefined ? String(b.name).trim() : existing.name,
    b.category !== undefined ? String(b.category).trim().toLowerCase() : existing.category,
    b.unit !== undefined ? String(b.unit).trim() : existing.unit,
    b.tag !== undefined ? String(b.tag).trim() : existing.tag,
    b.active_ingredients !== undefined ? String(b.active_ingredients).trim() : existing.active_ingredients,
    b.image_url !== undefined ? String(b.image_url).trim() : existing.image_url,
    objectId,
    levelNumber,
    id
  );

  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
});

app.delete('/api/products/:id', (req, res) => {
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Produk tidak ditemukan' });
  res.json({ deleted: true, id: req.params.id });
});

// Clear all placements (useful if admin wants to map from scratch)
app.post('/api/products/reset-placements', (_req, res) => {
  try { makeBackup('pre-reset'); } catch (e) { return res.status(500).json({ error: `Backup gagal: ${e.message}` }); }
  db.prepare('UPDATE products SET object_id = NULL, level_number = NULL, updated_at = CURRENT_TIMESTAMP').run();
  res.json({ ok: true });
});

// --- API: Backup ---
app.get('/api/backups', (_req, res) => res.json(listBackups()));
app.get('/api/backup/download', (_req, res) => {
  try {
    const file = makeBackup('manual');
    res.download(file, path.basename(file));
  } catch (err) {
    res.status(500).json({ error: `Backup gagal: ${err.message}` });
  }
});

// --- API: Excel (.xlsx / .csv) Import (Upsert preserving existing locations) ---
app.post('/api/import-excel', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File Excel (.xlsx) wajib dipilih' });
  try {
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    const findStmt = db.prepare('SELECT id, object_id, level_number FROM products WHERE id = ?');
    const insertStmt = db.prepare(`
      INSERT INTO products (id, name, category, unit, tag, active_ingredients, image_url, object_id, level_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)
    `);
    const updateStmt = db.prepare(`
      UPDATE products
      SET name = ?, category = ?, unit = ?, tag = ?, active_ingredients = ?, image_url = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    db.exec('BEGIN TRANSACTION;');
    try {
      for (const row of rows) {
        const id = String(row.id || row.ID || '').trim();
        const name = String(row.name || row.Nama || row.nama || '').replace(/\s+/g, ' ').trim();
        if (!id || !name) {
          skipped++;
          continue;
        }
        const category = String(row.category || row.Kategori || 'lainnya').trim().toLowerCase();
        const unit = String(row.unit || row.Kemasan || row.Satuan || '').trim();
        const tag = String(row.tag || '').trim();
        const activeIngredients = String(row.activeIngredients || row.active_ingredients || row['Bahan Aktif'] || '').trim();
        const imageUrl = String(row.images || row.image_url || row.foto || '').trim();

        const existing = findStmt.get(id);
        if (existing) {
          updateStmt.run(name, category, unit, tag, activeIngredients, imageUrl, id);
          updated++;
        } else {
          insertStmt.run(id, name, category, unit, tag, activeIngredients, imageUrl);
          inserted++;
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    res.json({ ok: true, sheet: firstSheetName, totalRows: rows.length, inserted, updated, skipped });
  } catch (err) {
    res.status(400).json({ error: `Gagal membaca file Excel: ${err.message}` });
  }
});

// --- API: Export Excel with mapped locations ---
app.get('/api/export-excel', (_req, res) => {
  const rows = db.prepare(`
    SELECT
      p.id, p.name, p.category, p.unit, p.tag, p.active_ingredients AS activeIngredients,
      p.image_url AS images,
      m.name AS lokasi_objek,
      p.level_number AS tingkat_rak,
      m.visual_note AS catatan_visual
    FROM products p
    LEFT JOIN map_objects m ON p.object_id = m.id
    ORDER BY p.name ASC
  `).all();

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'PetaProduk');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="tanimakmur-peta-lokasi.xlsx"');
  res.send(buf);
});

// --- Serve built Vite SPA in production ---
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

app.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`\n================================================`);
  console.log(`  Peta Gudang Visual — Tani Makmur (LAN-First)`);
  console.log(`================================================`);
  console.log(`  Lokal : http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  Wi-Fi : http://${ip}:${PORT}`);
  }
  console.log(`================================================\n`);
  startDailyBackup();
});
