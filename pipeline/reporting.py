"""Satu kosakata pelaporan untuk runner, dashboard, dan email harian."""

from sqlalchemy import text

QUALITY_SECTIONS = (
    ("missing_value", "Missing value"),
    ("duplicate_business_key", "Duplikat business key"),
    ("invalid_quantity", "Kuantitas tidak valid"),
    ("invalid_price", "Harga atau nilai transaksi tidak valid"),
    ("invalid_status", "Status tidak valid"),
    ("invalid_date", "Tanggal tidak valid"),
    ("unmapped_product", "Produk tidak termapping"),
    ("type_cast_failure", "Konversi tipe gagal"),
)

RESULT_SOURCE_NAMES = {
    "shopee": "SHOPEE",
    "tokopedia": "TOKOPEDIA",
    "website": "WEBSITE",
    "offline": "OFFLINE_STORE",
    "product": "PRODUCT_MASTER",
}

DATABASE_COUNT_TABLES = (
    "raw.shopee_orders",
    "raw.tokopedia_transactions",
    "raw.website_transactions",
    "raw.offline_store_sales",
    "raw.product_master",
    "raw.promo_master",
    "raw.return_events",
    "staging.stg_sales",
    "staging.stg_returns",
    "warehouse.fact_sales",
    "warehouse.fact_returns",
    "warehouse.dim_product",
    "warehouse.dim_promotion",
)


def database_table_counts(connection) -> dict[str, int]:
    """Hitung baris tersimpan per tabel utama setelah semua load pada run selesai."""
    return {
        table: int(connection.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar_one())
        for table in DATABASE_COUNT_TABLES
    }


def _count(report, key):
    value = report.get(key)
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return None


def _source_metric(report: dict, source_name: str, key: str) -> int:
    for source in report.get("source_metrics") or []:
        if source.get("source_name") == source_name:
            try:
                return max(0, int(source.get(key) or 0))
            except (TypeError, ValueError):
                return 0
    return 0


def summarize_sources(scanned, candidates):
    counts = {source.source_name: len(source.frame) for source in candidates}
    details = []
    for source in scanned:
        total = source.source_records if source.source_records is not None else len(source.frame)
        candidate = counts[source.source_name]
        details.append(
            {
                "source_name": source.source_name,
                "source_records": total,
                "skipped_unchanged_records": total - candidate,
                "extracted_records": candidate,
            }
        )
    sales = [row for row in details if row["source_name"] != "PRODUCT_MASTER"]
    return {
        "source_records": sum(row["source_records"] for row in sales),
        "skipped_unchanged_records": sum(row["skipped_unchanged_records"] for row in sales),
        "source_metrics": details,
    }


def _quality_section(rule: object, field: object) -> str:
    rule_name = str(rule)
    field_name = str(field).lower()
    if rule_name in {"MISSING_REQUIRED", "MISSING_OPTIONAL"}:
        return "missing_value"
    if rule_name in {"DUPLICATE_BUSINESS_KEY", "CONFLICTING_DUPLICATE"}:
        return "duplicate_business_key"
    if rule_name == "INVALID_DATE":
        return "invalid_date"
    if rule_name == "INVALID_STATUS":
        return "invalid_status"
    if rule_name == "UNMAPPED_PRODUCT":
        return "unmapped_product"
    if field_name in {"qty", "quantity", "units"}:
        return "invalid_quantity"
    if field_name in {"price", "unit_price", "item_price", "total_amount", "discount_amount"}:
        return "invalid_price"
    if rule_name in {"INVALID_NUMBER", "INVALID_INTEGER", "INVALID_MONEY_PRECISION_OR_RANGE"}:
        return "type_cast_failure"
    return "type_cast_failure"


def _empty_quality_sections() -> dict:
    return {key: {"total": 0, "by_field": {}} for key, _ in QUALITY_SECTIONS}


def _summarize_quality_issues(issues) -> dict:
    sections = _empty_quality_sections()
    if issues.empty:
        return sections
    for issue in issues.to_dict("records"):
        key = _quality_section(issue.get("rule"), issue.get("field"))
        field = str(issue.get("field") or "tidak diketahui")
        sections[key]["total"] += 1
        sections[key]["by_field"][field] = sections[key]["by_field"].get(field, 0) + 1
    return sections


def quality_result_counts(result, selected_row_numbers=None) -> dict:
    """Hitung hasil quality untuk seluruh sumber atau baris kandidat pada run ini."""
    if selected_row_numbers is None:
        return result.summary

    selected = set(selected_row_numbers)

    def selected_rows(frame):
        if "source_row_number" not in frame:
            return frame.iloc[0:0]
        return frame[frame["source_row_number"].isin(selected)]

    clean = selected_rows(result.clean)
    rejected = selected_rows(result.rejected)
    duplicates = selected_rows(result.duplicates)
    return {
        "source": result.summary["source"],
        "extracted_records": len(selected),
        "valid_records": len(clean),
        "duplicate_records": len(duplicates),
        "invalid_records": len(rejected),
        "warning_count": int(
            result.issues[
                result.issues["source_row_number"].isin(selected) & (result.issues["severity"] == "WARNING")
            ].shape[0]
        )
        if "source_row_number" in result.issues and "severity" in result.issues
        else 0,
    }


def quality_staging_summary(
    results,
    *,
    passed_to_staging: int,
    written_to_staging: int,
    selected_row_numbers: dict | None = None,
) -> dict:
    sections = _empty_quality_sections()
    by_source = []
    totals = {
        "checked_records": 0,
        "valid_records": 0,
        "rejected_records": 0,
        "duplicate_records": 0,
        "warning_count": 0,
    }
    for source, result in results.items():
        source_rows = (selected_row_numbers or {}).get(source)
        summary = quality_result_counts(result, source_rows)
        issues = result.issues
        if source_rows is not None and "source_row_number" in issues:
            issues = issues[issues["source_row_number"].isin(set(source_rows))]
        source_sections = _summarize_quality_issues(issues)
        by_source.append(
            {
                "source_name": RESULT_SOURCE_NAMES[source],
                "processed": int(summary.get("extracted_records", 0)),
                "valid": int(summary.get("valid_records", 0)),
                "rejected": int(summary.get("invalid_records", 0)),
                "duplicate": int(summary.get("duplicate_records", 0)),
                "issues": source_sections,
            }
        )
        if source != "product":
            totals["checked_records"] += int(summary.get("extracted_records", 0))
            totals["valid_records"] += int(summary.get("valid_records", 0))
            totals["rejected_records"] += int(summary.get("invalid_records", 0))
            totals["duplicate_records"] += int(summary.get("duplicate_records", 0))
            totals["warning_count"] += int(summary.get("warning_count", 0))
            for key, _ in QUALITY_SECTIONS:
                sections[key]["total"] += source_sections[key]["total"]
                for field, count in source_sections[key]["by_field"].items():
                    sections[key]["by_field"][field] = sections[key]["by_field"].get(field, 0) + count
    return {
        "checked": True,
        **totals,
        **sections,
        "by_source": by_source,
        "passed_to_staging": max(0, int(passed_to_staging)),
        "written_to_staging": max(0, int(written_to_staging)),
    }


def auxiliary_source_summary(
    promo_sources, promo_deltas, promo_metrics, return_source, return_delta, *, return_result=None, promotions_written=0
):
    """Metrik sumber tambahan; hitungan promo mencakup scan penuh, return memakai delta."""
    changed = {source.source_name for source in promo_deltas}
    deltas = {source.source_name: source for source in promo_deltas}
    result = []
    for source in promo_sources:
        metrics = promo_metrics[source.source_name]
        source_changed = source.source_name in changed
        delta_count = len(deltas[source.source_name].frame) if source_changed else 0
        result.append(
            {
                "source_name": source.source_name,
                "source_records": source.source_records if source.source_records is not None else len(source.frame),
                "validation_scope": "full_scan",
                "catalog_checked": metrics.get("catalog_checked", len(source.frame)),
                "catalog_validated": metrics.get("catalog_validated", metrics["valid"]),
                "catalog_duplicates": metrics.get("duplicates", 0),
                "processed": delta_count,
                "file_changed": source_changed,
                "raw_inserted": delta_count,
                "validated": metrics["valid"] if source_changed else 0,
                "duplicates": metrics["duplicates"] if source_changed else 0,
                "rejected": 0,
                "promo_codes_checked": metrics.get("promo_codes_checked", 0),
                "promo_codes_matched": metrics.get("promo_codes_matched", 0),
                "warehouse_written": promotions_written if source.source_name == "PROMO_MASTER" else None,
            }
        )
    returns = return_result or {
        "staged": 0,
        "loaded": 0,
        "rejected": 0,
        "valid": 0,
        "duplicates": 0,
        "rejection_reasons": {},
    }
    total = return_source.source_records if return_source.source_records is not None else len(return_source.frame)
    result.append(
        {
            "source_name": "RETURN_EVENTS",
            "source_records": total,
            "validation_scope": "delta",
            "processed": len(return_delta.frame),
            "unchanged": max(0, total - len(return_delta.frame)),
            "raw_inserted": len(return_delta.frame),
            "validated": returns.get("valid"),
            "duplicates": returns.get("duplicates"),
            "rejected": returns["rejected"],
            "staging_written": returns.get("staged", 0),
            "rejection_reasons": returns.get("rejection_reasons", {}),
            "warehouse_written": returns["loaded"],
        }
    )
    return result


def run_report_summary(
    report: dict,
    *,
    raw_inserted_records: int = 0,
    raw_transaction_total: int | None = None,
    raw_product_master_total: int | None = None,
    raw_inserted_product_master_records: int = 0,
    quality_staging: dict | None = None,
    eligible_facts: int = 0,
    inserted_facts: int = 0,
    facts_written: int = 0,
    source_reconciliation: list[dict] | None = None,
) -> dict:
    written = max(0, int(facts_written))
    inserted = max(0, int(inserted_facts))
    return {
        "raw": {
            "source_total": _count(report, "source_records") or 0,
            "new_or_changed": _count(report, "extracted_records") or 0,
            "inserted_to_raw": max(0, int(raw_inserted_records)),
            "total_transactions_in_raw": None if raw_transaction_total is None else max(0, int(raw_transaction_total)),
            "product_master": {
                "source_total": _source_metric(report, "PRODUCT_MASTER", "source_records"),
                "new_or_changed": _source_metric(report, "PRODUCT_MASTER", "extracted_records"),
                "inserted_to_raw": max(0, int(raw_inserted_product_master_records)),
                "total_in_raw": (None if raw_product_master_total is None else max(0, int(raw_product_master_total))),
            },
        },
        "quality_staging": quality_staging,
        "warehouse": {
            "eligible_facts": max(0, int(eligible_facts)),
            "inserted_facts": inserted,
            "updated_facts": max(0, written - inserted),
            "facts_written": written,
        },
        "reconciliation": {
            "sources_checked": sum(item.get("status") == "SUCCESS" for item in source_reconciliation or []),
            "sources_skipped": sum(item.get("status") == "SKIPPED" for item in source_reconciliation or []),
            "deactivated_records": sum(int(item.get("deactivated_records", 0)) for item in source_reconciliation or []),
        },
    }


def outcome_message(report):
    if report.get("status") == "FAILED":
        return "Pipeline gagal. Lihat alasan kegagalan; data belum tentu sudah divalidasi."
    extracted_records = _count(report, "extracted_records")
    if extracted_records is None:
        return "Run lama: jumlah data yang diproses belum direkam."
    source_metrics = report.get("source_metrics") or []
    product_master_records = _source_metric(report, "PRODUCT_MASTER", "extracted_records")
    summary = report.get("report_summary") or {}
    auxiliary = {item.get("source_name"): item for item in (summary.get("auxiliary_sources") or [])}
    promo_records = int((auxiliary.get("PROMO_MASTER") or {}).get("processed", 0) or 0)
    return_records = int((auxiliary.get("RETURN_EVENTS") or {}).get("processed", 0) or 0)
    all_source_records = extracted_records + product_master_records + promo_records + return_records
    if all_source_records == 0:
        reconciliation = report.get("source_reconciliation") or []
        deactivated = sum(int(item.get("deactivated_records", 0)) for item in reconciliation)
        if deactivated:
            return (
                "Pipeline tidak menerima transaksi baru; rekonsiliasi menonaktifkan "
                f"{deactivated} baris yang hilang dari snapshot lengkap."
            )
        return "Pipeline selesai tanpa data baru atau perubahan untuk diproses."
    if source_metrics or auxiliary:
        total_records = all_source_records
        return_fact_count = (summary.get("return_warehouse") or {}).get(
            "facts_written", (auxiliary.get("RETURN_EVENTS") or {}).get("warehouse_written", 0)
        ) or 0
        dimensions = summary.get("dimensions") or {}
        return (
            f"Pipeline berhasil memproses {total_records} baris dari seluruh sumber, "
            f"{extracted_records} transaksi kanal, {product_master_records} Master Produk, "
            f"{promo_records} Master Promo, dan {return_records} Return. "
            f"Dimensi Produk diperbarui {dimensions.get('products_processed', 0)}; "
            f"Dimensi Promo diperbarui {dimensions.get('promotions_processed', 0)}. "
            f"Sebanyak {report.get('loaded_records', 0)} fact sales dan "
            f"{return_fact_count} fact return dimuat ke warehouse."
        )
    if report.get("loaded_records", 0):
        return (
            f"Pipeline berhasil memproses {extracted_records} transaksi penjualan."
            f" Sebanyak {report['loaded_records']} fact ditulis ke warehouse."
        )
    return (
        f"Pipeline memproses {extracted_records} transaksi penjualan, tetapi tidak ada fact yang ditulis ke warehouse."
    )
