# Heroes — Financial Intelligence Dashboard

Dibuat oleh [Lalu Arif Trasna Ashari](https://github.com/LALUARIFTA) · [Portofolio](https://porto.laluarif.site/)

Template dashboard keuangan responsif dengan data contoh. Bisa dijalankan tanpa akun, server backend, atau API key.

**[Buka demo di GitHub Pages](https://laluarifta.github.io/heroes_financial_intelligence_dashboard-/)**

## Preview

![Preview Heroes Financial Intelligence Dashboard dengan kartu pendapatan, grafik, aktivitas, dan asisten demo](docs/images/dashboard-preview.png)

## Fitur

- Empat tampilan: Dashboard, Analytics, Transactions, dan Cashflow.
- Grafik interaktif, pencarian, filter, serta ekspor CSV.
- Tambah, ubah, dan hapus data contoh. Perubahan disimpan di `localStorage` pada browser yang digunakan. Pilih **Reset Data Default** di menu profil untuk mengembalikannya.
- Asisten dan sakelar integrasi adalah simulasi lokal, bukan koneksi ke layanan AI, bank, atau penyimpanan cloud. Jangan masukkan data keuangan sensitif ke demo.

## Menjalankan secara lokal

Gunakan Node.js **22.12+** (seri 22) atau **24+** beserta npm.

```bash
npm ci
npm run dev
```

Buka URL yang muncul di terminal. Untuk menguji hasil build produksi:

```bash
npm run build
npm run preview
```

## Struktur proyek

```text
.
├── .github/workflows/pages.yml      # Build dan deploy GitHub Pages
├── docs/images/dashboard-preview.png
├── index.html                       # Markup dan layout empat tampilan
├── src/
│   ├── assets/                      # Avatar demo
│   ├── data/demo.js                 # Data contoh dan nilai awal
│   ├── styles/dashboard.css         # Tailwind dan gaya khusus dashboard
│   ├── ui/icons.js                  # Ikon yang dipakai dashboard
│   └── main.js                      # Navigasi, grafik, tabel, dan interaksi
├── tailwind.config.js               # Token warna dan tipografi
└── vite.config.js                   # Build dengan path relatif
```

## Menggunakan dan menerbitkan template

1. Pilih **Use this template** di GitHub untuk membuat repo sendiri.
2. Ubah isi `src/data/demo.js` untuk mengganti data contoh, dan sesuaikan tampilan di `index.html` serta `src/styles/dashboard.css`.
3. Untuk menerbitkan demo publik di repo sendiri, pilih **Settings → Pages → Source → GitHub Actions**. Jalankan **Deploy to GitHub Pages** dari tab **Actions**, atau push perubahan ke `main`.
4. Perbarui link demo di README dengan URL dari **Settings → Pages** milik repo baru.

Hasil build disimpan di `dist/` dan bisa juga diterbitkan di hosting statis lain.
