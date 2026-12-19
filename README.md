# Maosku

Perpustakaan umum dengan reservasi buku fisik, peminjaman digital, dan layanan cabang. Aplikasi memakai React, Vite, Express dan SQLite. Satu proses Node.js menyajikan halaman dan API pada alamat yang sama.

## Mencoba di laptop

Gunakan Node.js 24.10 atau lebih baru dalam seri 24, npm, dan peramban modern. Di PowerShell buka folder proyek. Pada instalasi pertama jalankan perintah berikut.

```powershell
npm.cmd ci
npm.cmd run dev
```

Buka [beranda](http://127.0.0.1:5173) atau [halaman masuk](http://127.0.0.1:5173/#login). Perintah `dev` membangun tampilan lalu menjalankan server. Setelah tampilan dibuat, `npm.cmd start` cukup untuk menjalankan ulang server. Setelah mengubah sumber antarmuka jalankan `npm.cmd run build` lalu muat ulang halaman. Perubahan server memerlukan restart. Gunakan Ctrl+C pada terminal server untuk menghentikannya.

Tanpa berkas `.env`, server hanya menerima koneksi di komputer ini. Basis data awal di `data/maosku.sqlite` berisi **data contoh**, termasuk 18 judul, 8 naskah digital, dua cabang fiktif di Yogyakarta, jam buka, kegiatan dan angka popularitas simulasi. Gambar sampul adalah ilustrasi yang dibuat untuk demo dan bisa berbeda dari edisi cetak.

| ID demo | Kata sandi | Menu untuk dicoba |
| --- | --- | --- |
| anggota | Maosku123! | Katalog Buku, Rak Saya, Akun saya, Kegiatan |
| admin | Maosku123! | Sirkulasi, Kelola Pustaka |
| superadmin | Maosku123! | Pengguna dan semua menu petugas |

Gunakan jendela privat terpisah untuk mencoba petugas dan anggota bersamaan. Tab biasa berbagi sesi. Tombol **Keluar** berada di menu akun di kanan atas. Di HP, menu **Lainnya** juga memuat pengaturan akun dan pintasan petugas.

## Uji alur perpustakaan

1. Masuk sebagai anggota, cari **Laut Bercerita**, pilih cabang dan tekan **Reservasi buku**. Lihat kode di **Rak Saya**. Satu eksemplar ditahan selama 48 jam. Pembatalan atau kedaluwarsa membebaskan stok. Petugas dapat menyiapkan buku dari daftar **Menunggu pengambilan**.
2. Masuk sebagai petugas di jendela kedua. Buka **Sirkulasi**, pindai atau ketik kode reservasi, ID anggota atau barcode eksemplar. Cocokkan kartu anggota, pilih **Serahkan buku**, lalu periksa barcode fisik. Pada demo buku pertama di Cabang Pusat biasanya berkode `BK-001-A`. Ikuti kode yang tercantum di transaksi. Setelah konfirmasi, anggota punya 14 hari untuk mengembalikan buku di cabang asal.
3. Untuk pengembalian, cari eksemplar lalu pilih **Terima buku**. Denda awal Rp1.000 untuk tiap 24 jam keterlambatan atau bagiannya. Petugas dapat menandai lunas, membebaskan denda atau mengubah tarif menjadi nol di **Atur denda**. Perubahan tarif memengaruhi pinjaman aktif. Pembayaran ditangani di loket.
4. Coba **Senja di Banda** atau gunakan filter **Buku digital**. Setelah meminjam, tekan **Mulai membaca**. Salinan kembali otomatis setelah tujuh hari. Lencana dihitung dari tombol **Tandai selesai** satu kali per transaksi. Gunakan **Riwayat** untuk menghapus hubungan identitas dengan transaksi yang telah selesai. Statistik layanan dan progres tantangan tetap tersedia.
5. Di **Akun saya**, tunjukkan QR yang berisi ID anggota. Orang tua dapat menambah anak atau remaja dengan kredensial sendiri. Akun keluarga tidak otomatis membagikan riwayat bacaan. Pada demo tanpa SMTP, pendaftaran akun dewasa menampilkan kode uji selama verifikasi. Masa berlaku kode 10 menit, maksimal lima percobaan.
6. Di **Kelola Pustaka**, petugas mengelola cabang, koleksi, stok per barcode, kegiatan dan pengumuman. Stok opname membandingkan hasil pindai dengan inventaris tanpa mengubah data secara otomatis. Catat kunjungan di loket untuk laporan. Filter tanggal memakai WIB. Komposisi koleksi per kategori menunjukkan keadaan sekarang. Di **Pengguna**, superadmin dapat membuat, mengubah, menonaktifkan dan mengaktifkan akun serta mereset kata sandi.

## Pindai kartu dengan kamera perangkat

1. Masuk sebagai petugas atau superadmin. Buka **Sirkulasi → Pinjam langsung → Foto kartu anggota**. Untuk mencari reservasi, gunakan **Cari transaksi → Foto kartu atau kode**.
2. Ambil foto satu QR atau barcode dengan kamera belakang. Pastikan seluruh kode terlihat jelas. Bila perangkat hanya membuka pemilih berkas, potret kartu melalui aplikasi Kamera, lalu gunakan **Pilih foto**. Pilihan yang muncul bergantung pada dukungan perangkat terhadap [pengambilan gambar melalui pemilih berkas](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture).
3. Periksa ID hasil pindai dan cocokkan dengan kartu. Untuk pinjaman langsung, gunakan **Foto barcode buku** untuk eksemplar, kemudian **Periksa pinjaman**. Petugas tetap harus mengonfirmasi transaksi. Pemindai USB dan pengetikan manual juga tersedia.

Maosku tidak meminta akses video browser. Aplikasi membaca foto secara lokal dengan [ZXing](https://github.com/Sec-ant/zxing-wasm), tanpa mengirim atau menyimpan berkas foto di server. Aplikasi Kamera perangkat dapat menyimpan salinan di galeri. Jaga privasi anggota dengan hanya memotret area kode dan menghapus foto dari galeri sesudah digunakan. Jika tidak terbaca atau ada beberapa kode, foto ulang satu kode dari jarak lebih dekat.

## Aksesibilitas dan bacaan luring

- Tombol aksesibilitas di bagian atas mengatur ukuran teks, kontras dan bahasa menu utama Indonesia atau Jawa. Konten dan formulir tetap berbahasa Indonesia. Tombol `/` memindahkan fokus ke pencarian. Tekan Esc untuk menutup dialog.
- Pembaca menyediakan pembesaran teks dan **Baca nyaring** jika perangkat memiliki mesin suara bahasa Indonesia. Ketersediaan suara, termasuk saat luring, bergantung pada perangkat.
- Saat daring, buka buku dan pilih **Unduh untuk luring**. Setelah tersimpan, beranda dapat dibuka kembali dari peramban yang sama atau PWA yang dipasang. Gunakan perangkat pribadi. Kerangka aplikasi disimpan oleh service worker dan teks pilihan di penyimpanan lokal peramban. Pengembalian, keluar dan pemeriksaan masa aktif menghapus salinan. Perangkat yang masih luring mendapat pembaruan server saat tersambung kembali. Isi yang disimpan lokal tidak terenkripsi dan tidak dilindungi DRM.
- Peminjaman, pendaftaran, pengelolaan data dan verifikasi stok memerlukan koneksi ke server. Menghapus data situs menghapus unduhan. Jangan menggunakan mode privat untuk menyimpan bacaan jangka panjang.

## Peladen bersama dan akses dari HP

Alamat 127.0.0.1 menunjuk perangkat yang membukanya. Agar HP dan laptop memakai stok yang sama, gunakan satu peladen dengan penyimpanan persisten dan alamat HTTPS yang bisa dijangkau keduanya. Aplikasi ini belum dipublikasikan. Jangan meneruskan alamat demo melalui proksi atau terowongan ke publik.

1. Salin `.env.example` menjadi `.env` di peladen. Gunakan `NODE_ENV=production`, `DEMO=0`, dan `DB_PATH` baru. Basis data demo ditolak saat mode demo mati. Tetapkan `PUBLIC_ORIGIN` persis sesuai alamat HTTPS tanpa garis miring akhir.
2. Isi `SUPERADMIN_PASSWORD` dengan kata sandi unik untuk inisialisasi akun `superadmin`. Hapus nilai dari konfigurasi setelah pengguna pertama dibuat. Kata sandi disimpan sebagai hash scrypt dengan salt acak. Cookie sesi di produksi membutuhkan HTTPS. Jangan membagikan berkas `.env`, basis data atau cadangan.
3. Isi `SMTP_URL` dan `SMTP_FROM` untuk mengirim kode email. Gunakan alamat pengirim milik perpustakaan dan URL SMTP yang diberikan penyedia. Tanpa konfigurasi ini, pendaftaran email produksi ditutup. Akun dapat dibuat oleh superadmin.
4. Untuk login Google, daftarkan origin aplikasi pada klien web Google lalu isi `GOOGLE_CLIENT_ID`. Tombol Google hanya muncul jika dikonfigurasi. Server [memvalidasi token Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) dan mengidentifikasi akun berdasarkan subjek Google. Alamat email yang sudah terpakai tidak ditautkan otomatis.
5. Jalankan `npm ci`, `npm run build`, lalu `npm start`. Tempatkan proksi HTTPS seperti Caddy di depan proses Node yang mendengarkan pada 127.0.0.1. Teruskan seluruh rute, termasuk `/api`, `/shell.json` dan `/sw.js`. Atur pembatasan permintaan di proksi. Pada aplikasi, pembatasan login berdasar IP dapat mengelompokkan pengguna yang berbagi proksi.
6. Basis data produksi diawali tanpa koleksi. Isi cabang, jam, peta, dan katalog sesuai kondisi nyata. Atur akses berkas, jadwal pencadangan SQLite yang konsisten dengan WAL, masa simpan dan pengujian pemulihan sebelum memakai data anggota. Tinjau kembali beban katalog besar karena pengambilan data saat ini mencakup seluruh metadata koleksi.

## Konten dan interoperabilitas

Naskah demo dibuat untuk aplikasi ini dengan nama pena fiktif. Gunakan kembali naskah contoh sesuai [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Edisi [Habis Gelap Terbitlah Terang di Wikisumber](https://id.wikisource.org/wiki/Berkas:Habis_Gelap_Terbitlah_Terang.pdf) ditautkan sebagai sumber eksternal. Buku komersial contoh hanya memakai metadata dan ilustrasi sampul.

Sebelum membuka akses teks, petugas perlu memastikan hak distribusi serta kuota salinan. Masukkan teks biasa, sumber, atribusi dan ketentuan lisensi lewat formulir judul. Label `CC BY 4.0`, `CC0` dan `Domain publik` mengizinkan penyimpanan luring di aplikasi. Untuk buku mitra yang memerlukan aplikasi lain, isi URL resmi pada sumber dan setel batas digital ke nol. Maosku tidak memiliki perjanjian otomatis dengan penerbit, iPusnas atau Gramedia Digital.

- **SLiMS** tersedia melalui [format CSV bibliografi](https://slims.web.id/docs/user-guide/Modules/Bibliography/Data%20Export/) di **Kelola Pustaka → Impor & ekspor**. Impor UTF-8 maksimal 1 MB atau 2.000 judul per operasi. Tiap baris menambah judul baru dengan kategori usia dewasa awal, tanpa eksemplar atau isi buku. Impor ulang dapat membuat duplikat. Periksa usia, tambahkan stok dan uji dengan contoh berkas instalasi target dahulu.
- Ekspor Dublin Core XML dan [MARC21 XML](https://www.loc.gov/marc/bibliographic/ecbdlist.html) menyediakan pemetaan bibliografi dasar. Ekspor CSV SLiMS mencakup kode eksemplar. Semua ekspor katalog mengecualikan identitas peminjam dan isi buku.
- Perpustakaan target dan versi SLiMS belum diberikan. Sinkronisasi langsung belum diaktifkan. Untuk masuk [jejaring Indonesia OneSearch](https://www.perpusnas.go.id/berita/jejaring-indonesia-one-search-koordinasi-dan-advokasi-di-bogor), koordinasikan pendaftaran institusi dan repositori dengan Perpusnas. Gunakan layanan OAI-PMH pada repositori yang disetujui, misalnya instalasi SLiMS yang sudah dikonfigurasi. Aplikasi ini belum menyediakan endpoint OAI-PMH sendiri.

## Pengujian

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

Pengujian memakai basis data terpisah. Uji antarmuka menggunakan Chrome lokal melalui Playwright. Bila jalur Chrome berbeda, setel variabel lingkungan `CHROME_PATH`. Tangkapan layar tersimpan di `test-results`. Uji pemindaian memakai berkas JPEG dengan QR dari kartu Maosku dan barcode Code 128 saat akses video browser diblokir. Pengujian aplikasi Kamera pada HP fisik, SMTP, Google, perangkat pemindai dan data perpustakaan nyata memerlukan lingkungan yang bersangkutan.
