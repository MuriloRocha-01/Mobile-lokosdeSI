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


class CorsTests(unittest.TestCase):
    def preflight(self, origin):
        return client.options('/auth/login', headers={'Origin': origin, 'Access-Control-Request-Method': 'POST'})

    def test_default_origins(self):
        self.assertEqual(self.preflight('http://localhost:5173').headers.get('access-control-allow-origin'), 'http://localhost:5173')
        self.assertIsNone(self.preflight('http://localhost:8081').headers.get('access-control-allow-origin'))
        self.assertIsNone(self.preflight('https://outro-site.example').headers.get('access-control-allow-origin'))

    def test_extra_origins_are_validated(self):
        import importlib
        from app import config
        saved = os.environ.get('CORS_ORIGINS')
        os.environ['CORS_ORIGINS'] = ' http://localhost:8081/ , *, https://x.example/caminho, javascript:alert(1), https://ok.example '
        try:
            importlib.reload(config)
            self.assertEqual(config.CORS_ORIGINS_EXTRA, ['http://localhost:8081', 'https://ok.example'])
        finally:
            os.environ.pop('CORS_ORIGINS', None)
            if saved is not None:
                os.environ['CORS_ORIGINS'] = saved
            importlib.reload(config)


def tearDownModule():
    engine.dispose()


if __name__ == '__main__':
    unittest.main()
