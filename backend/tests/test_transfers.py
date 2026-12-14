"""Transferências entre contas: saldos, resumo, validações. Banco temporário, sem dados reais."""
import os
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

TEMP = tempfile.TemporaryDirectory()
os.environ["DATABASE_FILE"] = str(Path(TEMP.name) / "transfers.db")
os.environ["JWT_SECRET"] = "test-only-transfers-secret-1234567890"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.database import init_db
from app.routers import auth_routes, finance_routes, planning_routes, profile_routes, transfers_routes

app = FastAPI()
for router in (auth_routes.router, finance_routes.router, profile_routes.router, planning_routes.router, transfers_routes.router):
    app.include_router(router)
init_db()
client = TestClient(app)
TODAY = date(2030, 1, 1)


class TransferTests(unittest.TestCase):
    def setUp(self):
        clock = patch("app.routers.finance_routes.finance_today", return_value=TODAY)
        clock.start()
        self.addCleanup(clock.stop)
        self.headers = []
        for suffix in ("a", "b"):
            r = client.post("/auth/register", json={"name": "Teste", "email": f"{self._testMethodName}{suffix}@example.test", "password": "Test-only-123"})
            self.assertEqual(r.status_code, 201, r.text)
            self.headers.append({"Authorization": "Bearer " + r.json()["access_token"]})
        self.a, self.b = self.headers
        categories = client.get("/finance/categories", headers=self.a).json()
        self.expense = next(c["id"] for c in categories if c["type"] == "expense")
        self.main = client.get("/finance/accounts", headers=self.a).json()[0]
        self.nubank = client.post("/finance/accounts", json={"name": "Nubank", "opening_balance": 1000}, headers=self.a).json()

    def transfer(self, amount=300, source=None, target=None, headers=None, **extra):
        body = {"from_account_id": source or self.nubank["id"], "to_account_id": target or self.main["id"], "amount": amount, **extra}
        return client.post("/finance/transfers", json=body, headers=headers or self.a)

    def balances(self, headers=None):
        accounts = client.get("/finance/accounts", headers=headers or self.a, params={"include_archived": True}).json()
        return {a["name"]: a["balance"] for a in accounts}

    def summary(self, **params):
        r = client.get("/finance/summary", headers=self.a, params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_a_transfer_moves_money_between_accounts_and_keeps_the_total(self):
        before = self.summary()
        created = self.transfer(300, description="  Pix   para a conta ")
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["description"], "Pix para a conta")
        self.assertEqual(created.json()["status"], "settled")
        self.assertEqual(self.balances(), {"Conta principal": 300, "Nubank": 700})
        after = self.summary()
        self.assertEqual(after["balance"], before["balance"], "o saldo geral não muda")
        self.assertEqual((after["income"], after["expense"]), (before["income"], before["expense"]), "transferência não é receita nem despesa")
        self.assertEqual(self.summary(account_id=self.nubank["id"])["balance"], 700)
        self.assertEqual(self.summary(account_id=self.main["id"])["balance"], 300)

    def test_transfers_do_not_show_up_as_transactions_or_planning_totals(self):
        overview_before = client.get("/finance/planning/overview", headers=self.a, params={"today": "2030-01-01"}).json()["balance"]
        self.transfer(250)
        self.assertEqual(client.get("/finance/transactions", headers=self.a).json()["total"], 0)
        self.assertEqual(client.get("/finance/planning/overview", headers=self.a, params={"today": "2030-01-01"}).json()["balance"], overview_before)

    def test_future_transfers_are_pending_and_do_not_move_balances_until_settled(self):
        created = self.transfer(100, date="2030-02-01")
        self.assertEqual(created.json()["status"], "pending")
        self.assertEqual(self.balances(), {"Conta principal": 0, "Nubank": 1000})
        done = client.put(f"/finance/transfers/{created.json()['id']}", json={"status": "settled"}, headers=self.a)
        self.assertEqual(done.status_code, 200, done.text)
        self.assertEqual(self.balances(), {"Conta principal": 100, "Nubank": 900})
        back = client.put(f"/finance/transfers/{created.json()['id']}", json={"status": "pending"}, headers=self.a)
        self.assertIsNone(back.json()["settled_at"])
        self.assertEqual(self.balances(), {"Conta principal": 0, "Nubank": 1000})

    def test_validation(self):
        self.assertEqual(self.transfer(source=self.main["id"], target=self.main["id"]).status_code, 400)
        self.assertEqual(self.transfer(0).status_code, 422)
        self.assertEqual(self.transfer(-5).status_code, 422)
        self.assertEqual(self.transfer(source=999999).status_code, 404)
        other = client.get("/finance/accounts", headers=self.b).json()[0]
        self.assertEqual(self.transfer(target=other["id"]).status_code, 404, "não transfere para a conta de outra pessoa")
        self.assertEqual(self.transfer(headers=self.b).status_code, 404, "nem usa as contas de outra pessoa")
        client.put(f"/finance/accounts/{self.nubank['id']}", json={"archived": True}, headers=self.a)
        self.assertEqual(self.transfer().status_code, 400, "conta arquivada não recebe transferência")
        self.assertEqual(self.balances(), {"Conta principal": 0, "Nubank": 1000})

    def test_update_delete_and_privacy(self):
        created = self.transfer(300).json()
        tid = created["id"]
        edited = client.put(f"/finance/transfers/{tid}", json={"amount": 120.5, "description": "ajuste"}, headers=self.a)
        self.assertEqual(edited.status_code, 200, edited.text)
        self.assertEqual(self.balances(), {"Conta principal": 120.5, "Nubank": 879.5})
        swapped = client.put(f"/finance/transfers/{tid}", json={"from_account_id": self.main["id"], "to_account_id": self.nubank["id"]}, headers=self.a)
        self.assertEqual(swapped.status_code, 200, swapped.text)
        self.assertEqual(self.balances(), {"Conta principal": -120.5, "Nubank": 1120.5})
        self.assertEqual(client.put(f"/finance/transfers/{tid}", json={"to_account_id": self.main["id"]}, headers=self.a).status_code, 400)
        self.assertEqual(client.put(f"/finance/transfers/{tid}", json={"amount": 5}, headers=self.b).status_code, 404)
        self.assertEqual(client.delete(f"/finance/transfers/{tid}", headers=self.b).status_code, 404)
        self.assertEqual(client.delete(f"/finance/transfers/{tid}", headers=self.a).status_code, 204)
        self.assertEqual(self.balances(), {"Conta principal": 0, "Nubank": 1000})
        self.assertEqual(client.get("/finance/transfers", headers=self.a).json(), [])

    def test_listing_filters_by_account_and_period(self):
        third = client.post("/finance/accounts", json={"name": "Carteira", "kind": "wallet"}, headers=self.a).json()
        self.transfer(10, date="2029-12-10")
        self.transfer(20, source=self.main["id"], target=third["id"], date="2029-12-20")
        everything = client.get("/finance/transfers", headers=self.a).json()
        self.assertEqual([t["amount"] for t in everything], [20, 10], "da mais recente para a mais antiga")
        self.assertEqual(len(client.get("/finance/transfers", headers=self.a, params={"account_id": third["id"]}).json()), 1)
        self.assertEqual(len(client.get("/finance/transfers", headers=self.a, params={"account_id": self.main["id"]}).json()), 2)
        self.assertEqual(len(client.get("/finance/transfers", headers=self.a, params={"from": "2029-12-15"}).json()), 1)
        self.assertEqual(client.get("/finance/transfers", headers=self.b).json(), [])

    def test_accounts_with_transfers_cannot_be_deleted(self):
        self.transfer(50)
        refused = client.delete(f"/finance/accounts/{self.nubank['id']}", headers=self.a)
        self.assertEqual(refused.status_code, 409, refused.text)


if __name__ == "__main__":
    unittest.main()
