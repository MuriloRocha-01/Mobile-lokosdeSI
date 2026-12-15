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
from sqlalchemy import select

from app.database import SessionLocal, init_db
from app.models import BankConnection, User
from app.routers import auth_routes, pluggy_routes

app = FastAPI()
app.include_router(auth_routes.router)
app.include_router(pluggy_routes.router, dependencies=[__import__("fastapi").Depends(get_current_user)])
app.include_router(pluggy_routes.webhook_router)
init_db()
client = TestClient(app)
SECRET = "segredo-de-teste-nao-real"


def fake_pluggy(calls, fail=False, item_owner="1"):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.url.path, request.headers.get("x-api-key"), request.read().decode()))
        if fail:
            return httpx.Response(500, json={"message": f"erro com {SECRET}"})
        path = request.url.path
        if path == "/auth":
            return httpx.Response(200, json={"apiKey": "api-key-temporaria"})
        if path == "/connect_token":
            return httpx.Response(200, json={"accessToken": "connect-token-temporario"})
        if path.startswith("/items/"):
            if request.method == "DELETE":
                return httpx.Response(200, json={})
            return httpx.Response(200, json={
                "id": path.rsplit("/", 1)[1], "status": "UPDATED", "clientUserId": item_owner,
                "lastUpdatedAt": "2030-01-01T10:00:00.000Z",
                "connector": {"name": "Banco Teste", "imageUrl": "https://example.test/logo.png"},
            })
        if path == "/accounts":
            return httpx.Response(200, json={"results": [
                {"id": "acc-1", "type": "BANK", "subtype": "CHECKING_ACCOUNT", "name": "Conta", "balance": 150.5, "currencyCode": "BRL"},
                {"id": "acc-2", "type": "CREDIT", "subtype": "CREDIT_CARD", "name": "Cartão", "balance": 80, "currencyCode": "BRL"},
            ]})
        return httpx.Response(404, json={})
    return handler


class PluggyTests(unittest.TestCase):
    def setUp(self):
        r = client.post("/auth/register", json={"name": "Teste", "email": f"{self._testMethodName}@example.test", "password": "Test-only-123"})
        self.assertEqual(r.status_code, 201, r.text)
        self.headers = {"Authorization": "Bearer " + r.json()["access_token"]}
        with SessionLocal() as db:
            self.user_id = str(db.scalar(select(User.id).where(User.email == f"{self._testMethodName}@example.test")))
        env = patch.dict(os.environ, {"PLUGGY_CLIENT_ID": "id-teste", "PLUGGY_CLIENT_SECRET": SECRET})
        env.start()
        self.addCleanup(env.stop)

    def mock_http(self, calls, fail=False, item_owner=None):
        real = httpx.Client
        owner = item_owner if item_owner is not None else self.user_id
        patcher = patch.object(
            pluggy_routes.httpx, "Client",
            lambda **kw: real(transport=httpx.MockTransport(fake_pluggy(calls, fail, owner)), **kw),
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

    def test_connections_flow_with_several_banks(self):
        calls = []
        self.mock_http(calls)
        first = client.post("/pluggy/connections", json={"item_id": "item-aaaa-1111"}, headers=self.headers)
        second = client.post("/pluggy/connections", json={"item_id": "item-bbbb-2222"}, headers=self.headers)
        self.assertEqual((first.status_code, second.status_code), (201, 201), first.text + second.text)
        listed = client.get("/pluggy/connections", headers=self.headers).json()
        self.assertEqual([c["item_id"] for c in listed], ["item-aaaa-1111", "item-bbbb-2222"])
        self.assertEqual(listed[0]["connector_name"], "Banco Teste")
        self.assertEqual(listed[0]["status"], "UPDATED")
        self.assertEqual(len(listed[0]["accounts"]), 2)
        again = client.post("/pluggy/connections", json={"item_id": "item-aaaa-1111"}, headers=self.headers)
        self.assertEqual(again.status_code, 200)  # reconexão não duplica
        self.assertEqual(len(client.get("/pluggy/connections", headers=self.headers).json()), 2)
        gone = client.delete(f"/pluggy/connections/{listed[0]['id']}", headers=self.headers)
        self.assertEqual(gone.status_code, 204)
        self.assertEqual(len(client.get("/pluggy/connections", headers=self.headers).json()), 1)

    def test_cannot_register_someone_elses_item(self):
        self.mock_http([], item_owner="999999")
        r = client.post("/pluggy/connections", json={"item_id": "item-cccc-3333"}, headers=self.headers)
        self.assertEqual(r.status_code, 403)

    def test_connections_are_private(self):
        self.mock_http([])
        client.post("/pluggy/connections", json={"item_id": "item-dddd-4444"}, headers=self.headers)
        other = client.post("/auth/register", json={"name": "Outro", "email": "outro-pluggy@example.test", "password": "Test-only-123"})
        other_headers = {"Authorization": "Bearer " + other.json()["access_token"]}
        self.assertEqual(client.get("/pluggy/connections", headers=other_headers).json(), [])
        listed = client.get("/pluggy/connections", headers=self.headers).json()
        self.assertEqual(client.delete(f"/pluggy/connections/{listed[0]['id']}", headers=other_headers).status_code, 404)

    def test_connections_require_login(self):
        self.assertEqual(client.get("/pluggy/connections").status_code, 401)

    def test_webhook_updates_connection_status(self):
        self.mock_http([])
        client.post("/pluggy/connections", json={"item_id": "item-eeee-5555"}, headers=self.headers)
        with SessionLocal() as db:
            row = db.scalar(select(BankConnection).where(BankConnection.item_id == "item-eeee-5555"))
            row.status = "LOGIN_ERROR"
            db.commit()
        with patch.dict(os.environ, {"PLUGGY_WEBHOOK_SECRET": "segredo-webhook-teste"}):
            client.post("/pluggy/webhook/segredo-webhook-teste", json={"event": "item/updated", "itemId": "item-eeee-5555"})
        self.assertEqual(client.get("/pluggy/connections", headers=self.headers).json()[0]["status"], "UPDATED")


if __name__ == "__main__":
    unittest.main()
