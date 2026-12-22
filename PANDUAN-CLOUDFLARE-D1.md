# Panduan Upload & Deploy dari GitHub ke Cloudflare Pages + D1

Dokumen ini menjelaskan langkah lengkap men-deploy repositori GitHub `https://github.com/kanglistik/sislsilah.git` ke **Cloudflare Pages** dengan database **Cloudflare D1**, sehingga semua data silsilah tersimpan di **server** dan otomatis tampil di semua PC maupun HP yang mengaksesnya.

---

## Bagian 1: Buat Database D1 di Cloudflare

1. Login ke **Cloudflare Dashboard** (https://dash.cloudflare.com).
2. Di menu sebelah kiri, buka **Storage & Databases → D1 SQL Database**.
3. Klik **Create** (atau **Create Database**).
4. Isi nama database, misalnya: `silsilah-db`.
5. Pilih lokasi terdekat (misalnya **Asia-Pacific / APAC**), lalu klik **Create**.
   *(Tabel database akan dibuat otomatis oleh `_worker.js` saat aplikasi pertama kali diakses — tidak perlu membuat tabel secara manual.)*

---

## Bagian 2: Hubungkan Repositori GitHub ke Cloudflare Pages

1. Di Cloudflare Dashboard, buka menu **Workers & Pages**.
2. Klik **Create** → pilih tab **Pages** → klik **Connect to Git**.
   *(Penting: pilih **Pages**, bukan Workers biasa.)*
3. Pilih akun GitHub Anda, lalu pilih repositori **`kanglistik/sislsilah`** → klik **Begin setup**.
4. Isi pengaturan build sebagai berikut:
   - **Project name:** `silsilah-mbah-khamid` *(bebas, ini akan menjadi alamat `*.pages.dev`)*
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** *(kosongkan)*
   - **Build output directory:** `silsilah-online-cloudflare`
     *(Wajib diisi `silsilah-online-cloudflare` agar Cloudflare Pages mempublikasikan `index.html` dan mengaktifkan `_worker.js` secara otomatis.)*
5. Klik **Save and Deploy** dan tunggu proses deploy pertama selesai.

---

## Bagian 3: Hubungkan Database D1 (`DB`) dan `SETUP_CODE`

Setelah deploy pertama selesai, buka proyek Pages yang baru dibuat, lalu masuk ke tab **Settings**:

### A. Pasang Binding Database D1
1. Buka **Settings → Bindings** *(di tampilan lama: Settings → Functions → D1 database bindings)*.
2. Klik **Add** → pilih **D1 database**.
3. Isi:
   - **Variable name:** `DB` *(wajib huruf besar persis `DB`)*
   - **D1 database:** pilih `silsilah-db` yang sudah dibuat di Bagian 1.
4. Klik **Save**. *(Lakukan hal yang sama untuk environment **Production** dan **Preview** jika diminta.)*

### B. Tambahkan Variabel Rahasia `SETUP_CODE`
1. Buka **Settings → Variables and Secrets** *(di tampilan lama: Environment variables)*.
2. Klik **Add**:
   - **Type:** `Secret` *(atau Encrypt)*
   - **Variable name:** `SETUP_CODE` *(wajib huruf besar persis `SETUP_CODE`)*
   - **Value:** buat kode rahasia pengaturan awal pilihan Anda (misalnya: `khamid2026rahasia`) — catat kode ini!
3. Klik **Save**.

### C. Lakukan Redeploy (WAJIB!)
Perubahan Binding `DB` dan `SETUP_CODE` **baru aktif setelah deploy ulang**:
1. Buka tab **Deployments** pada proyek Pages Anda.
2. Pada deployment paling atas, klik tombol titik tiga **`...`** → pilih **Retry deployment**.
3. Tunggu sampai status berubah menjadi **Success**.

---

## Bagian 4: Verifikasi Server D1 Sudah Aktif

1. Buka alamat status server di browser:
   `https://<nama-proyek>.pages.dev/api/status`
2. Pastikan respon JSON menunjukkan semuanya `true`:
   ```json
   {"worker":true,"dbBound":true,"dbReady":true,"hasCode":true,"configured":false,"error":null}
   ```
3. Buka halaman utama aplikasi: `https://<nama-proyek>.pages.dev/`
   - Akan muncul form **Siapkan silsilah keluarga** yang meminta **Kode pengaturan awal (`SETUP_CODE`)** — isi kode yang Anda buat di Bagian 3B, buat **Kata sandi keluarga**, dan buat **Admin 1**.
   - Setelah masuk, pastikan di bawah judul atas tampil keterangan **`· Server D1`**.
4. **Uji lintas perangkat:** buka alamat yang sama dari HP atau PC lain (atau jendela Incognito), masukkan kata sandi keluarga → seluruh data silsilah langsung tampil dari server Cloudflare D1.

---

## Bagian 5: Memindahkan Data Lama dari PC Lokal ke Server D1 (Opsional)

Jika sebelumnya Anda sudah sempat mengisi banyak data di PC lama (yang tersimpan di `localStorage`):

1. Di PC lama, buka aplikasi lama → masuk sebagai Admin → **Menu** → **Unduh cadangan** (file `.json`).
   *(Jika membuka versi baru saat server belum aktif, tombol **Unduh cadangan data lokal PC ini** juga muncul otomatis di layar peringatan.)*
2. Buka alamat Cloudflare Pages yang sudah aktif **Server D1** → selesaikan setup awal → masuk sebagai Admin.
3. Buka **Menu** → **Pulihkan dari cadangan** → pilih file `.json` tadi → masukkan **kata sandi keluarga dari berkas cadangan**.
4. Seluruh data akan diunggah ke database **Cloudflare D1** dan otomatis tampil di semua perangkat.

---

## Update Aplikasi di Masa Depan

Setiap kali ada perubahan kode di PC ini, cukup jalankan `git commit` dan `git push` ke branch `main` di GitHub — Cloudflare Pages akan otomatis men-deploy ulang versi terbaru tanpa menghapus data di database D1.

---

## Referensi: Uji Lokal dengan Wrangler CLI

```powershell
$env:PATH = "E:\laragon\bin\nodejs\node-v22;$env:PATH"
cd E:\laragon\www\silsilah
# Salin wrangler.toml.example menjadi wrangler.toml terlebih dahulu jika belum ada
npx.cmd wrangler pages dev silsilah-online-cloudflare --port 8788
```
Lalu buka http://127.0.0.1:8788 (kode pengaturan awal lokal diatur di file `.dev.vars`).
