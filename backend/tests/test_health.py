"""/health e /health/db (o agendamento que mantém o banco do Supabase ativo chama o segundo)."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

TEMP = tempfile.TemporaryDirectory()
os.environ['DATABASE_FILE'] = str(Path(TEMP.name) / 'health.db')
os.environ['JWT_SECRET'] = 'test-only-health-secret-1234567890'
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app.database import init_db, engine
from app.main import app

init_db()
client = TestClient(app)


class HealthTests(unittest.TestCase):
    def test_health_db_queries_the_database(self):
        self.assertEqual(client.get('/health').json(), {'status': 'ok'})
        self.assertEqual(client.get('/health/db').json(), {'status': 'ok', 'database': 'ok', 'engine': 'sqlite'})  # os testes usam SQLite

    def test_health_db_reports_failure(self):
        with patch('app.main.engine.connect', side_effect=RuntimeError('fora do ar')):
            self.assertEqual(client.get('/health/db').status_code, 503)


def tearDownModule():
    engine.dispose()


if __name__ == '__main__':
    unittest.main()
