"""Connect Token da Pluggy: exige login, não vaza segredos e usa o formato certo. Pluggy simulada, sem rede."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

TEMP = tempfile.TemporaryDirectory()
os.environ["DATABASE_FILE"] = str(Path(TEMP.name) / "pluggy.db")
os.environ["JWT_SECRET"] = "test-only-pluggy-secret-1234567890"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import get_current_user
from app.database import init_db
from app.routers import auth_routes, pluggy_routes

app = FastAPI()
app.include_router(auth_routes.router)
app.include_router(pluggy_routes.router, dependencies=[__import__("fastapi").Depends(get_current_user)])
app.include_router(pluggy_routes.webhook_router)
init_db()
client = TestClient(app)
SECRET = "segredo-de-teste-nao-real"


def fake_pluggy(calls, fail=False):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.url.path, request.headers.get("x-api-key"), request.read().decode()))
        if fail:
            return httpx.Response(500, json={"message": f"erro com {SECRET}"})
        if request.url.path == "/auth":
            return httpx.Response(200, json={"apiKey": "api-key-temporaria"})
        return httpx.Response(200, json={"accessToken": "connect-token-temporario"})
    return handler


class PluggyTests(unittest.TestCase):
    def setUp(self):
        r = client.post("/auth/register", json={"name": "Teste", "email": f"{self._testMethodName}@example.test", "password": "Test-only-123"})
        self.assertEqual(r.status_code, 201, r.text)
        self.headers = {"Authorization": "Bearer " + r.json()["access_token"]}
        env = patch.dict(os.environ, {"PLUGGY_CLIENT_ID": "id-teste", "PLUGGY_CLIENT_SECRET": SECRET})
        env.start()
        self.addCleanup(env.stop)

    def mock_http(self, calls, fail=False):
        real = httpx.Client
        patcher = patch.object(
            pluggy_routes.httpx, "Client",
            lambda **kw: real(transport=httpx.MockTransport(fake_pluggy(calls, fail)), **kw),
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_requires_login(self):
        self.assertEqual(client.post("/pluggy/connect-token").status_code, 401)

    def test_not_configured(self):
        with patch.dict(os.environ, {"PLUGGY_CLIENT_SECRET": ""}):
            r = client.post("/pluggy/connect-token", headers=self.headers)
        self.assertEqual(r.status_code, 503)

    def test_issues_token_with_client_user_id_inside_options(self):
        calls = []
        self.mock_http(calls)
        r = client.post("/pluggy/connect-token", headers=self.headers)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json(), {"access_token": "connect-token-temporario"})
        self.assertEqual([c[0] for c in calls], ["/auth", "/connect_token"])
        self.assertEqual(calls[1][1], "api-key-temporaria")
        self.assertIn('"options"', calls[1][2])
        self.assertIn('"clientUserId"', calls[1][2])
        self.assertNotIn("itemId", calls[1][2])

    def test_update_mode_sends_item_id(self):
        calls = []
        self.mock_http(calls)
        r = client.post("/pluggy/connect-token", json={"item_id": "item-123"}, headers=self.headers)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn('"itemId":"item-123"', calls[1][2].replace(" ", ""))

    def test_pluggy_failure_does_not_leak(self):
        self.mock_http([], fail=True)
        r = client.post("/pluggy/connect-token", headers=self.headers)
        self.assertEqual(r.status_code, 502)
        self.assertNotIn(SECRET, r.text)

    def test_webhook_secret_in_url(self):
        body = {"event": "item/updated", "itemId": "abc"}
        with patch.dict(os.environ, {"PLUGGY_WEBHOOK_SECRET": "segredo-webhook-teste"}):
            ok = client.post("/pluggy/webhook/segredo-webhook-teste", json=body)
            wrong = client.post("/pluggy/webhook/outro", json=body)
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(wrong.status_code, 404)

    def test_webhook_not_configured_rejects(self):
        with patch.dict(os.environ, {"PLUGGY_WEBHOOK_SECRET": ""}):
            r = client.post("/pluggy/webhook/qualquer", json={})
        self.assertEqual(r.status_code, 503)


if __name__ == "__main__":
    unittest.main()
