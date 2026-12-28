# Data Directory

Folder ini menyimpan data mentah, interim, dan hasil olahan secara lokal. File CSV/Parquet/DuckDB tidak di-commit ke Git agar repository tetap ringan dan reproducible.

## Sumber Dataset

- **Nama:** UCI Bank Marketing (`bank-full.csv`)
- **Dataset ID:** 222
- **URL:** https://archive.ics.uci.edu/dataset/222/bank+marketing
- **Lisensi:** CC BY 4.0

## Cara Mereproduksi Data

Jalankan perintah berikut dari root repository:

```bash
uv run python -m before_the_call.data.run_phase01
```

Script tersebut akan:
1. Mengunduh arsip resmi UCI Bank Marketing dan mengekstrak `bank-full.csv` ke `data/raw/`.
2. Menghitung SHA-256 checksum dan mencatat manifest ke `reports/data_quality/dataset_manifest.json`.
3. Menjalankan validasi skema menggunakan Pandera dan pemeriksaan kualitas data (Pandas + DuckDB).
4. Menyimpan hasil tervalidasi ke `data/interim/bank_full_validated.parquet` dan `data/interim/bank_marketing.duckdb`.
