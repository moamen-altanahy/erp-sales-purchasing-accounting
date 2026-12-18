"""Tests for the kit itself. Copy next to the app's tests so a lane starts from a real count.

    pip install pytest flask
    pytest -q --cov=. --cov-report=json
"""

import json

import pytest
from flask import Flask

from portfolio_kit import errors_blueprint, health_blueprint, init_observability, init_rate_limit, status_blueprint


@pytest.fixture()
def app(tmp_path, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT", "2")
    monkeypatch.setenv("RATE_WINDOW_SECONDS", "60")
    application = Flask(__name__)
    init_observability(application)
    init_rate_limit(application)
    application.register_blueprint(health_blueprint(db_check=lambda: None))
    application.register_blueprint(status_blueprint(str(tmp_path / "status.json")))
    application.register_blueprint(errors_blueprint(str(tmp_path / "errors.jsonl")))

    @application.get("/ping")
    def ping():
        return {"ok": True}

    return application


def test_health_reports_ok(app):
    response = app.test_client().get("/health")
    assert response.status_code == 200
    assert response.get_json()["status"] == "ok"
    assert response.get_json()["checks"]["db"]["ok"] is True


def test_health_reports_degraded_when_a_dependency_fails(tmp_path):
    broken = Flask(__name__)

    def boom():
        raise RuntimeError("database is down")

    broken.register_blueprint(health_blueprint(db_check=boom))
    response = broken.test_client().get("/health")
    assert response.status_code == 503
    assert response.get_json()["checks"]["db"]["ok"] is False


def test_security_headers_and_request_id(app):
    response = app.test_client().get("/health", headers={"X-Request-ID": "abc-123"})
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Request-ID"] == "abc-123"
    assert float(response.headers["X-Response-Time-ms"]) >= 0


def test_rate_limit_answers_429_after_the_limit(app):
    client = app.test_client()
    codes = [client.get("/ping").status_code for _ in range(4)]
    assert codes[:2] == [200, 200]
    assert 429 in codes[2:]


def test_status_without_a_ci_file_says_so(app):
    body = app.test_client().get("/status").get_json()
    assert body["ci"]["generated"] is False


def test_status_reads_the_ci_file(app, tmp_path):
    (tmp_path / "status.json").write_text(json.dumps({"generated": True, "tests": {"total": 34}}))
    body = app.test_client().get("/status").get_json()
    assert body["ci"]["tests"]["total"] == 34


def test_client_error_is_stored_and_counted(app, tmp_path):
    client = app.test_client()
    assert client.post("/api/errors", json={"message": "TypeError: x is undefined"}).get_json()["stored"] is True
    summary = client.get("/api/errors/summary").get_json()
    assert summary["count"] == 1
    assert summary["recent"][0]["message"].startswith("TypeError")
