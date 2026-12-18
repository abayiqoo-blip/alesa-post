ALESA POST - CARA MENJALANKAN (WINDOWS 10/11)

1. Ekstrak ZIP ini.
2. Buka folder "alesa-post" di Visual Studio Code.
3. Pastikan Node.js sudah terpasang.
4. Salin file .env.example menjadi .env.
   Di VS Code: klik kanan .env.example > Copy, lalu Paste dan ubah nama salinannya menjadi .env.
5. Buka .env dan isi:
   - DOKU_CLIENT_ID = Client ID dari DOKU Sandbox
   - DOKU_SECRET_KEY = Secret Key dari DOKU Sandbox
   - ADMIN_PASSWORD = password admin buatan sendiri
   - SESSION_SECRET = teks acak panjang
   - ADMIN_WHATSAPP = nomor WhatsApp admin format 62...
   - POST_FEE = biaya jasa posting (default 3000)
6. Buka Terminal VS Code dan jalankan:
   npm.cmd install
   npm.cmd start
7. Buka browser: http://localhost:3000
8. Admin: http://localhost:3000/admin

PENTING TENTANG DOKU:
- Proyek ini menggunakan DOKU Checkout Sandbox secara default.
- Endpoint pembuatan pembayaran: POST /checkout/v1/payment.
- Saat lokal, DOKU tidak dapat mengirim webhook ke localhost. Untuk tes pembayaran sampai iklan otomatis terbit, server harus memiliki URL HTTPS publik (misalnya domain/hosting atau tunnel HTTPS).
- Atur Notification URL DOKU ke https://DOMAIN-KAMU/api/doku/notification jika override_notification_url tidak digunakan/ditolak oleh konfigurasi merchant.
- Pastikan URL webhook yang didaftarkan sama dengan Request-Target /api/doku/notification pada verifikasi signature.
- Uji dengan akun dan kredensial Sandbox. Jangan gunakan Secret Key Production saat DOKU_ENV=sandbox.
- Sebelum online, gunakan HTTPS, ganti password admin/session secret, dan gunakan penyimpanan session persisten.
- Pembayaran yang sukses baru menerbitkan iklan setelah notifikasi DOKU dengan signature valid diterima.
- Jangan pernah mengirim Secret Key DOKU ke orang lain atau menaruhnya di file frontend.

CATATAN:
- Harga jasa posting default ALESA POST adalah Rp3.000 dan dapat diubah dari POST_FEE di file .env.
- Format nomor WhatsApp penjual: 628xxxxxxxxxx.
- Foto akun menggunakan link HTTPS; fitur upload foto belum disertakan.
- Pastikan penjual memiliki hak untuk menjual akun dan mematuhi ketentuan game/platform.
