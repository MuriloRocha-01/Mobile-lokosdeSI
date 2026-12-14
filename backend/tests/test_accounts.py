"""Contas financeiras (fase 1): API, saldo inicial e migração de um banco antigo. Banco temporário, sem dados reais."""
import os
import re
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

TEMP = tempfile.TemporaryDirectory()
os.environ["DATABASE_FILE"] = str(Path(TEMP.name) / "accounts.db")
os.environ["JWT_SECRET"] = "test-only-accounts-secret-1234567890"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app import database
from app.database import Base, SessionLocal, init_db
from app.models import FinanceAccount, Transaction, User
from app.routers import auth_routes, finance_routes, planning_routes, profile_routes

app = FastAPI()
for router in (auth_routes.router, finance_routes.router, profile_routes.router, planning_routes.router):
    app.include_router(router)
init_db()
client = TestClient(app)
TODAY = date(2030, 1, 1)


class AccountApiTests(unittest.TestCase):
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
        self.income = next(c["id"] for c in categories if c["type"] == "income")

    def tx(self, kind="expense", amount=10, headers=None, **extra):
        body = {"type": kind, "amount": amount, "category_id": self.expense if kind == "expense" else self.income, "date": "2029-12-15", **extra}
        return client.post("/finance/transactions", json=body, headers=headers or self.a)

    def accounts(self, headers=None, **params):
        r = client.get("/finance/accounts", headers=headers or self.a, params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def balance(self, **params):
        r = client.get("/finance/summary", headers=self.a, params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()["balance"]

    def test_everyone_gets_a_default_account_with_zero_balance(self):
        accounts = self.accounts()
        self.assertEqual(len(accounts), 1)
        self.assertEqual((accounts[0]["name"], accounts[0]["is_default"], accounts[0]["balance"], accounts[0]["opening_balance"]), ("Conta principal", True, 0, 0))
        self.assertEqual(len(self.accounts()), 1, "pedir de novo não cria outra conta padrão")

    def test_old_clients_without_account_id_use_the_default_account(self):
        default = self.accounts()[0]["id"]
        created = self.tx(amount=40).json()
        self.assertEqual(created["account_id"], default)
        self.assertEqual(client.get(f"/finance/transactions/{created['id']}", headers=self.a).json()["account_id"], default)

    def test_balances_follow_each_account_and_opening_balance_enters_the_total(self):
        before = self.balance()
        main = self.accounts()[0]["id"]
        nubank = client.post("/finance/accounts", json={"name": "Nubank", "opening_balance": 1000}, headers=self.a)
        self.assertEqual(nubank.status_code, 201, nubank.text)
        nubank = nubank.json()
        self.assertFalse(nubank["is_default"])
        self.tx("income", 200, account_id=nubank["id"])
        self.tx("expense", 50, account_id=nubank["id"])
        self.tx("expense", 30)  # sem conta: vai para a padrão
        by_name = {a["name"]: a for a in self.accounts()}
        self.assertEqual(by_name["Nubank"]["balance"], 1150)
        self.assertEqual(by_name["Conta principal"]["balance"], -30)
        self.assertEqual(self.balance(), before + 1000 + 200 - 50 - 30)
        self.assertEqual(self.balance(account_id=nubank["id"]), 1150)
        self.assertEqual(self.balance(account_id=main), -30)
        listed = client.get("/finance/transactions", headers=self.a, params={"account_id": nubank["id"]}).json()
        self.assertEqual(listed["total"], 2)

    def test_pending_transactions_do_not_move_the_account_balance(self):
        account = client.post("/finance/accounts", json={"name": "Itaú"}, headers=self.a).json()
        self.tx("expense", 99, account_id=account["id"], status="pending")
        self.assertEqual(next(a for a in self.accounts() if a["id"] == account["id"])["balance"], 0)

    def test_accounts_are_private_and_validated(self):
        mine = client.post("/finance/accounts", json={"name": "Minha"}, headers=self.a).json()
        self.assertEqual([a["name"] for a in self.accounts(headers=self.b)], ["Conta principal"])
        self.assertEqual(self.tx(account_id=mine["id"], headers=self.b).status_code, 404)
        self.assertEqual(client.put(f"/finance/accounts/{mine['id']}", json={"name": "X"}, headers=self.b).status_code, 404)
        self.assertEqual(client.delete(f"/finance/accounts/{mine['id']}", headers=self.b).status_code, 404)
        self.assertEqual(client.post("/finance/accounts", json={"name": "minha"}, headers=self.a).status_code, 409)
        self.assertEqual(client.post("/finance/accounts", json={"name": "   "}, headers=self.a).status_code, 400)
        self.assertEqual(client.post("/finance/accounts", json={"name": "Ruim", "color": "vermelho"}, headers=self.a).status_code, 422)
        self.assertEqual(client.post("/finance/accounts", json={"name": "Ruim", "kind": "banco"}, headers=self.a).status_code, 422)
        self.assertEqual(self.tx(account_id=999999).status_code, 404)

    def test_default_archive_and_delete_rules(self):
        default = self.accounts()[0]
        other = client.post("/finance/accounts", json={"name": "Outra"}, headers=self.a).json()
        self.assertEqual(client.put(f"/finance/accounts/{default['id']}", json={"archived": True}, headers=self.a).status_code, 409)
        self.assertEqual(client.put(f"/finance/accounts/{default['id']}", json={"is_default": False}, headers=self.a).status_code, 409)
        self.assertEqual(client.delete(f"/finance/accounts/{default['id']}", headers=self.a).status_code, 409)
        swapped = client.put(f"/finance/accounts/{other['id']}", json={"is_default": True}, headers=self.a)
        self.assertEqual(swapped.status_code, 200, swapped.text)
        flags = {a["name"]: a["is_default"] for a in self.accounts()}
        self.assertEqual(flags, {"Conta principal": False, "Outra": True})
        # Conta com lançamentos: arquiva em vez de apagar; arquivada some da lista e não recebe lançamentos.
        self.tx(account_id=default["id"])
        self.assertEqual(client.delete(f"/finance/accounts/{default['id']}", headers=self.a).status_code, 409)
        self.assertEqual(client.put(f"/finance/accounts/{default['id']}", json={"archived": True}, headers=self.a).status_code, 200)
        self.assertEqual([a["name"] for a in self.accounts()], ["Outra"])
        self.assertEqual(len(self.accounts(include_archived=True)), 2)
        self.assertEqual(self.tx(account_id=default["id"]).status_code, 400)
        self.assertEqual(client.put(f"/finance/accounts/{default['id']}", json={"is_default": True}, headers=self.a).status_code, 400)
        # Conta sem lançamentos pode ser apagada.
        empty = client.post("/finance/accounts", json={"name": "Vazia"}, headers=self.a).json()
        self.assertEqual(client.delete(f"/finance/accounts/{empty['id']}", headers=self.a).status_code, 204)

    def test_changing_a_transactions_account(self):
        other = client.post("/finance/accounts", json={"name": "Carteira", "kind": "wallet"}, headers=self.a).json()
        created = self.tx(amount=25).json()
        moved = client.put(f"/finance/transactions/{created['id']}", json={"account_id": other["id"]}, headers=self.a)
        self.assertEqual(moved.status_code, 200, moved.text)
        self.assertEqual(moved.json()["account_id"], other["id"])
        untouched = client.put(f"/finance/transactions/{created['id']}", json={"description": "novo"}, headers=self.a).json()
        self.assertEqual(untouched["account_id"], other["id"], "um PUT sem account_id não muda a conta")

    def test_recurring_occurrences_and_installments_keep_the_account(self):
        account = client.post("/finance/accounts", json={"name": "Conta fixa"}, headers=self.a).json()
        anchor = self.tx(amount=70, account_id=account["id"], recurrence="monthly", date="2029-10-05").json()
        rows = client.get("/finance/transactions", headers=self.a, params={"limit": 100}).json()["items"]
        children = [r for r in rows if r["recurrence_parent_id"] == anchor["id"]]
        self.assertGreaterEqual(len(children), 2)
        self.assertTrue(all(c["account_id"] == account["id"] for c in children))
        parts = client.post("/finance/planning/installments", headers=self.a, json={
            "type": "expense", "amount": 90, "category_id": self.expense, "date": "2030-02-10", "count": 3, "account_id": account["id"]})
        self.assertEqual(parts.status_code, 201, parts.text)
        listed = client.get("/finance/transactions", headers=self.a, params={"account_id": account["id"], "limit": 100}).json()["items"]
        self.assertEqual(sum(1 for r in listed if "Parcela" in r["description"]), 3)

    def test_planning_overview_and_goals_see_the_opening_balance(self):
        before = client.get("/finance/planning/overview", headers=self.a, params={"today": "2030-01-01"}).json()["balance"]
        client.post("/finance/accounts", json={"name": "Reserva", "kind": "savings", "opening_balance": 500}, headers=self.a)
        after = client.get("/finance/planning/overview", headers=self.a, params={"today": "2030-01-01"}).json()["balance"]
        self.assertEqual(after, before + 500)


class MigrationTests(unittest.TestCase):
    """Um banco criado antes das contas: sem a coluna `account_id` e sem tabela de contas preenchida."""

    def legacy_engine(self):
        path = Path(TEMP.name) / f"legacy-{self._testMethodName}.db"
        engine = create_engine(f"sqlite:///{path}")
        Base.metadata.create_all(engine)
        with engine.begin() as conn:
            ddl = conn.execute(text("SELECT sql FROM sqlite_master WHERE type='table' AND name='transactions'")).scalar_one()
            legacy = re.sub(r"\n\s*FOREIGN KEY\(account_id\)[^\n]*", "", ddl)
            legacy = re.sub(r"\n\s*account_id INTEGER,", "", legacy)
            legacy = re.sub(r",\s*\)\s*$", "\n)", legacy)
            self.assertNotIn("account_id", legacy)
            conn.execute(text("DROP INDEX IF EXISTS ix_transactions_account_id"))
            conn.execute(text("DROP TABLE transactions"))
            conn.execute(text(legacy))
        return engine

    def test_adds_the_column_and_backfills_the_default_account(self):
        engine = self.legacy_engine()
        Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        with Session() as db:
            db.add_all([User(id=1, name="A", email="a@x.test", password_hash="x"), User(id=2, name="B", email="b@x.test", password_hash="x"), User(id=3, name="Sem lançamentos", email="c@x.test", password_hash="x")])
            from app.models import TransactionCategory
            db.add(TransactionCategory(id=1, user_id=None, name="Geral", type="expense"))
            db.commit()
        with engine.begin() as conn:
            for user_id, cents in ((1, 1000), (1, 2500), (2, 400)):
                conn.execute(text("INSERT INTO transactions (user_id, description, amount, date, type, category_id, created_at) VALUES (:u, 'x', :c, '2029-12-01', 'expense', 1, '2029-12-01 00:00:00')"), {"u": user_id, "c": cents})
        with patch.object(database, "engine", engine), patch.object(database, "SessionLocal", Session):
            database._migrate_accounts()
            database._migrate_accounts()  # idempotente: a segunda vez não muda nada
        with Session() as db:
            accounts = db.query(FinanceAccount).order_by(FinanceAccount.user_id).all()
            self.assertEqual([(a.user_id, a.name, a.is_default, a.opening_balance) for a in accounts], [(1, "Conta principal", True, 0), (2, "Conta principal", True, 0)])
            by_user = {a.user_id: a.id for a in accounts}
            rows = db.query(Transaction).all()
            self.assertEqual(len(rows), 3)
            self.assertTrue(all(row.account_id == by_user[row.user_id] for row in rows))
            self.assertEqual(sum(row.amount for row in rows if row.user_id == 1), 35, "os valores não mudam")
        with engine.connect() as conn:
            self.assertIn("ix_transactions_account_id", {row[1] for row in conn.execute(text("PRAGMA index_list(transactions)"))})

    def test_a_database_already_on_the_new_schema_is_left_alone(self):
        with patch.object(database, "engine", create_engine(f"sqlite:///{Path(TEMP.name) / 'fresh.db'}")) as engine:
            Base.metadata.create_all(engine)
            with patch.object(database, "SessionLocal", sessionmaker(bind=engine)):
                database._migrate_accounts()
                database._migrate_accounts()
            with engine.connect() as conn:
                self.assertEqual(conn.execute(text("SELECT COUNT(*) FROM finance_accounts")).scalar_one(), 0)


if __name__ == "__main__":
    unittest.main()
