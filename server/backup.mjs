import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR } from './db.mjs';

export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP_DAILY = 14;
const KEEP_PRE = 20;

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Snapshot konsisten dari SQLite (aman walau WAL aktif). Mengembalikan path file. */
export function makeBackup(label = 'manual') {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const safeLabel = label.replace(/[^a-z0-9-]/gi, '');
  const file = path.join(BACKUP_DIR, `gudang-${safeLabel}-${stamp()}.sqlite`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  prune(safeLabel);
  return file;
}

function prune(label) {
  const limit = label === 'daily' ? KEEP_DAILY : KEEP_PRE;
  const files = fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith(`gudang-${label}-`) && f.endsWith('.sqlite'))
    .sort();
  for (const f of files.slice(0, Math.max(0, files.length - limit))) {
    fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
  }
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.sqlite'))
    .map((f) => ({ name: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size }))
    .sort((a, b) => b.name.localeCompare(a.name));
}

/** Backup harian: jalankan saat start, lalu cek tiap 6 jam. */
export function startDailyBackup() {
  const run = () => {
    try {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
      const today = stamp().slice(0, 8);
      const has = fs.readdirSync(BACKUP_DIR).some((f) => f.startsWith(`gudang-daily-${today}`));
      if (!has) console.log('  Backup harian:', makeBackup('daily'));
    } catch (err) {
      console.error('Backup harian gagal:', err.message);
    }
  };
  run();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}
