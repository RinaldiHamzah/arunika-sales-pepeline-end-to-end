# Arunika Beauty - E-Commerce Sales Data Pipeline

Arunika Beauty E-Commerce Sales Data Pipeline menggabungkan transaksi dari Shopee, Tokopedia, Website, dan toko offline dengan Master Produk sebagai referensi. Data melewati pemeriksaan kualitas dan transformasi sebelum disimpan dalam warehouse berbentuk star schema. Dashboard menyajikan analitik penjualan, sementara Airflow menjadwalkan proses pipeline.

Tujuan proyek ini adalah menyediakan data penjualan yang dapat dipercaya dan ditelusuri: nilai penjualan, kontribusi setiap kanal, produk terlaris, kualitas data sumber, dan status pipeline.

README ini menjelaskan cara menjalankan proyek, alur pipeline, struktur database, asumsi bisnis, dan keputusan teknis. Definisi kolom tersedia di [Kamus Data](docs/data_dictionary.md), sedangkan relasi tabel ditampilkan di [ERD](docs/erd.md).

```mermaid
flowchart LR
    A[CSV source] --> B[Extract dan Checksum]
    B --> C[Filter Incremental]
    C --> D[Raw Layer]
    D --> E[Data Quality Check]
    E -->|Valid| F[Transformasi dan Pemetaan Produk]
    F --> G[Staging]
    G --> H[Dimensi dan Fact]
    H --> I[SQL Analytics]
    I --> J[Dashboard]
    E -->|Rejected atau Duplicate| K[Audit]
    L[Airflow, Dashboard, atau CLI] --> B
    L -.-> M[Logging dan Monitoring]
```

## Tampilan Dashboard

Dashboard Arunika menyajikan ringkasan KPI, filter periode, analitik penjualan, rincian transaksi, dan pengaturan pipeline. Teal menjadi warna utama, dengan oranye sebagai aksen.

### Ringkasan

![Halaman Ringkasan Dashboard Arunika](docs/images/dashboard.png)

### Transaksi

![Halaman Transaksi Dashboard Arunika](docs/images/transaksi.png)

### Pengaturan

![Halaman Pengaturan Dashboard Arunika](docs/images/pengaturan.png)


## Fitur Utama

- Menggabungkan empat sumber transaksi CSV—Shopee, Tokopedia, Website, dan Offline Store—dengan satu CSV Product Master sebagai referensi.
- Memvalidasi struktur dan isi data sebelum masuk ke warehouse.
- Menyimpan metadata ingestion, hasil validasi, lineage, dan audit pipeline.
- Memuat dimensi dan fact sales ke PostgreSQL star schema.
- Menghindari pemuatan ulang baris yang identik melalui fingerprint/hash.
- Menampilkan KPI penjualan, tren bulanan, kanal, status pesanan, kota, merek, kategori, SKU, dan produk terlaris.
- Menyediakan filter tanggal, kanal, status, kategori, merek, dan produk.
- Menyediakan tabel transaksi dengan pagination dan export CSV.
- Menyediakan pencarian transaksi dan export CSV berdasarkan hasil filter.
- Menyediakan halaman Pengaturan untuk upload CSV, menjalankan pipeline, dan melihat riwayat eksekusi.
- Menampilkan grafik peringkat Produk dengan gradasi teal dan aksen pada peringkat pertama; warna status dan tren tetap membedakan arti metriknya.
- Menjalankan pipeline terjadwal melalui Apache Airflow.
- Mengirim laporan pipeline melalui email jika SMTP dikonfigurasi.

## Stack Teknologi

| Bagian | Teknologi |
| --- | --- |
| Bahasa utama | Python 3.12+ |
| Web dashboard | Flask, HTML, CSS, JavaScript ES modules |
| Web server | Waitress |
| Database | PostgreSQL 16 |
| Akses database | SQLAlchemy, psycopg, asyncpg |
| Transformasi data | pandas |
| Migration | Alembic |
| Orkestrasi | Apache Airflow 3.3 |
| Visualisasi | Chart.js lokal, Plotly untuk analisis |
| Container | Docker dan Docker Compose |
| Pengujian | pytest, browser smoke test berbasis Node.js dan Chromium/Edge |
| Quality tools | Ruff dan pre-commit |
| Zona waktu | `Asia/Jakarta` / WIB |

### Visual Stack

#### Runtime dan Web

<p>
   <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python 3.12 or newer">
   <img src="https://img.shields.io/badge/Flask-3.1%2B-000000?logo=flask&logoColor=white" alt="Flask">
   <img src="https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=111111" alt="JavaScript ES modules">
   <img src="https://img.shields.io/badge/Waitress-Web%20Server-4B8BBE" alt="Waitress web server">
</p>

#### Data dan Database

<p>
   <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16">
   <img src="https://img.shields.io/badge/pandas-3.0.5-150458?logo=pandas&logoColor=white" alt="pandas">
   <img src="https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white" alt="SQLAlchemy">
   <img src="https://img.shields.io/badge/Alembic-Migrations-6BA81E" alt="Alembic">
</p>

#### Orkestrasi dan Infrastruktur

<p>
   <img src="https://img.shields.io/badge/Apache%20Airflow-3.3-017CEE?logo=apacheairflow&logoColor=white" alt="Apache Airflow 3.3">
   <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose">
   <img src="https://img.shields.io/badge/Chart.js-Local-FF6384?logo=chartdotjs&logoColor=white" alt="Chart.js">
</p>

#### Quality dan Pengujian

<p>
   <img src="https://img.shields.io/badge/pytest-9%2B-0A9EDC?logo=pytest&logoColor=white" alt="pytest">
   <img src="https://img.shields.io/badge/Ruff-Linting-D7FF64?logo=ruff&logoColor=111111" alt="Ruff">
   <img src="https://img.shields.io/badge/pre--commit-Hooks-FAB040?logo=precommit&logoColor=111111" alt="pre-commit">
   <img src="https://img.shields.io/badge/Chromium-Browser%20Smoke-4285F4?logo=googlechrome&logoColor=white" alt="Chromium browser smoke test">
</p>


## Arsitektur Proyek

```text
Ecommerce Sales/
|- airflow/                 DAG dan konfigurasi orkestrasi
|- alembic/                 Migration database
|- analisis/                Notebook analisis eksploratif
|- dashboard/               Entry point `app.py`, route API, service dashboard, template, aset, dan smoke test
|- data/source/             CSV sumber penjualan dan master produk
|- data/processed/          Hasil export data bersih
|- database/schema/         SQL bootstrap schema PostgreSQL
|- docs/                    Dokumentasi arsitektur, kualitas, ERD, dan runbook
|- pipeline/                Extract, load, transform, reporting, dan validation
|- scripts/                 Pemeriksaan warehouse, freshness, dan kontrak data
|- tests/                   Test suite proyek
|- docker-compose.yml       Service PostgreSQL, pipeline, dashboard, Airflow, dan pgAdmin
```

## Service Docker

`docker compose up -d --build` menyiapkan service berikut tanpa menjalankan ETL otomatis. Migrasi skema aplikasi berjalan sebagai tugas satu kali; service `pipeline` hanya dijalankan secara eksplisit dengan profile `jobs`.

| Service | Fungsi | Akses lokal |
| --- | --- | --- |
| `postgres` | Database warehouse dan audit | `127.0.0.1:5433` |
| `app-db-migrate` | Menerapkan migrasi skema aplikasi | Internal Docker; tugas satu kali |
| `pipeline` | Menjalankan ETL sesuai permintaan | Profile `jobs`; tidak otomatis |
| `dashboard` | Dashboard Flask untuk analitik dan operasi | `http://127.0.0.1:8501` |
| `airflow-webserver` | UI dan API Airflow | `http://127.0.0.1:8080` |
| `airflow-scheduler` | Menjalankan task sesuai jadwal | Internal Docker |
| `airflow-dag-processor` | Memuat dan memproses DAG | Internal Docker |
| `airflow-init` | Menyiapkan metadata database Airflow | Internal Docker |
| `pgadmin` | Tool opsional untuk inspeksi PostgreSQL | Profile `tools` |

## Prasyarat

Pastikan tersedia:

- Docker Desktop dengan Docker Compose.
- Python 3.12 atau lebih baru untuk menjalankan tool lokal.
- Node.js 22 atau lebih baru untuk browser smoke test.
- Chrome atau Microsoft Edge untuk test browser.
- Git jika proyek diambil dari repository.

Python lokal dapat digunakan untuk menjalankan pengujian dan skrip pemeriksaan tanpa Docker.

## Quick Start dengan Docker

1. Buat file environment dari contoh yang tersedia.

   ```powershell
   Copy-Item .env.example .env
   ```

2. Isi nilai password dan secret di `.env`. Jangan commit file tersebut.

3. Jalankan service aplikasi. Langkah ini menyiapkan database dan skema, tetapi tidak memuat CSV ke warehouse.

   ```powershell
   docker compose up -d --build
   ```

4. Periksa service yang aktif.

   ```powershell
   docker compose ps
   ```

5. Setelah memeriksa file sumber, jalankan ETL pertama secara eksplisit jika diinginkan:

   ```powershell
   docker compose --profile jobs run --rm pipeline
   ```

6. Buka aplikasi:

   - Dashboard: `http://127.0.0.1:8501`
   - Airflow: `http://127.0.0.1:8080`

7. Hentikan service jika sudah selesai.

   ```powershell
   docker compose down
   ```

Secara default, PostgreSQL hanya menerima koneksi lokal melalui `127.0.0.1:5433`.

## Konfigurasi Environment

Minimal konfigurasi yang perlu diisi di `.env`:

```env
POSTGRES_DB=ecommerce_sales
POSTGRES_USER=ecommerce_user
POSTGRES_PASSWORD=ganti-dengan-password-kuat
DASHBOARD_ADMIN_TOKEN=ganti-dengan-token-admin
AIRFLOW_ADMIN_USERNAME=admin
AIRFLOW_ADMIN_PASSWORD=ganti-dengan-password-airflow
AIRFLOW_FERNET_KEY=ganti-dengan-fernet-key
AIRFLOW_SECRET_KEY=ganti-dengan-secret-key
APP_TIMEZONE=Asia/Jakarta
```

Konfigurasi email bersifat opsional:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
SMTP_USERNAME=alamat-pengirim@gmail.com
SMTP_PASSWORD=gmail_app_password
SMTP_FROM=alamat-pengirim@gmail.com
PIPELINE_REPORT_RECIPIENTS=penerima1@gmail.com,penerima2@gmail.com
```

Untuk Gmail, gunakan App Password, bukan password akun Gmail biasa.

## Menggunakan Dashboard

### Ringkasan

Gunakan halaman Ringkasan untuk melihat KPI, tren penjualan, kontribusi channel, status pesanan, kota, brand, kategori, SKU, dan produk terlaris.

1. Pilih periode cepat atau tanggal mulai dan selesai.
2. Pilih filter kanal, status, kategori, merek, atau produk bila diperlukan.
3. Klik **Apply**.
4. Buka tab **Penjualan** atau **Produk** untuk analitik yang lebih spesifik.

### Transaksi

Halaman Transaksi menampilkan baris transaksi sesuai filter terakhir dari Ringkasan. Tersedia pagination dan tombol **Unduh CSV**.

### Pengaturan

Token Administrator diperlukan untuk operasi yang membutuhkan akses admin:

1. Masukkan token pada area **Token Administrator**.
2. Pilih sumber data dan unggah CSV. Upload hanya menyimpan batch ke file sumber; dashboard tidak langsung menjalankan pipeline. Anda dapat mengunggah beberapa sumber sebelum pemrosesan.
3. Setelah upload selesai, klik **Jalankan** untuk memproses data yang sudah tersimpan. Gunakan **Check Status** untuk memuat ulang riwayat.
4. Status upload dan status pipeline ditampilkan terpisah. Baris yang sudah pernah diproses dapat dilewati oleh incremental loading, sehingga upload berhasil tidak selalu berarti ada baris baru di warehouse.

Token tidak disimpan di `localStorage`; dashboard hanya menggunakannya selama halaman masih terbuka.

## Menjalankan Pipeline secara Manual

Dengan virtual environment repository:

```powershell
.\env\Scripts\python.exe -m pipeline.runner
.\env\Scripts\python.exe .\scripts\check_warehouse.py
```

Periksa freshness source bila diperlukan:

```powershell
.\env\Scripts\python.exe .\scripts\check_freshness.py
```

Hasil run tersimpan di `audit.pipeline_runs` dan `logs/pipeline.log`. Jika SMTP aktif, laporan juga dikirim ke penerima yang dikonfigurasi.

Baris sumber yang sama dengan snapshot sukses sebelumnya dihitung sebagai `skipped_unchanged_records`. Baris tersebut tidak dimuat ulang atau divalidasi kembali.

## Menambahkan Data Baru

Sumber data berada di folder `data/source/`:

```text
data/source/product_master.csv
data/source/shopee.csv
data/source/tokopedia.csv
data/source/website.csv
data/source/offline.csv
data/source/promo_master.csv
```

CSV transaksi dapat ditambahkan melalui dashboard atau ditempatkan langsung di folder sumber. `promo_master.csv` berisi katalog promo; kode dan diskon aktual dicatat di empat CSV kanal pada grain baris item. Jika sumber memberi diskon tingkat order, alokasikan terlebih dahulu ke item dan pastikan total alokasi sama dengan diskon order. Pipeline memvalidasi kode dan nilai, tetapi tidak menebak atau mengalokasikan nominalnya. CSV order-promo versi lama serta salinan kanal sebelum migrasi tersimpan di `data/source/archive/` dan tidak diproses pipeline.

Data di repository hanya untuk simulasi; data tersebut bukan katalog atau harga resmi Arunika.

## Airflow

DAG `ecommerce_sales_pipeline` berada di `airflow/orchestration.py` dan dijadwalkan setiap hari pukul **13.00 WIB** dengan cron berikut:

```text
0 13 * * *
```

Pastikan service `airflow-scheduler` dan `airflow-dag-processor` berjalan. Eksekusi dari terminal, dashboard, dan Airflow memakai komponen pipeline yang sama, sehingga hasilnya tercatat dengan format audit yang konsisten.

## Database dan Migration

Schema PostgreSQL dibagi menjadi beberapa area:

| Schema | Tabel penting | Grain, key, dan fungsi |
| --- | --- | --- |
| `raw` | `shopee_orders`, `tokopedia_transactions`, `website_transactions`, `offline_store_sales`, `product_master`, `promo_master`, `return_events` | Satu baris sumber per ingestion. `raw_record_id` adalah PK; `ingestion_run_id` menghubungkan record ke run audit. Nilai sumber dan payload asli disimpan sebelum validasi. |
| `staging` | `stg_sales`, `stg_returns` | Baris canonical valid sebelum warehouse. Sales bergraing satu line item; return satu event item, dengan business key masing-masing. Keduanya menyimpan `source_raw_record_id` untuk lineage. |
| `warehouse` | `fact_sales`, `dim_date`, `dim_product`, `dim_customer`, `dim_channel`, `dim_payment`, `dim_promotion` | Star schema untuk analitik. Grain fact adalah satu baris item transaksi source. `sales_key` adalah PK; `date_key`, `product_key`, `customer_key`, `channel_key`, dan `payment_key` adalah FK. Business key fact adalah `(source_name, source_order_id, source_line_number)`. |
| `audit` | `pipeline_runs`, `pipeline_stage_runs`, `source_ingestions`, `source_snapshots`, `data_quality_results`, `rejected_records`, `pipeline_watermarks` | Satu baris per run, tahap, source, rule, record rejected, atau snapshot sesuai fungsi tabel. Menyimpan hasil operasional, durasi, kualitas, dan jejak incremental. |

Pada staging, `source_raw_record_id` adalah referensi lineage yang dijaga pipeline; foreign key warehouse ke seluruh dimensi ditegakkan oleh PostgreSQL. Detail PK, FK, tipe kolom, dan grain setiap tabel ada pada [Kamus Data](docs/data_dictionary.md).

SQL dalam `database/schema/` digunakan saat volume PostgreSQL baru dibuat. Untuk database yang sudah ada, jalankan migration:

```powershell
.\env\Scripts\python.exe -m alembic upgrade head
```

## Keputusan Teknis dan Asumsi Bisnis

### Keputusan teknis

- PostgreSQL memakai empat schema: `raw`, `staging`, `warehouse`, dan `audit`.
- Raw adalah landing layer: payload source baru/berubah dipersist sebelum quality check atau transformasi.
- Incremental loading memakai checksum file dan payload hash per baris. Run tanpa perubahan berhenti setelah pemeriksaan snapshot; pipeline tidak mengulang quality check atau load downstream.
- Pencarian fact untuk mendeteksi transaksi baru atau koreksi dibatasi pada business key kandidat run saat ini, bukan membaca seluruh fact ke memori. `source_record_hash` membedakan transaksi identik dari koreksi.
- Warehouse menggunakan star schema dengan `fact_sales` sebagai fact utama dan dimensi tanggal, produk, customer, channel, serta pembayaran.
- Alembic mengelola perubahan schema melalui migration, sehingga pembaruan database tidak memerlukan penghapusan Docker volume.
- Semua waktu aplikasi, audit, dashboard, dan Airflow memakai WIB (`Asia/Jakarta`).

### Asumsi bisnis

- Grain `fact_sales` adalah satu baris item pada satu transaksi source. Satu order dapat memuat 1 hingga N item, termasuk SKU yang sama pada nomor item berbeda.
- Business key transaksi memakai `(source_name, source_order_id, source_line_number)`. Nomor item berasal dari kolom native setiap source dan wajib integer positif; `source_record_hash` hanya mendeteksi perubahan isi. CSV contoh menyediakan pesanan 1, 2, 3, 5, dan 10 item serta pesanan acak 1–10 item.
- `Gross Order Value` menjumlahkan `gross_amount` semua status; `Gross Sales Eligible` hanya memasukkan status `COMPLETED` dan `RETURNED`, bukan `CANCELLED`.
- `Sales After Discount` = gross eligible − diskon item. `Net Sales After Refund` = Sales After Discount − refund berstatus `PROCESSED`; refund pending/gagal tidak mengurangi net. Sales berstatus `RETURNED` tetap menyimpan gross/net item asal dan koreksinya dicatat melalui event retur, bukan dengan mengurangi penjualan dua kali.
- `Unit Return Rate` = unit retur berstatus `APPROVED`/`PROCESSED` ÷ unit eligible. Dashboard juga menyediakan `Order Return Rate` dan `Order-Line Return Rate`; jangan menyebutnya hanya “Return Rate” tanpa menyebut basisnya.
- CSV lama tanpa kolom diskon tetap didukung; kolom hilang atau kosong diperlakukan sebagai diskon nol, sehingga metrik diskon hanya selengkap data yang dilaporkan sumber.
- Kode promo dan diskon aktual ada pada setiap baris item di CSV kanal; jika sumber memberi diskon order, alokasi dilakukan sebelum upload dan jumlahnya harus tetap sama dengan diskon order.
- Kode promo pada tiap baris kanal dipetakan ke `promo_master.csv`; nilai `discount_amount` harus sudah berada pada grain item dan tidak boleh dihitung ulang dari aturan master.
- Tanpa `data/source/source_manifest.json`, sumber dianggap batch incremental dan baris yang hilang tidak dinonaktifkan. Rekonsiliasi hanya berlaku untuk `FULL_SNAPSHOT`, scope `ALL_HISTORY`, timestamp berzona waktu, dan `COMPLETE`; fact hilang di-soft-deactivate, tidak dihapus.
- Koreksi dengan business key sama dan hash berbeda di-upsert; baris nonaktif yang muncul lagi diaktifkan kembali.
- CSV dalam repository adalah data sample/simulasi, bukan data operasional atau harga resmi. Seluruh ID retur berawalan `RET-DEMO-` adalah event sintetis untuk demo; nilai refund simulasi bukan bukti pembayaran/refund bisnis aktual. Ganti atau pisahkan data tersebut sebelum memakai KPI sebagai laporan bisnis.

## SQL Analytics dan Laporan Kualitas

View SQL yang menjadi sumber analitik tersedia di PostgreSQL:

```text
warehouse.v_sales_detail
warehouse.v_sales_kpi
warehouse.v_sales_monthly_kpi
warehouse.v_sales_channel_kpi
warehouse.v_top_product_kpi
warehouse.v_sales_status_kpi
audit.v_data_quality_by_rule
audit.v_data_quality_report
```

Endpoint Overview memakai agregasi SQL pada `warehouse.v_sales_detail` sesuai filter yang dipilih pengguna. PostgreSQL menghitung gross sales, net sales, return rate, AOV, tren bulanan, kontribusi kanal, produk, status, kategori, kota, merek, dan SKU. Python menyajikan hasil query tersebut ke dashboard dan menyediakan rincian transaksi.

Grafik peringkat Produk membedakan posisi teratas dengan aksen dan memakai gradasi teal untuk bar lainnya. Perbedaan warna tersebut hanya membantu membaca urutan; ukuran bar tetap menunjukkan nilai penjualan bersih.

Contoh KPI utama:

```sql
SELECT * FROM warehouse.v_sales_kpi;
SELECT * FROM warehouse.v_sales_monthly_kpi ORDER BY month_start;
SELECT * FROM warehouse.v_sales_channel_kpi ORDER BY net_sales_completed DESC;
SELECT * FROM warehouse.v_top_product_kpi ORDER BY net_sales_completed DESC LIMIT 10;
```

Laporan pemeriksaan kualitas untuk setiap sumber dan aturan pada run terbaru:

```powershell
.\env\Scripts\python.exe .\scripts\report_data_quality.py
```

Dokumentasi rule dan perlakuannya ada di [Kualitas Data](docs/data_quality.md). ERD dan definisi field tersedia di [ERD](docs/erd.md) serta [Kamus Data](docs/data_dictionary.md).

## Pengujian dan Quality Check

Test biasa:

```powershell
.\env\Scripts\python.exe .\tests\main.py
```

Test lengkap, termasuk PostgreSQL terisolasi dan browser smoke test:

```powershell
.\env\Scripts\python.exe .\tests\main.py --full
```

Smoke test dashboard saja:

```powershell
node dashboard/tests/browser_smoke.mjs
```

Smoke test mencakup viewport 320 sampai 1440 piksel, navigasi, tab analitik, kartu mobile, filter, pagination, upload, pipeline, riwayat, pemulihan API, dan fallback chart.

Pemeriksaan tambahan:

```powershell
.\env\Scripts\python.exe .\scripts\check_clean_contract.py
.\env\Scripts\python.exe .\scripts\check_freshness.py
.\env\Scripts\python.exe .\scripts\check_warehouse.py
```

Test menggunakan database `ecommerce_sales_test` yang terpisah dari warehouse development, tidak mengubah source utama, dan tidak mengirim email.

## Analisis dan Export Data Bersih

Jalankan analisis validasi dengan:

```powershell
.\env\Scripts\python.exe -m pipeline.validation.analysis
```

Hasil export tersedia di `data/processed/`. Notebook eksplorasi berada di folder `analisis/` dan tidak menjadi bagian dari runtime dashboard.


## Dokumentasi Lanjutan

- [Panduan Analisis Data](analisis/README.md)
- [Panduan Database](database/README.md) 
- [Arsitektur Sistem](docs/architecture.md)
- [Kualitas Data](docs/data_quality.md)
- [Kamus Data](docs/data_dictionary.md)
- [ERD](docs/erd.md)
- [Technical Runbook](docs/technical_runbook.md)
- [Technical Project](docs/technical_project.md)
- [Database Schema](database/README.md)
- [Dashboard dan UI/UX](dashboard/README.md)

## Catatan Project

Arunika Beauty E-Commerce Sales Data Pipeline dirancang sebagai proyek pembelajaran dan operasional internal. Fokusnya bukan hanya membuat grafik, tetapi membangun jalur data yang dapat ditelusuri: source dapat divalidasi, transformasi dapat diaudit, warehouse dapat diperiksa, dan hasil analitik dapat digunakan kembali oleh dashboard maupun laporan pipeline.
