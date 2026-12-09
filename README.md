# Tabungan Tugas Keluarga (Reward & Saldo Rupiah)

Aplikasi web pencatatan tugas harian anak dan hadiah saldo berbasis Rupiah (`Rp`) dengan sinkronisasi real-time antar perangkat menggunakan **Firebase Firestore**, siap di-deploy ke **GitHub Pages** tanpa proses build tambahan.

## Fitur Utama

### 1. Login 4 Akun Tetap & Keamanan Password
- **Qori** (Orang Tua)
- **Marini** (Orang Tua)
- **Kaivan** (Anak)
- **Zafira** (Anak)
- Password awal (default) untuk semua akun: **`123456`** (tersimpan dalam bentuk hash SHA-256).
- **Aturan Ubah Password**: Setiap akun dapat mengganti password maksimal **1 kali dalam 7 hari (1 minggu)**. Tanggal perubahan terakhir disimpan di Firestore (`lastPasswordChangedAt`) untuk memvalidasi batasan.

### 2. Dasbor Orang Tua (Qori & Marini)
- **Ringkasan Saldo Anak**: Saldo aktif **Kaivan** dan **Zafira** tampil berdampingan beserta jumlah klaim pending dan target wishlist mereka.
- **Verifikasi Klaim (Approval)**: Terima (**Accept**) atau Tolak (**Decline**) klaim tugas dengan catatan opsional. Saldo anak hanya bertambah jika status disetujui (*Accept*) menggunakan transaksi atomik Firestore.
- **Manajemen Tugas**: Tambah, edit, dan hapus tugas dengan target anak (Kaivan saja, Zafira saja, atau Keduanya) dan nominal hadiah (Rp).
- **Pencairan Saldo (Cash Out / Reset)**: Kurangi sebagian atau seluruh saldo saat uang tunai asli sudah diberikan, lengkap dengan riwayat pencairan.
- **Filter Riwayat**: Filter seluruh riwayat klaim berdasarkan nama anak dan status (*Pending*, *Diterima*, *Ditolak*).

### 3. Dasbor Anak (Kaivan & Zafira)
- **Ringkasan Saldo Terpisah**: Menampilkan **Total Saldo Disetujui (Rp)** dan **Saldo Menunggu Konfirmasi (Rp)**.
- **Target Tabungan (Wishlist Sederhana)**: Atur 1 barang impian beserta harganya untuk memantau progres tabungan dalam persen & progress bar.
- **Daftar Tugas Tersedia & Klaim Selesai**: Kirim klaim tugas dengan catatan opsional untuk diperiksa Orang Tua.
- **Riwayat Pribadi & Pencairan**: Pantau status setiap klaim beserta alasan/pesan dari Orang Tua, serta catatan uang tunai yang sudah dicairkan.

---

## Struktur Proyek

```text
family-reward-app/
├── .nojekyll               # Menonaktifkan pemrosesan Jekyll di GitHub Pages
├── index.html              # Markup halaman utama & semua modal
├── css/
│   └── styles.css          # Gaya responsif dengan tema berbeda untuk Orang Tua & Anak
├── js/
│   ├── firebase-config.js  # Tempat memasukkan kredensial firebaseConfig Anda
│   ├── utils.js            # Helper Rupiah, tanggal ID, SHA-256, dan validasi 7 hari
│   ├── db.js               # Lapisan data Firebase Firestore real-time (+ Mode Demo lokal)
│   └── app.js              # Logika antarmuka, autentikasi, dan kontrol dasbor
└── README.md               # Panduan pengaturan Firebase & GitHub Pages
```

---

## Panduan 1: Mengatur Firebase Firestore & `firebaseConfig`

1. Buka [Firebase Console](https://console.firebase.google.com/) dan login dengan akun Google Anda.
2. Klik **Add project (Buat proyek)**, beri nama misalnya `tabungan-tugas-keluarga`, lalu ikuti langkah hingga selesai.
3. Aktifkan **Cloud Firestore**:
   - Di menu kiri, pilih **Build → Firestore Database**.
   - Klik **Create database**.
   - Pilih lokasi server terdekat (misalnya `asia-southeast2` untuk Jakarta atau `asia-southeast1` untuk Singapura).
   - Pilih **Start in test mode** terlebih dahulu (atau langsung atur Rules di langkah 4), lalu klik **Create**.
4. Atur **Firestore Security Rules** agar hanya 5 koleksi aplikasi yang diizinkan diakses (di tab **Rules** pada Firestore Database):
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /accounts/{accountId} {
         allow read: if true;
         allow write: if accountId in ['qori', 'marini', 'kaivan', 'zafira'];
       }
       match /tasks/{taskId} {
         allow read, write: if true;
       }
       match /claims/{claimId} {
         allow read, write: if true;
       }
       match /cashouts/{cashoutId} {
         allow read, write: if true;
       }
       match /meta/{docId} {
         allow read, write: if docId == 'init';
       }
     }
   }
   ```
   Klik **Publish**.
5. Daftarkan Web App untuk mendapatkan `firebaseConfig`:
   - Klik ikon gerigi ⚙️ (**Project settings**) di pojok kiri atas.
   - Gulir ke bagian **Your apps**, lalu klik ikon Web (`</>`).
   - Beri nickname aplikasi (misal `family-reward-web`) → klik **Register app**.
   - Salin objek `firebaseConfig` yang muncul.
6. Buka file `js/firebase-config.js` lalu ganti nilai placeholder dengan konfigurasi milik Anda:
   ```javascript
   export const firebaseConfig = {
     apiKey: "AIzaSy...",
     authDomain: "proyek-anda.firebaseapp.com",
     projectId: "proyek-anda",
     storageBucket: "proyek-anda.firebasestorage.app",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abcdef123456"
   };
   ```
7. Saat aplikasi dibuka pertama kali setelah `firebaseConfig` diisi, aplikasi akan otomatis membuat 4 dokumen akun (`qori`, `marini`, `kaivan`, `zafira`) dengan password awal `123456` dan 4 contoh tugas di Firestore.

---

## Panduan 2: Mengunggah ke GitHub & Mengaktifkan GitHub Pages

1. Buat repositori baru di [GitHub](https://github.com/new) (misalnya `tabungan-tugas-keluarga`).
2. Buka terminal di folder proyek `family-reward-app`, lalu jalankan:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Aplikasi Tabungan Tugas Keluarga"
   git branch -M main
   git remote add origin https://github.com/USERNAME_ANDA/tabungan-tugas-keluarga.git
   git push -u origin main
   ```
   *(Alternatif tanpa Git CLI: di halaman repositori GitHub, klik **Add file → Upload files**, lalu tarik seluruh isi folder `family-reward-app` dan klik **Commit changes**.)*
3. Aktifkan **GitHub Pages**:
   - Buka tab **Settings** pada repositori GitHub Anda.
   - Di menu samping kiri, klik **Pages**.
   - Pada bagian **Build and deployment → Source**, pilih **Deploy from a branch**.
   - Pada bagian **Branch**, pilih **`main`** dan folder **`/ (root)`**, lalu klik **Save**.
4. Tunggu sekitar 1–2 menit hingga muncul tautan situs Anda:
   `https://USERNAME_ANDA.github.io/tabungan-tugas-keluarga/`
5. Buka tautan tersebut dari HP Orang Tua maupun HP/tablet Anak — semua perubahan tugas, klaim, persetujuan, pencairan, dan saldo akan langsung tersinkronisasi secara real-time!
