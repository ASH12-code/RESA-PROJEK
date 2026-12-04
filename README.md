# RESA Distribution Tracking

## Tentang RESA

RESA (Distribution Tracking) adalah aplikasi web untuk membantu tim operasional mengelola dan memantau distribusi barang di Pulau Bangka, termasuk wilayah Pangkalpinang, Sungailiat, dan Muntok.

Tujuan aplikasi ini adalah menyediakan satu tempat untuk melihat perjalanan pengiriman, armada, dan kondisi operasional secara terpisah sesuai perannya: **Admin Operasional** di kantor, **Driver Armada** di lapangan, serta **Penerima Barang** melalui pelacakan token tanpa login.

Fitur utama:

- Memantau trip dan status pengiriman, termasuk pencarian kiriman dengan tracking token.
- Mengelola data pengguna, kendaraan, depot, dan pelanggan.
- Menampilkan rute, lokasi GPS, wilayah layanan, dan zona risiko.
- Menghasilkan alert untuk kondisi seperti kendaraan keluar rute atau memasuki zona risiko.

**Catatan:** GPS yang tersedia saat ini menggunakan simulator untuk demonstrasi. Aplikasi belum terhubung langsung ke perangkat GPS kendaraan sungguhan.

## Cara Mengakses & Menjalankan Aplikasi

### Prasyarat

- **Laragon** dengan **Apache** dan **MySQL 8.x** aktif (buka Laragon → klik **Start All**).
- **Node.js** & **npm** sudah terpasang.
- Koneksi database default Laragon: host `127.0.0.1`, port `3306`, user `root`, password kosong, database `db_resa_distribusi` *(jika berbeda, salin `back-end/.env.example` menjadi `back-end/.env` lalu sesuaikan)*.

### 1. Import Database Final (Cukup 1 Kali)

Seluruh skema 10 tabel spasial (`SRID 4326`), data operasional final, dan 4 akun siap pakai sudah disatukan ke dalam **1 file dump**:

- **`database/db_resa_distribusi.sql`** *(tidak perlu mengimpor file SQL lain atau menjalankan migrasi tambahan)*.

Pilih salah satu cara berikut:

**Opsi A — Melalui Terminal (CMD / Laragon Terminal):**

```bat
C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4 < C:\laragon\www\RESA\database\db_resa_distribusi.sql
```

*(Jika menjalankan dari Windows PowerShell, bungkus dengan `cmd /c`: `cmd /c "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4 < C:\laragon\www\RESA\database\db_resa_distribusi.sql"`. Sesuaikan nama versi folder MySQL bila versi Laragon berbeda.)*

**Opsi B — Melalui HeidiSQL atau phpMyAdmin:**

1. Buka **HeidiSQL** (tombol *Database* di Laragon) atau **phpMyAdmin**.
2. Import / jalankan file `database/db_resa_distribusi.sql` satu kali.
3. Database `db_resa_distribusi` beserta 10 tabel dan seluruh data final otomatis terbuat.

### 2. Pasang Dependensi & Build Frontend

Dari terminal PowerShell pada root proyek (`C:\laragon\www\RESA`):

```powershell
npm install --prefix back-end
npm install --prefix front-end
npm run build --prefix front-end
```

### 3. Jalankan Backend & Buka Website

1. Pastikan **Apache** dan **MySQL** di Laragon sudah menyala (**Start All**).
2. Jalankan backend Express (biarkan terminal tetap terbuka agar API & WebSocket port `3000` tetap aktif):

```powershell
cd C:\laragon\www\RESA\back-end
npm run dev
```

3. Buka alamat website di browser:

   **[http://localhost/RESA/](http://localhost/RESA/)**

*(Jika halaman login tidak dapat masuk atau data tidak muncul, pastikan `http://localhost:3000/api/health` mengembalikan `"ok": true` dan MySQL Laragon aktif. Jika baru mengubah kode frontend, jalankan ulang `npm run build --prefix front-end` lalu muat ulang browser.)*

### 4. Akun Login & Kode Lacak Siap Pakai

Login pada tab **Masuk Internal** mendukung **Nama Lengkap**, **Nama Depan**, atau **Nomor Telepon** beserta kata sandi berikut:

| Peran | Nama Akun | Login Cepat | No. Telepon | Kata Sandi |
| --- | --- | --- | --- | --- |
| **Admin (`ADMIN`)** | `Dicky Chandra` | `Dicky Chandra` / `dicky` | `08117100002` | `admin123` |
| **Driver (`DRIVER`)** | `Budi Santoso` | `budi` | `08127100101` | `budi1` |
| **Driver (`DRIVER`)** | `Agus Pratama` | `agus` | `08127100102` | `agus1` |
| **Driver (`DRIVER`)** | `Dedi Kurniawan` | `dedi` | `08127100103` | `dedi1` |

Contoh **Kode Lacak** untuk mencoba tab **Lacak Kiriman** (khusus pemilik toko tanpa login):

- `RESA2026PKP001A9B8C7D6E5F4012345` *(Toko Sumber Rejeki Merawang — Sudah Sampai)*
- `RESA2026PKP002F1E2D3C4B5A6098765` *(Toko Harapan Pemali — Sedang Diantar)*

### Mode Development Frontend (Opsional)

Untuk pengembangan frontend secara terpisah dengan Vite (`http://localhost:5173`):

```powershell
cd C:\laragon\www\RESA\front-end
npm run dev
```

## Rencana arah desain & pengembangan

Setiap perubahan desain dibahas dan disepakati terlebih dahulu (dapat diuji lewat salinan pratinjau di folder `uji coba/` sebelum diterapkan ke kode utama; file pratinjau dihapus setelah implementasi selesai).

### 1. Arah produk & pembagian peran (2 Role + Portal Token)

- **Identitas sistem:** Sistem kontrol & keamanan distribusi internal (bukan website logistik umum / SaaS publik), disesuaikan dengan skema 10 tabel spasial MySQL (`db_resa_distribusi`).
- **Role `ADMIN` (Admin Operasional):**
  - Mengakses seluruh modul konsol desktop: **Dasbor Utama**, **Peta Tracking**, **Manajemen Trip**, **Pengiriman & POD**, **Alerts Keamanan**, **Data Master**, dan **Laporan**.
  - Mempertahankan tata letak desain lama untuk Dasbor Utama, Peta Tracking, dan kerangka sidebar.
- **Role `DRIVER` (Driver Armada):**
  - Mengakses **Panel Driver** untuk melihat rute penugasan hari ini, memulai trip, memperbarui status pengiriman, dan mencatat Proof of Delivery (POD).
  - Tidak dapat mengakses data master, trip driver lain, maupun mengubah/menghapus alert keamanan.
- **Penerima Barang (Tanpa Login):**
  - Mengakses **Tab Lacak Kiriman** di halaman depan menggunakan `tracking_token` unik tanpa perlu akun login dan tanpa mengekspos data internal perusahaan.
- *(Catatan kompatibilitas database: skema MySQL lama tetap kompatibel; jika masih ada sesi browser lama dengan peran `OWNER`/`RECEIVER`, sistem otomatis membersihkan sesi lama atau mengarahkan akses secara aman agar menu tidak kosong.)*

### 2. Status implementasi rencana

- [x] **Halaman Login & Portal Lacak Kiriman (`LoginView.tsx`):** desain ulang split-screen 2 tab (*Masuk Internal* vs *Lacak Kiriman*), panel **Mode Demo Presentasi** terlipat secara default, dan visualisasi progres + posisi pengiriman pada hasil token.
- [x] **Penyederhanaan ke 2 Role (`ADMIN` & `DRIVER`):** pembaruan menu navigasi (`App.tsx`), demo login (`LoginView.tsx`), pilihan role user (`MasterDataView.tsx`), dan hak kontrol alert/simulator.
- [x] **Peta Tracking Live (`LeafletMap.tsx` & `TrackingMapView.tsx`):**
  - Marker kendaraan diganti menjadi ikon truk/pickup kontras tinggi dengan efek radar pulse, indikator warna status/alert, dan label plat nomor.
  - Panel kanan ditambah opsi pilih mobil untuk fokus peta, melihat detail posisi live, serta daftar **Pengantaran Hari Ini (1 Hari)** milik armada tersebut.
- [x] **Peningkatan `Peta Tracking Live` & Data Simulasi 3 Mobil · 5 Toko (`LeafletMap.tsx`, `TrackingMapView.tsx`, `seed.ts`):**
  - **Alur selesai:** pratinjau `uji coba/tracking-live.html` telah disetujui, diterapkan ke kode utama, dan file pratinjau telah dihapus.
  - **Daftar rencana fitur & batasannya agar tidak tumpang tindih dengan halaman lain:**
    1. **Jejak Rute Aktual (*Breadcrumb Trail*) + Sub-tab di Detail Mobil:**
       - Gambar garis jejak GPS aktual dari `gps_logs` milik mobil terpilih agar bisa dibandingkan dengan koridor rute rencana.
       - Di dalam panel kanan Detail Mobil, pisahkan informasi menjadi 2 sub-tab ringkas: **`Posisi & Status`** dan **`Tujuan Hari Ini`** (hanya *read-only* 1 hari + klik stop untuk mengarahkan peta ke toko, tanpa mengambil alih fungsi arsip/token penuh di halaman *Pengiriman & POD*).
    2. **Label Singkat Mobil + Nomor Urut Stop di Peta:**
       - Marker mobil menampilkan plat + nama depan driver aktif (contoh: `BN 8102 PA · Budi`, otomatis dari `driver.full_name` tanpa ubah tabel DB) agar cepat dikenali operator.
       - Penanda nomor stop (`1`, `2`, `3`) berwarna sesuai status pengiriman hanya ditampilkan saat 1 mobil/trip dipilih agar peta keseluruhan tetap bersih.
    3. **Mode `Ikuti Mobil` (*Auto-Follow Camera*):**
       - Toggle `Ikuti Mobil` (default **OFF**, dan otomatis **OFF** jika operator menggeser peta secara manual agar kamera tidak melawan kendali pengguna).
    4. **Ringkasan Kepatuhan Spasial & Jarak ke Stop Berikutnya:**
       - Menampilkan indikator cepat (Koridor Rute, Zona Risiko/Pelabuhan, Wilayah Layanan) serta estimasi jarak (`± km`) dari posisi GPS terakhir ke stop aktif berikutnya.
    5. **Aksi Alert Terbatas di Peta (Menjaga Peran Halaman `Alerts Keamanan`):**
       - Di detail mobil, alert aktif bisa diklik untuk mengarahkan kamera ke titik pelanggaran dan disediakan pintasan ke halaman *Alerts Keamanan* (keputusan final `CONFIRMED`/`FALSE_ALARM` dan pencatatan `notes` tetap terpusat di halaman *Alerts Keamanan*).
    6. **Panel Simulator Lipat (*Collapsible*):**
       - Kotak kontrol simulator dapat dilipat agar ruang panel detail armada lebih lega saat pemantauan normal.
    7. **Skenario Data Simulasi (3 Mobil & 5 Toko Distribusi RESA):**
       - **3 Armada Simulasi:**
         - `BN 8124 PA · Budi` (Truk Box — rute Pangkalpinang → Merawang → Pemali → Sungailiat)
         - `BN 8390 QA · Agus` (Van Box — rute Pangkalpinang → Kelapa → Muntok)
         - `BN 8512 RA · Dedi` (Pickup — rute cabang/lokal Sungailiat ↔ Pemali/Merawang)
       - **5 Toko Tujuan Distribusi RESA:**
         1. Toko Sumber Rejeki Merawang
         2. Toko Harapan Pemali
         3. Minimarket Berkah Jaya Sungailiat
         4. Grosir Cahaya Kelapa
         5. Swalayan Muntok Sentosa
- [x] **Desain Marker Ikon Toko pada Peta (`LeafletMap.tsx`, `TrackingMapView.tsx`, `index.css`):**
  - **Status:** langsung diterapkan ke kode utama sesuai persetujuan.
  - **Detail rencana:**
    1. **Ganti titik hijau polos dengan logo/ikon Toko (*storefront*):**
       - Pada tampilan umum peta, setiap toko distribusi RESA ditampilkan sebagai pin lingkaran/kotak membulat berisi **ikon bangunan toko (SVG storefront)** berwarna hijau emerald berbingkai putih, berukuran sedikit lebih kecil dari ikon mobil (`~26–28px` vs mobil `32–36px`) agar hierarki visual tetap jelas dan tidak saling menutupi.
       - Tetap dilengkapi tooltip/popup nama toko, alamat, dan koordinat saat diarahkan/diklik.
    2. **Integrasi ikon Toko dengan nomor urutan stop saat 1 mobil dipilih:**
       - Toko yang menjadi tujuan trip mobil terpilih menampilkan **ikon Toko berwarna sesuai status pengiriman** (*Hijau = Terkirim POD*, *Amber = Sedang Dituju*, *Abu-abu = Menunggu*, *Merah = Gagal*) dengan **badge nomor urut kecil (`1`, `2`, `3`)** di sudut kanan atas ikon.
       - Toko yang bukan tujuan trip mobil terpilih dibuat sedikit lebih redup agar operator fokus ke tujuan mobil yang sedang dipantau.
    3. **Penyelarasan Legenda Peta:**
       - Memperbarui keterangan legenda di bawah peta agar sesuai dengan tampilan ikon toko yang baru.
- [x] **Penyempurnaan `Manajemen Trip` (`TripsView.tsx`, `geo.ts`, `store.ts`, `App.tsx`):**
  - **Detail perbaikan:**
    1. **Validasi bentrok driver & armada:** backend (`store.ts`) dan dropdown form mencegah penugasan ganda pada driver atau kendaraan yang masih memiliki trip `ON_GOING`/`PLANNED`, ditambah pesan panduan jelas bila seluruh armada sedang bertugas.
    2. **Pratinjau peta koridor & atur ulang urutan stop:** modal *Buat Trip Baru* dilengkapi tombol geser urutan stop (`↑`/`↓`), estimasi total jarak rute (`± km`), serta pratinjau peta koridor & ikon toko bernomor secara langsung sebelum disimpan.
    3. **Penyempurnaan Modal Detail Trip:** peta detail trip menampilkan ikon toko bernomor urut (`1, 2, 3`), jejak aktual, label singkat mobil + driver, tombol **Salin Token** 1 klik pada tabel stop, dan pintasan **Pantau di Peta Live**.
- [x] **Penyempurnaan `Pengiriman & POD` & Link Pelacakan 1-Klik (`DeliveriesView.tsx`, `LoginView.tsx`, `LeafletMap.tsx`):**
  - **Detail perbaikan:**
    1. **Validasi spasial POD otomatis:** membandingkan `pod_location` terhadap poligon `customers.geofence` + jarak `± km` sehingga langsung terlihat **Sah · Dalam Geofence** vs **Luar Geofence**.
    2. **Modal Verifikasi Peta POD:** menampilkan *stepper* progres, hasil validasi spasial, dan peta poligon geofence toko + pin titik POD aktual (menggantikan kotak stepper polos di atas tabel).
    3. **Link Lacak 1-Klik untuk Pemilik Toko (`?tab=track&token=...`):** Admin cukup klik **Salin Link** untuk dikirim ke WhatsApp toko; begitu penerima mengklik link, tab *Lacak Kiriman* otomatis terbuka dan langsung menampilkan hasil pelacakan tanpa perlu mengetik token.
    4. **Ringkasan status POD, filter Toko/Armada, & pembersihan sisa kode role `RECEIVER`.**
- [x] **Perbaikan `Alerts Keamanan` & Anti-Spam Duplikat (`AlertsView.tsx`, `LeafletMap.tsx`, `store.ts`, `App.tsx`):**
  - **Detail perbaikan:**
    1. Memperbaiki bug pin `!` hilang di peta inspektor untuk alert berstatus `CONFIRMED` / `FALSE_ALARM` (`showAllAlerts`) dan menyinkronkan `notesDraft` otomatis saat alert pertama terpilih.
    2. Menampilkan **nama & nomor HP driver** beserta tombol telepon/salin langsung di panel inspektor untuk memudahkan verifikasi cepat.
    3. Menambahkan guard anti-spam di backend (`store.ts`) agar alert `NEW` kembar untuk armada & tipe yang sama tidak membanjiri database (cooldown 45 detik setelah ditangani).
    4. Menambahkan kartu ringkasan status, badge tingkat keparahan (`Kritis`/`Sedang`), filter keparahan & armada, tabel *scrollable* + inspektor *sticky*, tombol eskalasi status armada (`MISSING`), dan pintasan **Buka Peta Live**.
- [x] **Perbaikan `Data Master` (`MasterDataView.tsx`, `LeafletMap.tsx`, `geo.ts`, `store.ts`):**
  - **Detail perbaikan:**
    1. Memperbaiki bug timpa poligon saat edit *Area Layanan* & *Zona Risiko* (poligon asli dipertahankan jika koordinat/ukuran tidak diubah) serta menambahkan slider ukuran zona (km) dan **pratinjau poligon/lingkaran geofence langsung di peta modal** (`previewPolygon`).
    2. Menambahkan dialog **Konfirmasi Hapus** sebelum menghapus data dan mencegah Admin menghapus akunnya sendiri yang sedang aktif.
    3. Menambahkan input **Kata Sandi** pada form tambah/ubah pengguna (didukung `updateUser` di `store.ts`).
    4. Menambahkan kotak pencarian pada 6 tab master data, pemfokusan kamera otomatis ke lokasi item saat edit, dan penyeragaman istilah **Toko Distribusi**.
- [x] **Rekap Audit Pengiriman Selesai & Evaluasi Pelanggaran di Menu `Laporan` (`ReportsView.tsx`):**
  - **Tujuan:** menyatukan hasil akhir pengiriman yang sudah sampai/selesai dengan bukti POD 2-lapis dan riwayat pelanggaran selama perjalanan (tidak lagi menduplikasi tabel mentah menu operasional).
  - **Detail selesai:**
    1. **Tab `Rekap Pengiriman Selesai & Pelanggaran`:** merangkum setiap pengiriman selesai lengkap dengan *Bukti Pengiriman Sudah Sampai*, *Bukti Serah Tangan*, jumlah & jenis pelanggaran rute/zona pada trip terkait, kesimpulan audit (*Aman & Sah* / *Perlu Evaluasi* / *Pelanggaran Terkonfirmasi*), serta modal **Detail Audit** (kronologi keberangkatan, rincian pelanggaran, peta titik POD + titik pelanggaran, dan foto surat serah tangan).
    2. **Tab `Evaluasi Kepatuhan per Sopir`:** rekap kinerja tiap sopir (jumlah pengiriman sampai/gagal, kepatuhan POD 2-lapis, dan jumlah pelanggaran terkonfirmasi vs alarm palsu) beserta **Unduh CSV** terpadu per periode (`1 Hari`, `7 Hari`, `30 Hari`, `1 Tahun`, `Semua`).
- [x] **Penetapan 4 Akun Resmi & Penghapusan Mode Demo (`seed.ts`, `store.ts`, `server.ts`, `LoginView.tsx`, `App.tsx`, `ResaContext.tsx`):**
  - Mode demo presentasi (*Akses Cepat Peran*, *Ganti Peran Demo*, *Reset Data Demo*, *Contoh Token Demo*, dan bypass sandi `'demo'`) telah dihapus.
  - Autentikasi mendukung login menggunakan **Nama Lengkap / Nama Depan / Nomor Telepon** beserta kata sandi akun resmi:
    - **Admin (`ADMIN`):** `Dicky Chandra` (`08117100002`) — sandi `admin123`
    - **Driver (`DRIVER`):** `Budi Santoso` / `budi` (`08127100101`) — sandi `budi1`
    - **Driver (`DRIVER`):** `Agus Pratama` / `agus` (`08127100102`) — sandi `agus1`
    - **Driver (`DRIVER`):** `Dedi Kurniawan` / `dedi` (`08127100103`) — sandi `dedi1`
  - Kotak panel **Simulator GPS Live** pada bagian kanan atas `TrackingMapView.tsx` telah dihapus (simulator backend tetap berjalan otomatis di latar belakang).
- [x] **Dump Database Final 1-Kali Import (`database/db_resa_distribusi.sql`):**
  - Satu file dump final siap pakai yang mencakup `CREATE DATABASE db_resa_distribusi`, 10 tabel spasial MySQL (`SRID 4326`, termasuk kolom `users.password`, `alerts.notes`, dan `deliveries.pod_photo_url`), serta dataset awal bersih (4 akun resmi, 3 depot, 5 toko distribusi, 1 area layanan, 4 zona risiko, 3 armada, 3 trip aktif, 7 pengiriman bertoken beserta contoh foto bukti serah tangan, 10 log GPS awal, dan 2 alert contoh).
  - Akses HTTP langsung ke folder `database/` diblokir melalui `.htaccess`.
- [x] **Validasi Lapangan 2-Lapis POD (`DriverPanelView.tsx`, `DeliveriesView.tsx`, `LoginView.tsx`, `ReportsView.tsx`, `server.ts`, `mysql-repository.ts`):**
  - **Alur selesai:** pratinjau `uji coba/pod-surat-serah.html` telah disetujui (**Opsi A** 7 kolom + **Opsi 1** sopir tanpa ketik manual), diterapkan ke kode utama, dan file pratinjau telah dihapus.
  - **Validasi 1 (`Bukti Pengiriman Sudah Sampai`):** validasi otomatis koordinat `pod_location` terhadap poligon `customers.geofence` + pencatatan tanggal & jam server otomatis (`delivered_at`).
  - **Validasi 2 (`Bukti Serah Tangan`):** sopir wajib mengambil foto surat serah terima bertanda tangan lewat kamera langsung (`getUserMedia`, dengan *fallback* unggah foto perangkat) lengkap dengan **watermark otomatis** (nama toko, sopir, waktu, GPS) — **tanpa perlu mengetik nama penerima atau tanggal**. File foto disimpan di `back-end/uploads/pod/` dan path-nya di `deliveries.pod_photo_url`.
  - **Verifikasi Admin & Portal Toko:** tabel *Pengiriman & POD* tetap 7 kolom rapi; modal **Verifikasi** menampilkan peta geofence dan foto *Bukti Serah Tangan* berdampingan (dengan fitur **Perbesar Foto**); tab **Lacak Kiriman** pada halaman depan memakai peta jalan **OpenStreetMap (`LeafletMap`)** berbasis **Terakhir Lokasi Dicek** (menampilkan waktu pengecekan pemilik toko, logo mobil di titik posisi terakhirnya, tombol *Lihat Mobil* / *Lihat Toko* / *Cek Ulang*, serta bahasa sederhana tanpa istilah teknis internal).

## Arsitektur Akses Lokal (Laragon)

1. Apache Laragon menyajikan hasil build frontend dari `front-end/dist` pada `http://localhost/RESA/`.
2. Backend Express melayani API, file foto POD (`/uploads`), dan WebSocket pada port `3000`.
3. Backend membaca dan menyimpan data pada MySQL `db_resa_distribusi`.
4. `.htaccess` mengarahkan permintaan halaman ke frontend, menonaktifkan daftar isi folder, serta memblokir akses publik ke folder internal (`back-end`, `front-end`, `shared`, `data`, `database`, `node_modules`).
