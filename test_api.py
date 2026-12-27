import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from api import app


class ApiTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        env = patch.dict(os.environ, SUBNET_DB=str(Path(temp.name)/"test.sqlite3"))
        env.start()
        self.addCleanup(env.stop)
        self.client = TestClient(app, base_url="http://localhost")
        self.addCleanup(self.client.close)
        self.data = json.loads(Path("example.json").read_text(encoding="utf8"))

    def test_dashboard_and_plan(self):
        self.assertIn('data-storage="sqlite"', self.client.get("/").text)
        self.assertEqual(self.client.post("/api/plan", json=self.data).json(),
                         json.loads(Path("expected.json").read_text(encoding="utf8")))

    def test_roundtrip(self):
        path = "/api/scenarios"
        item = {"name": "Α' σενάριο", "input": self.data}
        response = self.client.post(path, json=item)
        self.assertEqual(response.status_code, 201)
        with TestClient(app, base_url="http://localhost") as second:
            self.assertEqual(second.get(path).json(), [response.json()])
        url = path + "/" + str(response.json()["id"])
        self.assertEqual(self.client.delete(url).status_code, 200)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.assertEqual(self.client.get(path).json(), [])

    def test_reject(self):
        self.data["reserved"] = ["192.168.10.0/25"]*2
        path = "/api/scenarios"
        item = {"name": "invalid", "input": self.data}
        self.assertEqual(self.client.post(path, json=item).status_code, 422)
        self.assertEqual(self.client.post(path, json=item,
                         headers={"origin": "https://example.org"}).status_code, 403)
        self.assertEqual(self.client.get(path).json(), [])
