# Product Requirements Document (PRD)
## Sistem Peta Lokasi Gudang Visual — Tani Makmur (V1.0)

**Versi:** 1.0  
**Target Pengguna:** Admin Gudang (Utama), Atasan & Tukang Angkut (Sekunder / Referensi Visual)  
**Platform:** Web App Lokal (LAN-First — Responsif untuk HP, Laptop, dan PC)

---

## 1. Latar Belakang & Tujuan

### Masalah Utama
Lokasi lebih dari 300 jenis produk pertanian (Benih, Pestisida, Pupuk, dll.) saat ini hanya tersimpan di ingatan admin gudang (*tribal knowledge*). Ketika atasan atau tukang angkut menanyakan letak suatu barang, admin harus mengingat secara manual atau mengecek fisik gudang. Jika admin berhalangan, operasional pencarian barang terhambat.

### Solusi
Membangun aplikasi web lokal (berjalan di jaringan Wi-Fi/LAN gudang) yang memetakan setiap produk ke titik penyimpanan spesifik secara visual (**Hybrid 2D Drag-and-Drop Editor + 3D Perspective View**), dilengkapi patokan visual lapangan dan pencarian cerdas yang toleran terhadap salah ketik (*typo*).

### Batasan Ruang Lingkup (Out of Scope V1)
* Tidak mencakup manajemen jumlah stok (*inventory* / kartu stok masuk-keluar / *stock opname*).
* Tidak mencakup fitur kasir (POS), harga jual, atau manajemen supplier.
* Fokus 100% pada kecepatan menjawab pertanyaan: **"Barang X diletakkan di mana?"**

---

## 2. Analisis Data Awal (`tanimakmur-produk-2026-12-22.xlsx`)
* **Volume Data:** 306 produk unik (didominasi Pestisida: 124, Benih: 119, Pupuk: 34, dan lainnya).
* **Variasi Fisik Kemasan:** Mulai dari `pack` (10–20 gr) di rak kecil bertingkat, `botol` (50 ml–1 L) di rak sedang, hingga `sak` (50 kg) di tumpukan palet atau zona lantai.
* **Ketersediaan Foto:** 44,1% produk sudah memiliki URL foto kemasan (ditampilkan sebagai bantuan visual agar tukang angkut tidak salah ambil).
* **Karakteristik Penamaan:** Terdapat variasi tanda baca, spasi ganda, dan potensi *typo* saat pencarian (misal: *"Kangkug Bisi"* vs *"Kangkung Bisi"*).

---

## 3. Aturan Bisnis & Relasi Data
1. **1 Produk = 1 Lokasi (*Single Location*):** Satu jenis produk hanya menempati satu titik penyimpanan pada satu waktu. Memindahkan barang otomatis menghapusnya dari lokasi lama.
2. **1 Slot = Banyak Produk (*Multi-Product per Slot*):** Satu tingkat rak, satu palet, atau satu zona lantai dapat menampung berbagai jenis produk sekaligus.
3. **Patokan Visual Tanpa Label Wajib:** Karena gudang belum menggunakan stiker kode rak fisik, peta mendukung objek **Patokan/Landmark** (Pintu Masuk, Meja Admin, Tiang, Lorong) serta **Catatan Visual** pada setiap rak/zona.

---

## 4. Alur Pengguna Utama (User Flows)

| Alur | Perangkat Utama | Target Waktu | Langkah Singkat |
| :--- | :--- | :--- | :--- |
| **1. Cari Lokasi Barang** | HP / PC | **≤ 5 detik** | Ketik sebagian nama/bahan aktif → Pilih hasil → Peta *highlight* objek tujuan + tampilkan tingkat rak, foto kemasan, dan patokan visual. |
| **2. Pindah Lokasi Barang** | HP / PC | **≤ 10 detik** | Pilih barang → Klik **"Pindah"** → Ketuk rak/palet tujuan di peta 2D → Pilih tingkat rak → Tersimpan otomatis. |
| **3. Edit Denah Gudang** | PC / Laptop | Fleksibel | Aktifkan **"Mode Edit Layout"** → *Drag & drop* geser objek, putar, ubah ukuran, atau tambah rak/patokan → Klik **Selesai Edit**. |
| **4. Import Data Excel** | PC / Laptop | **≤ 1 menit** | Upload file `.xlsx` → Sistem melakukan *upsert* berdasarkan `id` (produk baru masuk daftar *"Belum Ditempatkan"*, lokasi produk lama tetap aman). |

---

## 5. Spesifikasi Fitur (Functional Requirements)

### A. Fitur Wajib (MVP — Fase 1)
1. **Pencarian Cerdas (*Instant Fuzzy Search*)**
   * Mencari berdasarkan `name`, `category`, `unit`, dan `activeIngredients`.
   * Toleran terhadap *typo*, tanda baca, dan spasi ganda.
   * Filter cepat per kategori + tab khusus **"Belum Ditempatkan"**.
2. **Kanvas Peta 2D Interaktif (Mode Lihat & Mode Edit)**
   * **Mode Lihat (Default):** Aman dari salah geser. Klik objek untuk melihat daftar barang di dalamnya.
   * **Mode Edit Layout (*Drag & Drop*):**
     * Mendukung 4 tipe objek: **Rak Tinggi (`rack`)**, **Tumpukan Palet (`pallet`)**, **Zona Lantai (`floor_zone`)**, dan **Patokan Visual (`landmark`)**.
     * Mendukung *snap-to-grid*, *rotate* (0°/90°), *resize*, pengaturan jumlah tingkat vertikal (1–6 tingkat), warna pembeda, dan catatan visual.
3. **Inspektor Vertikal Rak & Kartu Lokasi Visual**
   * Menampilkan potongan vertikal rak (Tingkat 1 paling bawah s.d. Tingkat N paling atas) dengan sorotan (*highlight*) pada tingkat tempat barang berada.
   * Menampilkan foto produk, catatan patokan visual, dan daftar produk lain yang berada di slot yang sama.
4. **Mode Tampilan 3D (*3D Perspective View*)**
   * Tombol *toggle* `2D / 3D` yang merender denah 2D menjadi model rak/palet 3D interaktif (bisa diputar & di-*zoom*).
   * Tingkat rak spesifik tempat barang dicari akan menyala (*glowing highlight*) di tampilan 3D.
5. **Import & Sinkronisasi Excel (`.xlsx`)**
   * Membaca struktur kolom file Tani Makmur (`id`, `name`, `category`, `unit`, `activeIngredients`, `images`).
   * Mendukung tambah/edit produk manual satuan.

### B. Pengembangan Lanjutan (Fase 2 — Opsional)
* Lampiran foto fisik rak langsung dari kamera HP.
* Mode *Read-Only* khusus untuk HP tukang angkut/atasan.
* Cetak label kode rak / QR Code jika suatu saat diperlukan.

---

## 6. Arsitektur Teknis & Skema Database

### Arsitektur Jaringan (LAN-First)
* Server aplikasi berjalan lokal di 1 PC/Laptop utama admin di gudang (terhubung ke router Wi-Fi gudang).
* Perangkat lain (HP admin, laptop lain) mengakses via browser menggunakan IP lokal (contoh: `http://192.168.1.10:3000`).
* Tetap beroperasi 100% meskipun koneksi internet terputus.

### Rekomendasi Tech Stack
* **Frontend:** React + TypeScript + Vite + Tailwind CSS
* **Kanvas 2D:** Konva.js (`react-konva`)
* **Visualisasi 3D:** Three.js (`@react-three/fiber`)
* **Fuzzy Search:** Fuse.js
* **Backend & Database:** Node.js (Express/Fastify) + SQLite (`better-sqlite3`)
* **Excel Parser:** SheetJS (`xlsx`)

### Skema Database Inti (SQLite)
```sql
CREATE TABLE warehouses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  width_m REAL DEFAULT 20,
  length_m REAL DEFAULT 15
);

CREATE TABLE map_objects (
  id TEXT PRIMARY KEY,
  warehouse_id TEXT NOT NULL,
  type TEXT NOT NULL,         -- 'rack' | 'pallet' | 'floor_zone' | 'landmark'
  name TEXT NOT NULL,
  visual_note TEXT,           -- Patokan mata di lapangan
  color TEXT DEFAULT '#3b82f6',
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  rotation INTEGER DEFAULT 0, -- 0, 90
  levels_count INTEGER DEFAULT 1
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,
  unit TEXT,
  active_ingredients TEXT,
  image_url TEXT,
  object_id TEXT,             -- NULL jika belum ditempatkan
  level_number INTEGER,       -- 1 = paling bawah, dst.
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (object_id) REFERENCES map_objects(id) ON DELETE SET NULL
);
```

---

## 7. Kriteria Keberhasilan (Success Metrics)
1. **Kecepatan Pencarian:** Admin menemukan lokasi barang apa pun dalam **≤ 5 detik**.
2. **Adopsi Pemetaan:** Minimal **90% produk** dari Excel terpetakan pada minggu pertama.
3. **Kemudahan Update:** Memindahkan lokasi barang maksimal **3 kali klik/ketuk**.