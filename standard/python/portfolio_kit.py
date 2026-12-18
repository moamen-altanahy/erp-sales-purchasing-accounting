"""Reusable pieces of the production standard for Flask apps.

Copy this file next to the app and call the initialisers from the app factory:

    from portfolio_kit import init_observability, init_rate_limit, health_blueprint, status_blueprint, errors_blueprint
    app = Flask(__name__)
    init_observability(app)                 # request id, security headers, JSON access log
    init_rate_limit(app)                    # RATE_LIMIT / RATE_WINDOW seconds from the environment
    app.register_blueprint(health_blueprint(db_check=check_db))
    app.register_blueprint(status_blueprint("status.json"))
    app.register_blueprint(errors_blueprint("error_events.jsonl"))

Every number shown by /status comes from status.json, which status_report.py writes from the real
test, coverage and load output. Nothing here invents a number.
"""

from __future__ import annotations

import json
import os
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path

from flask import Blueprint, Flask, jsonify, request


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def log(level: str, msg: str, **fields) -> None:
    """One JSON object per line on stdout, so any collector can parse it."""
    line = json.dumps({"ts": _now(), "level": level, "msg": msg, **fields}, ensure_ascii=False)
    print(line, flush=True)


def init_observability(app: Flask) -> None:
    """Request id, security headers, response time and one access-log line per request."""

    @app.before_request
    def _start():
        incoming = request.headers.get("X-Request-ID", "")
        request.request_id = incoming[:128] if incoming else str(uuid.uuid4())
        request.started_at = time.perf_counter()

    @app.after_request
    def _finish(response):
        started = getattr(request, "started_at", None)
        if started is not None:
            response.headers["X-Response-Time-ms"] = f"{(time.perf_counter() - started) * 1000:.1f}"
        response.headers["X-Request-ID"] = getattr(request, "request_id", "")
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        if os.environ.get("FLASK_ENV") == "production":
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        ms = (time.perf_counter() - started) * 1000 if started is not None else 0
        log(
            "info",
            "request",
            requestId=getattr(request, "request_id", ""),
            method=request.method,
            path=request.full_path.rstrip("?"),
            status=response.status_code,
            ms=round(ms, 1),
        )
        return response


def init_rate_limit(app: Flask) -> None:
    """Fixed-window limit per client address. Raise RATE_LIMIT in CI so the suite is not throttled."""
    limit = int(os.environ.get("RATE_LIMIT", "120"))
    window = int(os.environ.get("RATE_WINDOW_SECONDS", "60"))
    hits: dict[str, deque] = defaultdict(deque)

    @app.before_request
    def _limit():
        if request.path in ("/health", "/status"):
            return None
        client = request.headers.get("X-Forwarded-For", request.remote_addr or "unknown").split(",")[0].strip()
        now = time.time()
        bucket = hits[client]
        while bucket and now - bucket[0] > window:
            bucket.popleft()
        if len(bucket) >= limit:
            log("warn", "rate_limited", client=client, path=request.path)
            response = jsonify({"success": False, "message": "too many requests", "retryAfter": window})
            response.status_code = 429
            response.headers["Retry-After"] = str(window)
            return response
        bucket.append(now)
        return None


def health_blueprint(db_check=None, cache_check=None) -> Blueprint:
    """Liveness and readiness: 200 when every dependency answers, 503 when one does not."""
    bp = Blueprint("health", __name__)
    started = time.time()

    @bp.get("/health")
    def health():
        checks = {}
        for name, fn in (("db", db_check), ("cache", cache_check)):
            if fn is None:
                continue
            t = time.perf_counter()
            try:
                fn()
                checks[name] = {"ok": True, "ms": round((time.perf_counter() - t) * 1000, 1)}
            except Exception as exc:  # noqa: BLE001 - the point is to report any failure
                checks[name] = {"ok": False, "error": str(exc)[:200], "ms": round((time.perf_counter() - t) * 1000, 1)}
        ok = all(c["ok"] for c in checks.values())
        body = {
            "status": "ok" if ok else "degraded",
            "version": os.environ.get("APP_VERSION", "1.1.0"),
            "commit": os.environ.get("GIT_COMMIT", "dev"),
            "uptimeSeconds": round(time.time() - started),
            "checks": checks,
        }
        return jsonify(body), (200 if ok else 503)

    return bp


def status_blueprint(status_file: str = "status.json") -> Blueprint:
    """Serves the CI numbers next to a live measurement, which is what the status page renders."""
    bp = Blueprint("status", __name__)

    @bp.get("/status")
    def status():
        path = Path(status_file)
        ci = json.loads(path.read_text()) if path.exists() else {"generated": False}
        return jsonify({"ci": ci, "live": {"checkedAt": _now(), "uptimeSeconds": round(time.time())}})

    return bp


def errors_blueprint(log_file: str = "error_events.jsonl") -> Blueprint:
    """Browser errors land in one JSONL file: real error tracking with no outside account."""
    bp = Blueprint("errors", __name__)

    @bp.post("/api/errors")
    def report():
        body = request.get_json(silent=True) or {}
        message = str(body.get("message", ""))[:4000]
        if not message:
            return jsonify({"stored": False}), 400
        row = {
            "ts": _now(),
            "message": message,
            "stack": str(body.get("stack", ""))[:4000],
            "url": str(body.get("url", ""))[:500],
            "userAgent": request.headers.get("User-Agent", "")[:500],
            "requestId": getattr(request, "request_id", ""),
        }
        with open(log_file, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
        log("warn", "client_error", message=message, url=row["url"])
        return jsonify({"stored": True})

    @bp.get("/api/errors/summary")
    def summary():
        path = Path(log_file)
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []
        return jsonify({"count": len(rows), "recent": rows[-5:]})

    return bp
