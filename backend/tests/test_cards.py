"""Cartão ligado a uma conta, pagamento de fatura e patrimônio líquido. Banco temporário, sem dados reais."""
import os
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

TEMP = tempfile.TemporaryDirectory()
os.environ["DATABASE_FILE"] = str(Path(TEMP.name) / "cards.db")
os.environ["JWT_SECRET"] = "test-only-cards-secret-1234567890"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app import database
from app.database import init_db
from app.routers import auth_routes, finance_routes, planning_routes, profile_routes, transfers_routes

app = FastAPI()
for router in (auth_routes.router, finance_routes.router, profile_routes.router, planning_routes.router, transfers_routes.router):
    app.include_router(router)
init_db()
client = TestClient(app)
TODAY = date(2030, 1, 1)


class CardAccountTests(unittest.TestCase):
    def setUp(self):
        for target in ("app.routers.finance_routes.finance_today", "app.routers.planning_routes.finance_today"):
            clock = patch(target, return_value=TODAY)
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
        self.card = client.post("/finance/cards", json={"name": "Roxinho", "last_four": "1234"}, headers=self.a).json()
        client.put(f"/finance/planning/cards/{self.card['id']}", json={"closing_day": 10, "due_day": 20}, headers=self.a)

    def link(self, account_id, card_id=None, headers=None):
        return client.put(f"/finance/cards/{card_id or self.card['id']}", json={"account_id": account_id}, headers=headers or self.a)

    def buy(self, day, amount=100, **extra):
        body = {"type": "expense", "amount": amount, "category_id": self.expense, "date": day, "payment_method": "credit_card", "card_id": self.card["id"], **extra}
        r = client.post("/finance/transactions", json=body, headers=self.a)
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def pay(self, month, headers=None, **extra):
        return client.post(f"/finance/planning/cards/{self.card['id']}/pay-invoice", json={"month": month, **extra}, headers=headers or self.a)

    def balances(self):
        return {a["name"]: a["balance"] for a in client.get("/finance/accounts", headers=self.a).json()}

    def test_link_validation_and_listing(self):
        self.assertEqual(self.link(self.nubank["id"]).json()["account_id"], self.nubank["id"])
        listed = client.get("/finance/cards", headers=self.a).json()
        self.assertEqual(listed[0]["account_id"], self.nubank["id"])
        self.assertIsNone(self.link(None).json()["account_id"])  # desfaz o vínculo
        other = client.get("/finance/accounts", headers=self.b).json()[0]
        self.assertEqual(self.link(other["id"]).status_code, 404, "conta de outra pessoa")
        self.assertEqual(self.link(999999).status_code, 404)
        self.assertEqual(self.link(self.nubank["id"], headers=self.b).status_code, 404, "cartão de outra pessoa")
        client.put(f"/finance/accounts/{self.nubank['id']}", json={"archived": True}, headers=self.a)
        self.assertEqual(self.link(self.nubank["id"]).status_code, 400, "conta arquivada")

    def test_purchase_uses_the_card_account_unless_one_is_chosen(self):
        self.link(self.nubank["id"])
        self.assertEqual(self.buy("2029-12-05")["account_id"], self.nubank["id"])
        self.assertEqual(self.buy("2029-12-05", account_id=self.main["id"])["account_id"], self.main["id"], "a escolha explícita vence")
        # cartão sem conta: continua a padrão (apps antigos)
        self.link(None)
        self.assertEqual(self.buy("2029-12-05")["account_id"], self.main["id"])

    def test_archived_card_account_falls_back_to_the_default_account(self):
        self.link(self.nubank["id"])
        client.put(f"/finance/accounts/{self.nubank['id']}", json={"archived": True}, headers=self.a)
        self.assertEqual(self.buy("2029-12-05")["account_id"], self.main["id"])

    def test_installments_use_the_card_account(self):
        self.link(self.nubank["id"])
        body = {"type": "expense", "amount": 300, "category_id": self.expense, "date": "2030-02-20", "count": 3, "payment_method": "credit_card", "card_id": self.card["id"]}
        r = client.post("/finance/planning/installments", json=body, headers=self.a)
        self.assertEqual(r.status_code, 201, r.text)
        rows = client.get("/finance/transactions", params={"limit": 10}, headers=self.a).json()["items"]
        self.assertEqual({row["account_id"] for row in rows}, {self.nubank["id"]})

    def test_pay_invoice_settles_only_that_invoice_and_moves_the_money(self):
        self.link(self.nubank["id"])
        december = self.buy("2029-12-05", 100)   # fecha dia 10 → vence 20/12
        december2 = self.buy("2029-12-10", 50)   # fechamento inclusive → mesma fatura
        january = self.buy("2029-12-15", 70)     # depois do fechamento → vence 20/01
        self.assertEqual(self.balances()["Nubank"], 1000, "compra no crédito só baixa quando a fatura é paga")
        r = self.pay("2029-12")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual({k: r.json()[k] for k in ("paid", "total", "account_id", "date")}, {"paid": 2, "total": 150.0, "account_id": self.nubank["id"], "date": "2030-01-01"})
        status = {t["id"]: t for t in client.get("/finance/transactions", params={"limit": 10}, headers=self.a).json()["items"]}
        self.assertEqual([status[december["id"]]["status"], status[december2["id"]]["status"], status[january["id"]]["status"]], ["settled", "settled", "pending"])
        self.assertEqual(status[december["id"]]["settled_at"], "2030-01-01")
        self.assertEqual(self.balances(), {"Conta principal": 0, "Nubank": 850})
        self.assertEqual(self.pay("2029-12").status_code, 400, "pagar de novo não acha nada pendente")

    def test_pay_invoice_from_another_account_moves_the_purchases_to_it(self):
        self.link(self.nubank["id"])
        self.buy("2029-12-05", 100)
        client.post("/finance/transfers", json={"from_account_id": self.nubank["id"], "to_account_id": self.main["id"], "amount": 500}, headers=self.a)
        r = self.pay("2029-12", account_id=self.main["id"])
        self.assertEqual(r.json()["account_id"], self.main["id"])
        self.assertEqual(self.balances(), {"Conta principal": 400, "Nubank": 500})

    def test_pay_invoice_with_a_past_date_and_validations(self):
        self.buy("2029-12-05", 100)
        self.assertEqual(self.pay("2029-12", date="2030-01-02").status_code, 400, "data futura")
        self.assertEqual(self.pay("2029-13").status_code, 422)
        self.assertEqual(self.pay("2029-12", account_id=999999).status_code, 404)
        self.assertEqual(self.pay("2029-12", headers=self.b).status_code, 404, "cartão de outra pessoa")
        other = client.get("/finance/accounts", headers=self.b).json()[0]
        self.assertEqual(self.pay("2029-12", account_id=other["id"]).status_code, 404, "conta de outra pessoa")
        # nada disso mexeu na compra
        self.assertEqual(self.balances()["Conta principal"], 0)
        ok = self.pay("2029-12", date="2029-12-20")
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json()["date"], "2029-12-20")

    def test_pay_invoice_needs_the_card_cycle(self):
        bare = client.post("/finance/cards", json={"name": "Sem ciclo", "last_four": "9999"}, headers=self.a).json()
        r = client.post(f"/finance/planning/cards/{bare['id']}/pay-invoice", json={"month": "2029-12"}, headers=self.a)
        self.assertEqual(r.status_code, 400)
        self.assertIn("fechamento", r.json()["detail"])

    def test_pay_invoice_ignores_debit_purchases_and_income(self):
        client.post("/finance/transactions", json={"type": "expense", "amount": 40, "category_id": self.expense, "date": "2029-12-05", "payment_method": "debit_card", "card_id": self.card["id"], "status": "pending"}, headers=self.a)
        self.assertEqual(self.pay("2029-12").status_code, 400, "só crédito entra na fatura")

    def test_net_worth_is_assets_minus_card_debt_and_unchanged_by_paying_the_invoice(self):
        client.post("/finance/accounts", json={"name": "CDB", "kind": "investment", "opening_balance": 500}, headers=self.a)
        self.buy("2029-12-05", 200)
        worth = client.get("/finance/net-worth", headers=self.a).json()
        self.assertEqual((worth["accounts_total"], worth["investments_total"], worth["debts_total"], worth["net_worth"]), (1000, 500, 200, 1300))
        self.assertEqual(worth["debts"], [{"card_id": self.card["id"], "name": "Roxinho", "last_four": "1234", "total": 200.0}])
        self.assertEqual([a["name"] for a in worth["accounts"]], ["Conta principal", "Nubank", "CDB"])
        self.link(self.nubank["id"])
        self.assertEqual(self.pay("2029-12").status_code, 200)
        after = client.get("/finance/net-worth", headers=self.a).json()
        self.assertEqual((after["accounts_total"], after["debts_total"], after["net_worth"]), (800, 0, 1300), "pagar a fatura só troca dívida por saldo")
        self.assertEqual(after["debts"], [])

    def test_net_worth_is_private_and_starts_at_zero(self):
        self.buy("2029-12-05", 200)
        worth = client.get("/finance/net-worth", headers=self.b).json()
        self.assertEqual((worth["accounts_total"], worth["investments_total"], worth["debts_total"], worth["net_worth"]), (0, 0, 0, 0))
        self.assertEqual(client.get("/finance/net-worth").status_code, 401)


class CardMigrationTests(unittest.TestCase):
    def test_adds_the_column_to_a_legacy_cards_table_and_is_idempotent(self):
        engine = create_engine(f"sqlite:///{Path(TEMP.name) / 'legacy-cards.db'}")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE finance_accounts (id INTEGER PRIMARY KEY)"))
            conn.execute(text("CREATE TABLE finance_cards (id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT, last_four TEXT)"))
            conn.execute(text("INSERT INTO finance_cards (user_id, name, last_four) VALUES (1, 'Antigo', '0000')"))
        with patch.object(database, "engine", engine):
            database._migrate_card_accounts()
            database._migrate_card_accounts()
        with engine.connect() as conn:
            row = conn.execute(text("SELECT name, account_id FROM finance_cards")).one()
        self.assertEqual(tuple(row), ("Antigo", None))


if __name__ == "__main__":
    unittest.main()
