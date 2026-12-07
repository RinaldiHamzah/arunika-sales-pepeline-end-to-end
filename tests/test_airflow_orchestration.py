"""Pengujian terfokus untuk perilaku notifikasi Airflow saat audit ETL tidak tersedia"""

from types import SimpleNamespace

import pytest

pytest.importorskip("airflow.providers.standard.operators.python", exc_type=ImportError)

from airflow import orchestration


class _AuditResult:
    def mappings(self):
        return self

    def one_or_none(self):
        return None


class _Connection:
    def execute(self, *_args, **_kwargs):
        return _AuditResult()

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


class _Engine:
    def connect(self):
        return _Connection()


def test_missing_audit_sends_explicit_failed_report(monkeypatch):
    captured = []
    monkeypatch.setattr(orchestration, "get_engine", lambda: _Engine())
    monkeypatch.setattr(orchestration, "send_pipeline_report", lambda report: captured.append(report) or True)
    started = orchestration.pendulum.datetime(2026, 11, 29, 9, 0, tz="UTC")
    context = {
        "run_id": "scheduled__2026-11-29T06:00:00+00:00",
        "dag_run": SimpleNamespace(start_date=started),
        "ti": SimpleNamespace(run_id="scheduled__2026-11-29T06:00:00+00:00"),
    }

    assert orchestration.email_pipeline_report_task(**context) is True
    assert len(captured) == 1
    assert captured[0]["status"] == "FAILED"
    assert captured[0]["run_id"] == context["run_id"]
    assert "audit" in captured[0]["error_message"].lower()
    assert captured[0]["extracted_records"] == 0


def test_missing_audit_and_failed_email_raises_for_airflow_retry(monkeypatch):
    monkeypatch.setattr(orchestration, "get_engine", lambda: _Engine())
    monkeypatch.setattr(orchestration, "send_pipeline_report", lambda _report: False)
    context = {
        "run_id": "manual__missing_audit",
        "dag_run": SimpleNamespace(start_date=None),
        "ti": SimpleNamespace(run_id="manual__missing_audit"),
    }

    with pytest.raises(RuntimeError, match="tanpa audit tidak terkirim"):
        orchestration.email_pipeline_report_task(**context)
