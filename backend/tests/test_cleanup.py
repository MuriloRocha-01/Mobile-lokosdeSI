"""Limite de valores (centavos em INTEGER de 32 bits) e limpeza das tabelas de funções removidas."""
import os
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

TEMP = tempfile.TemporaryDirectory()
os.environ["DATABASE_FILE"] = str(Path(TEMP.name) / "cleanup.db")
os.environ["JWT_SECRET"] = "test-only-cleanup-secret-1234567890"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app import database
from app.database import init_db
from app.routers import auth_routes, finance_routes, planning_routes, profile_routes, transfers_routes
from app.schemas import MAX_AMOUNT

app = FastAPI()
for router in (auth_routes.router, finance_routes.router, profile_routes.router, planning_routes.router, transfers_routes.router):
    app.include_router(router)
init_db()
client = TestClient(app)


class AmountLimitTests(unittest.TestCase):
    def setUp(self):
        clock = patch("app.routers.finance_routes.finance_today", return_value=date(2030, 1, 1))
        clock.start()
        self.addCleanup(clock.stop)
        r = client.post("/auth/register", json={"name": "Teste", "email": f"{self._testMethodName}@example.test", "password": "Test-only-123"})
        self.headers = {"Authorization": "Bearer " + r.json()["access_token"]}
        categories = client.get("/finance/categories", headers=self.headers).json()
        self.expense = next(c["id"] for c in categories if c["type"] == "expense")

    def test_the_limit_fits_a_32_bit_integer_of_cents(self):
        self.assertLess(MAX_AMOUNT * 100, 2**31)

    def test_amounts_above_the_limit_are_refused_everywhere(self):
        too_much = MAX_AMOUNT + 0.01
        tx = {"type": "expense", "amount": too_much, "category_id": self.expense, "date": "2029-12-01"}
        self.assertEqual(client.post("/finance/transactions", json=tx, headers=self.headers).status_code, 422)
        self.assertEqual(client.post("/finance/planning/installments", json={**tx, "count": 3, "date": "2030-02-10"}, headers=self.headers).status_code, 422)
        self.assertEqual(client.post("/finance/planning/goals", json={"name": "Meta", "target": too_much}, headers=self.headers).status_code, 422)
        self.assertEqual(client.post("/finance/accounts", json={"name": "Conta", "opening_balance": too_much}, headers=self.headers).status_code, 422)
        # Os mesmos corpos, com valor dentro do limite, passam: o 422 acima é mesmo do teto.
        self.assertEqual(client.post("/finance/planning/goals", json={"name": "Meta", "target": 1000}, headers=self.headers).status_code, 201)
        self.assertEqual(client.post("/finance/accounts", json={"name": "Conta", "opening_balance": 10}, headers=self.headers).status_code, 201)

    def test_the_limit_itself_is_accepted_and_summed_correctly(self):
        ok = client.post("/finance/transactions", json={"type": "expense", "amount": MAX_AMOUNT, "category_id": self.expense, "date": "2029-12-01"}, headers=self.headers)
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["amount"], MAX_AMOUNT)

    def test_installment_with_interest_cannot_push_one_installment_over_the_limit(self):
        body = {"type": "expense", "amount": 1000, "category_id": self.expense, "date": "2030-02-10", "count": 2, "installment_amount": MAX_AMOUNT}
        self.assertEqual(client.post("/finance/planning/installments", json=body, headers=self.headers).status_code, 201)


class UnusedTablesTests(unittest.TestCase):
    def test_drops_empty_tables_but_keeps_the_ones_with_data(self):
        engine = create_engine(f"sqlite:///{Path(TEMP.name) / 'orphans.db'}")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE attachments (id INTEGER PRIMARY KEY, name TEXT)"))
            conn.execute(text("CREATE TABLE project_images (id INTEGER PRIMARY KEY, name TEXT)"))
            conn.execute(text("INSERT INTO project_images (name) VALUES ('foto.png')"))
        with patch.object(database, "engine", engine):
            with self.assertLogs("app.database", level="WARNING") as logs:
                database._drop_unused_tables()
            database._drop_unused_tables()  # idempotente
        with engine.connect() as conn:
            tables = {row[0] for row in conn.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))}
        self.assertNotIn("attachments", tables)
        self.assertIn("project_images", tables, "tabela com dados nunca é apagada")
        self.assertIn("project_images", logs.output[0])

    def test_does_nothing_when_the_tables_do_not_exist(self):
        engine = create_engine(f"sqlite:///{Path(TEMP.name) / 'none.db'}")
        with patch.object(database, "engine", engine):
            database._drop_unused_tables()


if __name__ == "__main__":
    unittest.main()
