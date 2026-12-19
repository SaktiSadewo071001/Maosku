# Maosku — rancangan perpustakaan umum

17 Desember 2026 • Usulan untuk ditinjau

## Tujuan dan batas layanan

Anggota memastikan buku fisik tersedia di cabang tujuan sebelum berangkat, kemudian menunjukkan kartu atau kode reservasi di loket. Pembaca digital bisa meminjam dari rumah. Petugas dan anggota menggunakan stok yang sama. Superadmin mengelola pengguna. Seluruh alur utama dapat dijalankan di peramban HP dan laptop dalam Bahasa Indonesia.

Belum ada institusi, server, katalog, kredensial eksternal atau kontrak penerbit yang diberikan. Gunakan data demonstrasi yang ditandai di panduan. Jangan menyatakan kerja sama, menerbitkan data anggota, atau mengunggah aplikasi ke layanan publik. Pendaftaran institusi dan izin konten komersial berada di pihak pengelola perpustakaan.

## Pilihan pendekatan

1. **Usulan utama** — aplikasi mandiri React, Node.js dan SQLite di satu peladen dengan penyimpanan persisten. Ringan untuk uji lokal, konsisten antarperangkat, tidak memerlukan langganan layanan basis data. Cadangan dan kapasitas satu peladen perlu dikelola. Gunakan impor dan ekspor untuk interoperabilitas katalog.
2. **Portal terhubung langsung ke SLiMS** — mengurangi input ganda bila perpustakaan sudah punya sistem utama. Perlu identitas perpustakaan, versi, contoh data, akses dan kesepakatan sumber kebenaran transaksi sebelum menyambungkan stok. Tidak ada bukti instalasi dalam ruang kerja.

Rancangan berikut memakai pendekatan pertama. Pilihan teknis dan angka kebijakan di bawah merupakan usulan awal.

## Layar dan navigasi

Gunakan identitas huruf kecil **maosku** dengan simbol buku. Ambil arah visual dari referensi berupa navigasi putih, ikon sederhana, sorotan menu aktif, pencarian di atas, spanduk gradasi magenta–ungu–biru tua dengan ilustrasi pembaca dan buku, serta sampul berwarna. Utamakan keterbacaan, informasi ketersediaan dalam teks dan satu tindakan utama per langkah.

```
Laptop
maosku       [ Cari judul, penulis atau ISBN… ]   Aksesibilitas    Masuk
Beranda      ┌ Temukan bacaanmu                 ilustrasi membaca ┐
Katalog      └ Jelajahi katalog                                    ┘
Rak saya     Rekomendasi                              Lihat semua
Kegiatan     [sampul]     [sampul]    [sampul]    [sampul]    [sampul]
Cabang       Buku baru • Paling banyak dipinjam • Pilihan pustakawan

HP
maosku                         Aksesibilitas   Masuk
[ Cari buku…                                        ]
[ Ajakan membaca                         ilustrasi  ]
Rekomendasi                               Lihat semua
[ sampul         ]           [ sampul         ]
Beranda    Katalog    Rak saya    Kegiatan    Lainnya
```

Pengunjung bebas melihat katalog, detail, agenda, cabang dan pengumuman. Memesan atau menyimpan memerlukan akun. Setelah masuk, kembalikan pengguna ke konteks pilihan. Petugas dan superadmin punya pintasan ke panel kerja sesuai hak akses. Sediakan status memuat, kosong, gagal dan konfirmasi tindakan penting.

## Akun dan hak akses

- Formulir masuk bersama, menerima ID atau email dan kata sandi. Peran berasal dari basis data. Simpan hash kata sandi dengan salt acak, sesi dalam cookie HttpOnly, batasi percobaan dan periksa izin pada setiap operasi server. Tidak ada kata sandi yang ditampilkan kembali.
- Pendaftaran anggota melalui kode email berumur pendek. Kirim via SMTP bila dikonfigurasi. Hanya mode pengembangan lokal yang dapat menampilkan kode uji. Login Google tersedia dengan ID klien dan pemeriksaan token di server. Jangan sediakan login Google palsu atau membiarkan akun baru memilih peran istimewa.
- Orang tua dewasa yang masuk membuat akun anak tertaut dengan ID dan kata sandi sendiri. Gunakan kelompok usia anak, remaja, dewasa untuk rekomendasi tanpa meminta tanggal lahir lengkap. Kartu digital memuat nama, nomor dan QR berisi ID tanpa rahasia login. QR tidak dapat dipakai untuk masuk.
- Superadmin membuat, mengubah profil dan peran, mereset kata sandi serta menonaktifkan atau mengaktifkan akun. Cegah penguncian superadmin terakhir, cabut sesi akun yang dinonaktifkan atau direset. Petugas hanya melihat identitas dan transaksi yang diperlukan untuk pelayanan.

## Katalog dan sirkulasi

- Telusuri judul, penulis, ISBN dan kategori dengan normalisasi Bahasa Indonesia dan kecocokan mendekati. Filter bentuk, kategori, kelompok usia dan ketersediaan. Detail memuat deskripsi, format, cabang, rak, jumlah tersedia dan ketentuan. Rak baru mengikuti waktu penambahan, populer mengikuti jumlah peminjaman, kurasi diatur pustakawan. Sediakan simpan favorit.
- Fisik per eksemplar memiliki barcode unik dan cabang. Pilih cabang lalu konfirmasi reservasi. Server menahan satu eksemplar dalam transaksi, menampilkan kode dan batas pengambilan 48 jam di Rak saya. Pembatalan atau batas terlewat membebaskan stok. Petugas memindai atau mengetik kode anggota, reservasi atau eksemplar untuk mencari transaksi, mencocokkan buku dan mengonfirmasi pengambilan. Sediakan juga pinjam langsung di loket. Masa pinjam fisik 14 hari sejak serah terima. Hanya petugas yang mengonfirmasi pengembalian fisik. Tampilkan keterlambatan dan denda rupiah per hari yang bisa diatur hingga nol atau dibebaskan.
- Digital per judul memerlukan asal, keterangan izin dan batas salinan. Gunakan bacaan asli yang disediakan untuk demonstrasi, teks domain publik yang terverifikasi atau materi berlisensi terbuka dengan atribusi. Dukung pencatatan izin penulis lokal dan rujukan mitra resmi. Tanpa izin, hanya tampilkan informasi bibliografis. Server menolak akses teks penuh tanpa pinjaman aktif. Setelah tujuh hari atau pengembalian mandiri, akses berhenti dan salinan tersedia kembali.
- Tolak peminjaman ganda aktif untuk anggota, judul dan format yang sama. Uji dua permintaan untuk stok terakhir serta pengembalian berulang. Hitung ulang stok dan batas waktu di server. Gunakan waktu Asia/Jakarta di tampilan.

## Membaca, privasi dan aksesibilitas

- Pembaca memiliki pengaturan ukuran huruf dan pembacaan teks bersuara bahasa Indonesia bila tersedia. Gunakan HTML semantik, label pembaca layar, fokus keyboard terlihat, tombol sentuh besar, kontras tinggi, gambar terkompresi dan pemuatan bertahap. Bahasa daerah dapat ditambahkan bertahap, dengan Bahasa Indonesia sebagai bahasa cadangan.
- PWA menyimpan kerangka aplikasi dan hanya bacaan yang diunduh secara eksplisit untuk perangkat pribadi bila izin mengizinkan. Tampilkan batas waktu saat luring. Jangan menyimpan respons API privat di cache umum. Hapus unduhan saat keluar, kembali atau kedaluwarsa dan periksa kembali akses saat daring. Luring tidak menjamin pencabutan seketika pada perangkat yang terputus, sehingga batasi pada materi terbuka yang sesuai.
- Anggota dapat menghapus riwayat selesai tanpa mengubah pinjaman aktif. Putuskan kaitan judul dengan identitas pada riwayat yang dihapus. Pertahankan hanya statistik agregat untuk laporan, popularitas serta jumlah buku selesai untuk tantangan dan lencana. Hindari merekam kueri pencarian dan halaman yang dibaca di server.

## Komunitas dan operasional

- Kalender kegiatan menurut tanggal, lokasi dan sisa kuota. Anggota mendaftar sekali atau membatalkan. Cegah kelebihan kapasitas di server. Petugas mengatur acara dan pengumuman, meninjau usulan buku dari anggota. Daftar cabang berisi jam, alamat dan tautan peta.
- Petugas mengelola judul, eksemplar, rak, lisensi, cabang dan stok opname dengan pembandingan barcode tercatat terhadap buku ditemukan. Pisahkan buku yang sedang dipinjam. Pemindai USB sebagai masukan keyboard dan ketik manual tetap berfungsi saat kamera tidak tersedia.
- Petugas mencatat kunjungan loket. Laporan menampilkan kunjungan, anggota baru, peminjaman dan komposisi koleksi per kategori, dengan unduhan CSV tanpa riwayat per orang.
- Pertukaran data memakai pemetaan [CSV bibliografi SLiMS](https://slims.web.id/docs/user-guide/Modules/Bibliography/Data%20Export/), ekspor Dublin Core dan pemetaan dasar [MARC21](https://www.loc.gov/marc/bibliographic/ecbdlist.html). Untuk Indonesia OneSearch, dokumentasikan langkah koordinasi institusi dan [OAI-PMH](https://www.perpusnas.go.id/berita/jejaring-indonesia-one-search-koordinasi-dan-advokasi-di-bogor). Jangan mengirim data tanpa izin.

## Aturan awal yang diusulkan setelah tinjauan

1. Petugas melayani seluruh cabang. Pengambilan dan pengembalian fisik dicatat di cabang asal eksemplar. Perpindahan stok antarcabang hanya saat buku tersedia.
2. Denda adalah perkiraan selama buku terlambat. Saat pengembalian, petugas mencatat penyelesaian di loket atau pembebasan. Tidak ada tagihan tertunda maupun pembayaran daring.
3. Petugas memasukkan isi bacaan dalam teks biasa, menyertakan sumber dan izin. Penyimpanan luring hanya untuk teks terbuka. Untuk edisi yang memerlukan aplikasi mitra, tampilkan tautan resmi.
4. Pendaftaran mandiri untuk dewasa. Anak dan remaja didaftarkan melalui akun orang tua. Orang tua dapat melihat identitas akun yang ditautkan, tanpa akses otomatis ke riwayat membaca anak. Superadmin dapat membantu pemulihan akun.
5. Anggota menandai bacaan selesai secara eksplisit, paling banyak sekali per peminjaman. Pengembalian otomatis tidak menambah jumlah buku selesai.

## Penerimaan dan keputusan teknis

Sertakan petunjuk menjalankan, akun uji yang terbatas pada mode lokal, pengaturan produksi dan batas integrasi. Uji hak akses langsung pada API, reservasi sampai kembali, persaingan stok, penghapusan riwayat, kuota, akses baca, penyimpanan lintas sesi, tampilan HP dan laptop serta navigasi keyboard. Verifikasi keluaran produksi. Struktur modul, pustaka antarmuka, ilustrasi asli, nama cabang contoh dan pengujian otomatis diserahkan kepada pelaksana.
