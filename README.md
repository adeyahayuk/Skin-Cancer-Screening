# Skrining Lesi Kulit

Purwarupa penelitian untuk skrining awal lesi kulit dari foto. Aplikasi ini bukan alat diagnosis medis dan hasilnya bisa salah.

## Struktur

```text
frontend/   React + Vite, kamera, crop, pratinjau, hasil
backend/    Django REST API, validasi gambar, inferensi model AI
```

Foto dikirim hanya untuk satu permintaan prediksi, diproses di memori, dan tidak disimpan di localStorage maupun backend.

## Menjalankan lokal

Gunakan Node.js 20+ untuk frontend. Backend membutuhkan Python 3.13.16 x64 dan paket model yang sama seperti Google Colab. TensorFlow native Windows menjalankan inference dengan CPU; dukungan GPU native Windows tidak tersedia untuk TensorFlow di atas 2.10.

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Isi `frontend/.env` dengan URL backend:

```env
VITE_API_URL=http://localhost:8000/api/predict/
```

### Backend

```powershell
cd backend
py -3.13 -m venv .venv313
.venv313\Scripts\Activate.ps1
pip install -r requirements.txt -r requirements-model.txt
Copy-Item .env.example .env
python manage.py runserver 0.0.0.0:8000
```

File `.env` dibaca otomatis. `CORS_ALLOWED_ORIGINS` harus berisi origin frontend yang tepat, dipisah koma bila ada lebih dari satu. Atur juga `DJANGO_ALLOWED_HOSTS` untuk host backend saat deploy. Jangan gunakan wildcard. URL API frontend dikonfigurasi hanya melalui `VITE_API_URL`.

### Environment variables

| Variable | Digunakan oleh | Tujuan |
|---|---|---|
| `VITE_API_URL` | Frontend | URL lengkap endpoint prediksi backend; wajib diisi. |
| `CORS_ALLOWED_ORIGINS` | Backend | Daftar origin frontend yang diizinkan, dipisahkan koma. |
| `DJANGO_ALLOWED_HOSTS` | Backend | Hostname backend yang diterima Django. |
| `DJANGO_SECRET_KEY` | Backend | Kunci Django dari environment deployment; jangan commit nilainya. |
| `DJANGO_DEBUG` | Backend | Aktifkan debug hanya untuk pengembangan lokal. |
| `MODEL_PATH` | Backend | Path model; default `backend/model/resnet50_finetuned_final.keras`. |

## API

`POST /api/predict/` menerima `multipart/form-data` dengan field `image` (JPEG atau PNG, maksimum 5 MB). Gambar divalidasi dan diproses di memori.

Respons sukses:

```json
{
  "label": "tidak_terindikasi",
  "score": 0.12,
  "threshold": 0.2915324866771698
}
```

`label` adalah `terindikasi` bila skor sekurangnya threshold, selain itu `tidak_terindikasi`. Kesalahan menggunakan status HTTP 400 atau 500 dan bentuk `{ "error": "pesan" }`. Frontend memberi batas waktu 30 detik.

## Model dan runtime inferensi

Model yang digunakan aplikasi tersedia di `backend/model/resnet50_finetuned_final.keras`. Backend memerlukan runtime TensorFlow/Keras; pasang dependensi di environment Python 3.13.16:

```powershell
pip install -r requirements.txt -r requirements-model.txt
```

Versi dari notebook Colab (2026-11-28): Python **3.13.16**, TensorFlow **2.21.0**, Keras **3.13.2**, NumPy **2.4.6**, dan Pillow **11.3.0**. Versi paket dipatok di `requirements-model.txt`; TensorFlow 2.21 menyediakan wheel Windows x64 untuk Python 3.13. Python lokal Windows 3.14 tidak cocok dengan runtime model yang dipatok, jadi pasang Python 3.13.16 x64 berdampingan, lalu buat virtualenv baru dengannya. Inference native Windows memakai CPU.

Contoh setup backend di PowerShell Windows setelah memasang Python 3.13.16 x64:

```powershell
cd backend
py -3.13 -m venv .venv313
.venv313\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt -r requirements-model.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
python manage.py runserver 127.0.0.1:8000
```

TensorFlow 2.11 ke atas tidak mendukung GPU native Windows; gunakan CPU untuk inference atau WSL2 bila ingin memakai GPU.

Backend memuat `load_model(..., compile=False)` sekali, memperbaiki orientasi EXIF, mengubah gambar ke RGB, resize 224×224 dengan nearest-neighbor, mengubah ke float32 dalam rentang 0–255, menjalankan `resnet50.preprocess_input` tanpa membagi dengan 255, lalu membaca satu keluaran sigmoid. Jika file model hilang atau gagal dimuat, API mengembalikan HTTP 500 dan tidak membuat prediksi pengganti.

## Uji di ponsel melalui HTTPS

API kamera browser memerlukan HTTPS (kecuali localhost). Jalankan frontend dan backend lokal, lalu buka frontend melalui tunnel HTTPS, misalnya Cloudflare Tunnel:

```powershell
cloudflared tunnel --url http://localhost:5173
```

Buka URL HTTPS tunnel di Chrome/Safari pada ponsel, izinkan akses kamera, dan pastikan `VITE_API_URL` mengarah ke backend HTTPS yang dapat dijangkau ponsel serta origin tunnel tercantum dalam `CORS_ALLOWED_ORIGINS`. Vite dev server menerima host tunnel untuk uji lokal. Periksa potret dan lanskap, izin kamera, foto ulang, serta respons backend.

## Keterbatasan

Model dirancang untuk enam jenis lesi: ACK, BCC, MEL, NEV, SCC, dan SEK. ACK (lesi pra-kanker) dilatih sebagai kelas bukan kanker. Kutil dan objek lain tidak dikenali. Hasil dapat salah; hasil negatif bukan jaminan aman. Lesi yang berubah, gatal, berdarah, atau mengkhawatirkan perlu diperiksa dokter.
