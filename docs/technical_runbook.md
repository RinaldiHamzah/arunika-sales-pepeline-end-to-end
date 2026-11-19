# Runbook Operasional

## Tujuan

Dokumen ini menjadi panduan untuk menjalankan dan memantau pipeline, serta menangani kegagalan. Semua waktu menggunakan WIB (`Asia/Jakarta`).

Panduan ini ditujukan bagi operator dan developer. Jika layanan belum aktif, mulai dari bagian Menyalakan service.

## Menyalakan service

Jalankan service aplikasi dan migrasi skema tanpa memulai ETL:

```powershell
docker compose up -d --build
docker compose ps -a
```

Perintah ini menjalankan PostgreSQL, migrasi skema aplikasi, Dashboard, dan Airflow. Service `pipeline` berada pada profile `jobs`, sehingga tidak berjalan otomatis saat stack dinyalakan. Ini mencegah deploy atau restart service tanpa sengaja memproses file sumber ke warehouse. `app-db-migrate`, `airflow-init`, dan `airflow-db-bootstrap` dapat berstatus `Exited (0)` setelah tugasnya selesai.

Service yang diharapkan sehat adalah `postgres`, `dashboard`, `airflow-dag-processor`, `airflow-scheduler`, dan `airflow-webserver`.

Untuk menjalankan ETL secara eksplisit dari Docker setelah memeriksa file sumber:

```powershell
docker compose --profile jobs run --rm pipeline
```

Perintah tersebut menulis hasil ke database aplikasi. Alternatifnya, jalankan dari Dashboard atau tunggu jadwal Airflow.

## Menjalankan dan memeriksa pipeline

```powershell
.\env\Scripts\python.exe -m pipeline.runner
.\env\Scripts\python.exe .\scripts\check_warehouse.py
.\env\Scripts\python.exe .\scripts\check_freshness.py
.\env\Scripts\python.exe .\scripts\monitor_pipeline.py
```

Tambahkan opsi `--follow 10` pada `monitor_pipeline.py` untuk melihat pembaruan status setiap 10 detik.

Hasil pengujian teknis terbaru tersedia pada [testing-result.png](images/testing-result.png).

## Membaca hasil run

Tabel utama adalah `audit.pipeline_runs`.

| Metrik | Arti |
| --- | --- |
| `source_records` | Seluruh baris transaksi pada snapshot source. |
| `skipped_unchanged_records` | Baris identik yang dilewati sebelum validasi. |
| `extracted_records` | Kandidat baru atau berubah yang masuk validasi. |
| `validated_records` | Kandidat yang lolos validasi. |
| `rejected_records` | Kandidat yang ditolak oleh rule kualitas data. |
| `duplicate_records` | Duplikat dalam kandidat validasi. |
| `incremental_records` | Kandidat yang siap masuk warehouse. |
| `fact_skipped_records` | Kandidat valid yang sama dengan fact warehouse. |
| `loaded_records` | Fact yang ditulis, termasuk insert atau koreksi. |

Jika koreksi transaksi atau event return/refund yang sudah ada ditolak, fact warehouse terakhir yang valid tetap dipertahankan dan key-nya dicatat sebagai belum sinkron di `audit.stale_fact_corrections`. Panel Riwayat Pipeline pada halaman Pengaturan menampilkan sumber, key order/return, baris, run penolakan, dan alasan. Untuk `RETURN_EVENTS`, `source_order_id` pada audit menyimpan gabungan `KANAL:return_id`, sedangkan `source_line_number` menyimpan `return_line_number`. Setelah sumber diperbaiki dan baris valid kembali diproses, statusnya ditandai selesai (tidak dihapus) dengan run penyelesai.

```sql
SELECT source_name, source_order_id, source_line_number, rejected_run_id,
       rejection_reason, rejected_at
FROM audit.stale_fact_corrections
WHERE resolved_at IS NULL
ORDER BY rejected_at DESC;
```

Jika status run `SUCCESS` dan `extracted_records = 0`, tidak ada data baru atau perubahan pada sumber. Ini hasil normal; data lama tidak diproses ulang.

Pada kondisi tersebut, tahap validasi dan load staging/warehouse dilewati. Rekonsiliasi tetap dilakukan hanya untuk source yang dideklarasikan sebagai snapshot penuh yang lengkap; batch dicatat sebagai `SKIPPED`.

Saat isi CSV kanal berubah, periksa hasil rekonsiliasi dengan query berikut:

```sql
SELECT run_id, source_name, status, ingestion_mode, snapshot_scope,
       snapshot_timestamp, snapshot_completeness, source_records,
       observed_business_keys, deactivated_records, detail, reconciled_at
FROM audit.source_reconciliations
ORDER BY reconciled_at DESC
LIMIT 20;
```

Tanpa file `data/source/source_manifest.json`, semua kanal dianggap `INCREMENTAL_BATCH`; record yang tidak ada pada batch tidak dinonaktifkan. Untuk mengaktifkan rekonsiliasi, deklarasikan kanal sebagai `FULL_SNAPSHOT` dengan scope `ALL_HISTORY`, timestamp ISO-8601 berzona waktu, dan completeness `COMPLETE`. `SUCCESS` berarti snapshot itu berhasil dibandingkan. Fact yang hilang menjadi tidak aktif tetapi tetap tersimpan. Snapshot CSV yang hilang, rusak, key tidak valid, atau metadata parsial tidak boleh menonaktifkan fact.

Contoh deklarasi lengkap:

```json
{
  "sources": {
    "WEBSITE": {
      "ingestion_mode": "FULL_SNAPSHOT",
      "snapshot_scope": "ALL_HISTORY",
      "snapshot_timestamp": "2026-11-10T09:00:00+07:00",
      "snapshot_completeness": "COMPLETE"
    }
  }
}
```

Lihat tahap detail pada `audit.pipeline_stage_runs`. Log lokal berada di `logs/pipeline.log` dan `logs/dashboard.log`.

![Ringkasan monitoring pipeline](images/pipeline-monitoring.png)

*Bukti monitoring aktual dari `audit.pipeline_runs`.*

### Memantau run dari Dashboard

Upload CSV hanya menyimpan batch ke file sumber; upload tidak menjalankan pipeline. Setelah satu atau beberapa sumber diunggah, klik **Jalankan** untuk memulai proses secara terpisah. API mengembalikan `run_id` untuk eksekusi tersebut. Dashboard memeriksa `/api/pipeline/progress?run_id=<UUID>` kira-kira setiap satu detik dan berhenti saat run itu berstatus `SUCCESS` atau `FAILED`. Respons terminal memuat metrik sumber dan ringkasan run agar UI dapat membedakan baris baru/berubah dari batch yang seluruh isinya sudah pernah diproses. Karena dashboard mengikuti ID yang tepat, status run lama tidak membuat indikator tetap menunggu. Status audit disimpan sebelum email laporan dikirim; indikator karena itu mengikuti penyelesaian pipeline, bukan waktu tibanya email.

Jika halaman dimuat ulang saat run berjalan, buka Pengaturan, masukkan token administrator, lalu klik **Check Status**; UI akan menyambung ke run aktif dan meneruskan polling. Gangguan jaringan sementara pada endpoint status dicoba ulang otomatis hingga lima kali. Jika masih terputus, klik **Check Status** untuk mencoba menyambung lagi. Jika dashboard masih menampilkan status berjalan setelah riwayat menunjukkan run selesai, muat ulang halaman dengan `Ctrl+F5`. Pastikan juga backend dashboard memakai versi endpoint progress yang menerima parameter `run_id`.

## Jika pipeline gagal

1. Periksa `error_message` pada `audit.pipeline_runs`.
2. Periksa tahap yang gagal pada `audit.pipeline_stage_runs`.
3. Periksa `logs/pipeline.log`.
4. Perbaiki source, konfigurasi, atau service yang gagal.
5. Jalankan kembali pipeline. Mekanisme incremental dan idempotensi mencegah data yang sama dimuat berulang.

Jangan menghapus fact atau volume PostgreSQL sebagai langkah awal pemulihan.

## Airflow

DAG `ecommerce_sales_pipeline` didefinisikan di `airflow/orchestration.py` dan dijadwalkan setiap hari pukul 13.00 WIB. Jadwal dan status aktif DAG diatur melalui Airflow.

Jika file DAG atau Docker Compose berubah, terapkan konfigurasi dengan `docker compose up -d --build airflow-dag-processor airflow-scheduler airflow-webserver`. Perubahan kode Python pipeline memerlukan build ulang service aplikasi yang mengemas kode; jangan sertakan service `pipeline` kecuali memang ingin menjalankan ETL.

Periksa Airflow di `http://127.0.0.1:8080` dan health endpoint di `http://127.0.0.1:8080/api/v2/monitor/health`.

![Dependency task Airflow](images/airflow-dag.png)

Diagram tersebut menjelaskan dependency pada source code. Gunakan Grid atau Graph View Airflow untuk bukti UI pada run tertentu.

## Email dan alert

Laporan email menggunakan pengaturan SMTP di `.env`. Jika Gmail menolak koneksi dengan kode `534 5.7.9`, buat App Password baru dan masukkan nilainya ke `SMTP_PASSWORD`. Kegagalan email tidak membatalkan pipeline; detailnya dicatat dengan pesan `pipeline_email_failed` di log.

Laporan sukses merangkum hasil run yang bersangkutan. Jika ada data baru atau perubahan, laporan memuat jumlah transaksi yang masuk ke Raw Layer, hasil pemeriksaan kualitas, jumlah data yang lolos ke staging, dan fact yang ditulis. Jika sumber tidak berubah, metrik pemrosesan bernilai `0`. Hasil pemeriksaan kualitas dari run lama tidak disalin ke laporan baru.

`ALERT_WEBHOOK_URL` bersifat opsional untuk notifikasi kegagalan melalui webhook.

Verifikasi koneksi email secara terpisah dari ETL: periksa bahwa container dapat me-resolve `SMTP_HOST`, lalu kirim satu laporan uji bertanda jelas melalui konfigurasi penerima yang sudah ada. `pipeline_email_sent` membuktikan SMTP menerima pesan, bukan bahwa pesan sudah masuk inbox (filter spam/delivery tetap dikelola penyedia email).

## Batas rekonsiliasi sumber

Tanpa `data/source/source_manifest.json`, semua CSV diproses sebagai batch incremental. Baris yang hilang dari file tidak menonaktifkan fact. Rekonsiliasi penghilangan hanya aktif jika sumber secara eksplisit mendeklarasikan `FULL_SNAPSHOT`, scope `ALL_HISTORY`, timestamp berzona waktu, dan kelengkapan `COMPLETE`; uji skenario ini pada database terisolasi sebelum menggunakannya pada sumber bisnis.

Data sample di `data/source` bukan bukti transaksi operasional. Event ber-ID `RET-DEMO-*` dan nilai refund terkait bersifat simulasi; tandai dashboard/KPI sebagai demo sampai diganti dengan data aktual yang otoritatif.

## Migration dan deployment

Sebelum memakai kode baru pada database yang sudah ada, jalankan `.\env\Scripts\python.exe -m alembic upgrade head`.

Mulai ulang backend lokal setelah mengubah kode Python. Di Docker, build ulang service yang menjalankan kode pipeline; kode pipeline disalin ke image. Template dan aset di `dashboard/` dipasang sebagai volume, tetapi perubahan pada `dashboard/app.py` atau `dashboard/routes.py` tetap memerlukan restart service Dashboard. Jangan commit `.env`, log, atau kredensial.

### Integration test tidak menemukan revision Alembic

Jika integration test menampilkan pesan seperti `Can't locate revision identified by '20260928_11'`, database test masih menyimpan revision lama yang sudah tidak ada di source code. Bersihkan hanya container dan volume sementara milik profile test, lalu jalankan ulang test:

```powershell
docker compose --profile test rm -sfv postgres-test integration-tests
.\env\Scripts\python.exe .\tests\main.py --full
```

Perintah tersebut hanya menghapus state test terisolasi. Jangan gunakan perintah ini pada service `postgres` utama karena service tersebut menyimpan warehouse development.
