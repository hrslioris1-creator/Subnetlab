"""Single-user loopback server. The CLI and UI share the same planner."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import unicodedata
import subprocess
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent
app = FastAPI(title="SubnetLab", version="2.0.0")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.middleware("http")
async def local_writes(request: Request, call_next):
    if request.method not in {"GET", "HEAD"}:
        origin = request.headers.get("origin")
        if origin and origin != str(request.base_url).rstrip("/"):
            return JSONResponse({"detail": "Origin rejected"}, status_code=403)
    return await call_next(request)


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


class Group(Model):
    name: str = Field(min_length=1, max_length=40)
    count: int = Field(ge=1, le=4294967293)
    vlan: int | None = Field(default=None, ge=1, le=4094)


class Plan(Model):
    cidr: str = Field(max_length=60)
    requests: list[Group] = Field(min_length=1, max_length=64)
    reserved: list[str] = Field(default_factory=list, max_length=32)
    strategy: Literal["best", "first"] = "best"
    growth: int = Field(default=0, ge=0, le=500)


class Scenario(Model):
    name: str = Field(min_length=1, max_length=48)
    input: Plan


def connect():
    db = sqlite3.connect(os.getenv("SUBNET_DB", "subnetlab.sqlite3"))
    db.execute("""CREATE TABLE IF NOT EXISTS scenarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, payload TEXT NOT NULL)""")
    return db


@app.get("/", response_class=HTMLResponse)
def dashboard():
    html = (ROOT / "SubnetLab.html").read_text(encoding="utf8")
    return html.replace('<html lang="el">', '<html lang="el" data-storage="sqlite">', 1)


@app.post("/api/plan")
def calculate(data: Plan):
    try:
        job = subprocess.run(["node", str(ROOT / "cli.js")],
                             input=data.model_dump_json(exclude_none=True),
                             encoding="utf8", capture_output=True, timeout=5)
    except subprocess.TimeoutExpired:
        raise HTTPException(504, "Planner timeout")
    if job.returncode:
        raise HTTPException(422, job.stderr.strip())
    return json.loads(job.stdout)


@app.post("/api/scenarios", status_code=201)
def save(item: Scenario):
    result = calculate(item.input)
    payload = item.input.model_dump()
    ids = {s["name"]: s["vlan"] for s in result["subnets"]}
    for group in payload["requests"]:
        group["vlan"] = ids[unicodedata.normalize("NFC", group["name"])]
    with closing(connect()) as db, db:
        cursor = db.execute("INSERT INTO scenarios(name,payload) VALUES (?,?)",
                            (item.name, json.dumps(payload)))
        return {"id": cursor.lastrowid, "name": item.name, "input": payload}


@app.get("/api/scenarios")
def scenarios():
    with closing(connect()) as db:
        return [dict(id=i, name=n, input=json.loads(p)) for i, n, p in
                db.execute("SELECT id,name,payload FROM scenarios ORDER BY id DESC")]


@app.delete("/api/scenarios/{key}")
def remove(key: int):
    with closing(connect()) as db, db:
        if not 0 < key < 2**63 or not db.execute(
                "DELETE FROM scenarios WHERE id=?", (key,)).rowcount:
            raise HTTPException(404, "Unknown scenario")
    return {"deleted": key}
