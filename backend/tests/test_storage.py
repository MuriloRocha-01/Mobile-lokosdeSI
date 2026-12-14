"""Arquivos na nuvem: anexos, imagens de projetos e atualizações, sem disco nem rede (armazenamento em memória)."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

TEMP = tempfile.TemporaryDirectory()
os.environ['DATABASE_FILE'] = str(Path(TEMP.name) / 'storage.db')
os.environ['JWT_SECRET'] = 'test-only-storage-secret-1234567890'
os.environ.pop('SUPABASE_URL', None)
os.environ.pop('SUPABASE_SERVICE_KEY', None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app import blobs
from app.database import init_db, engine
from app.routers import auth_routes, note_attachments_routes, notes_routes, projects_routes, updates_routes

app = FastAPI()
for router in (auth_routes.router, notes_routes.router, note_attachments_routes.router, projects_routes.router, updates_routes.router):
    app.include_router(router)
init_db()
client = TestClient(app)

PNG = b'\x89PNG\r\n\x1a\n' + b'0' * 64


def login(email):
    r = client.post('/auth/register', json={'name': email, 'email': email, 'password': 'Test-only-123'})
    assert r.status_code == 201, r.text
    return {'Authorization': 'Bearer ' + r.json()['access_token']}


class StorageTests(unittest.TestCase):
    def setUp(self):
        blobs.reset_store(blobs.MemoryStore())
        self.store = blobs.get_store()

    def test_note_attachment_roundtrip(self):
        a, b = login('a@storage.test'), login('b@storage.test')
        note = client.post('/notes', headers=a, json={'title': 't'}).json()
        r = client.post(f"/notes/{note['id']}/attachments", headers=a, files={'file': ('foto.png', PNG, 'image/png')})
        self.assertEqual(r.status_code, 201, r.text)
        att = r.json()
        self.assertEqual(att['size'], len(PNG))
        got = client.get(att['url'], headers=a)
        self.assertEqual((got.status_code, got.content, got.headers['content-type']), (200, PNG, 'image/png'))
        self.assertEqual(client.get(att['url'], headers=b).status_code, 404)
        self.assertEqual(client.get(att['url']).status_code, 401)
        self.assertEqual(client.post(f"/notes/{note['id']}/attachments", headers=a, files={'file': ('x.txt', b'oi', 'text/plain')}).status_code, 400)
        self.assertTrue(self.store.get(f"notes/{note['id']}/") is None)
        self.assertEqual(client.delete(f"/notes/{note['id']}", headers=a).status_code, 204)
        self.assertEqual(len(self.store._items), 0)  # a nota some e leva os arquivos junto

    def test_project_image_roundtrip(self):
        a = login('c@storage.test')
        project = client.post('/projects', headers=a, json={'name': 'p'}).json()
        r = client.post(f"/projects/{project['id']}/images", headers=a, files={'file': ('print.png', PNG, 'image/png')})
        self.assertEqual(r.status_code, 201, r.text)
        image = r.json()
        got = client.get(f"/projects/{project['id']}/images/{image['id']}/file", headers=a)
        self.assertEqual((got.status_code, got.content), (200, PNG))
        self.assertEqual(client.delete(f"/projects/{project['id']}/images/{image['id']}", headers=a).status_code, 204)
        self.assertEqual(len(self.store._items), 0)
        self.assertEqual(client.get(f"/projects/{project['id']}/images/{image['id']}/file", headers=a).status_code, 404)

    def test_updates_served_from_storage(self):
        self.assertIsNone(client.get('/updates/mobile/manifest').json())
        release = dict(version='1.3.0', build_number=4, min_build_number=4, android_apk='mobile-4.apk', md5='a' * 32, notes='')
        self.store.put('updates/mobile.json', json.dumps(release).encode(), 'application/json')
        self.assertEqual(client.get('/updates/mobile/manifest').status_code, 503)
        self.store.put('updates/mobile-4.apk', b'apk', 'application/octet-stream')
        self.assertEqual(client.get('/updates/mobile/manifest').json(), release)
        self.assertEqual(client.get('/updates/mobile-4.apk').content, b'apk')
        self.assertEqual(client.get('/updates/nada.exe').status_code, 404)
        self.assertEqual(client.get('/updates/..').status_code in (400, 404), True)

    def test_storage_failure_is_503(self):
        class Broken(blobs.MemoryStore):
            def put(self, *args):
                raise blobs.BlobError('fora do ar')
        blobs.reset_store(Broken())
        a = login('d@storage.test')
        note = client.post('/notes', headers=a, json={'title': 't'}).json()
        r = client.post(f"/notes/{note['id']}/attachments", headers=a, files={'file': ('f.png', PNG, 'image/png')})
        self.assertEqual(r.status_code, 503)


class HealthTests(unittest.TestCase):
    def test_health_db_queries_the_database(self):
        from app.main import app as main_app
        probe = TestClient(main_app)
        self.assertEqual(probe.get('/health').json(), {'status': 'ok'})
        self.assertEqual(probe.get('/health/db').json(), {'status': 'ok', 'database': 'ok', 'engine': 'sqlite'})  # os testes usam SQLite

    def test_health_db_reports_failure(self):
        from unittest.mock import patch
        from app.main import app as main_app
        with patch('app.main.engine.connect', side_effect=RuntimeError('fora do ar')):
            self.assertEqual(TestClient(main_app).get('/health/db').status_code, 503)


class SupabaseStoreTests(unittest.TestCase):
    """O cliente REST do Supabase, contra um servidor de mentira (httpx.MockTransport)."""

    def make(self, handler):
        store = blobs.SupabaseStore('https://x.supabase.test', 'service-key', 'bucket')
        store._client = httpx.Client(transport=httpx.MockTransport(handler), headers={'Authorization': 'Bearer service-key'})
        return store

    def test_put_get_delete(self):
        seen = []

        def handler(request):
            seen.append((request.method, request.url.raw_path.decode(), request.headers.get('x-upsert')))
            if request.method == 'GET':
                return httpx.Response(400, json={'error': 'not_found'}) if 'faltando' in request.url.path else httpx.Response(200, content=b'dados')
            return httpx.Response(200, json={})
        store = self.make(handler)
        store.put('notes/1/a b.png', b'x', 'image/png')
        self.assertEqual(seen[0], ('POST', '/storage/v1/object/bucket/notes/1/a%20b.png', 'true'))
        self.assertEqual(store.get('notes/1/a.png'), b'dados')
        self.assertIsNone(store.get('notes/1/faltando.png'))
        store.delete('notes/1/a.png')
        self.assertEqual(seen[-1][0], 'DELETE')

    def test_delete_prefix_lists_then_removes(self):
        bodies = []

        def handler(request):
            bodies.append((request.url.path, json.loads(request.content)))
            if request.url.path.endswith('/list/bucket'):
                return httpx.Response(200, json=[{'name': 'a.png'}, {'name': 'b.png'}])
            return httpx.Response(200, json={})
        self.make(handler).delete_prefix('projects/7/')
        self.assertEqual(bodies[0][1]['prefix'], 'projects/7')
        self.assertEqual(bodies[1][1], {'prefixes': ['projects/7/a.png', 'projects/7/b.png']})

    def test_errors_become_blob_error(self):
        store = self.make(lambda request: httpx.Response(500))
        with self.assertRaises(blobs.BlobError):
            store.put('k', b'x', 'text/plain')
        with self.assertRaises(blobs.BlobError):
            store.get('k')


class DiskStoreTests(unittest.TestCase):
    """Armazenamento em volume (Railway): uma pasta no disco, sem rede."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.store = blobs.DiskStore(self.dir.name)

    def tearDown(self):
        self.dir.cleanup()

    def test_roundtrip_and_delete(self):
        self.store.put('notes/1/a.png', b'dados', 'image/png')
        self.assertEqual(self.store.get('notes/1/a.png'), b'dados')
        self.assertTrue(self.store.exists('notes/1/a.png'))
        self.store.put('notes/1/a.png', b'novo', 'image/png')  # sobrescreve
        self.assertEqual(self.store.get('notes/1/a.png'), b'novo')
        self.assertIsNone(self.store.get('notes/1/faltando.png'))
        self.assertIsNone(self.store.get('notes/1'))  # pasta não é arquivo
        self.store.put('notes/1/b.png', b'x', 'image/png')
        self.store.put('notes/2/c.png', b'y', 'image/png')
        self.store.delete('notes/1/a.png')
        self.assertIsNone(self.store.get('notes/1/a.png'))
        self.store.delete('notes/1/a.png')  # apagar de novo não dá erro
        self.store.delete_prefix('notes/1/')
        self.assertIsNone(self.store.get('notes/1/b.png'))
        self.assertEqual(self.store.get('notes/2/c.png'), b'y')  # outra nota intacta
        self.store.delete_prefix('notes/9/')  # pasta inexistente: não dá erro
        leftovers = [p.name for p in Path(self.dir.name).rglob('*.tmp')]
        self.assertEqual(leftovers, [])

    def test_rejects_paths_outside_root(self):
        for key in ('../fora.txt', 'notes/../../fora.txt', ''):
            with self.assertRaises(blobs.BlobError):
                self.store.put(key, b'x', 'text/plain')
        self.assertFalse(Path(self.dir.name).parent.joinpath('fora.txt').exists())

    def test_store_chosen_from_environment(self):
        keys = ('SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'BLOB_DIR', 'RAILWAY_VOLUME_MOUNT_PATH')
        saved = {k: os.environ.pop(k, None) for k in keys}
        try:
            blobs.reset_store()
            self.assertIsInstance(blobs.get_store(), blobs.MemoryStore)
            os.environ['RAILWAY_VOLUME_MOUNT_PATH'] = self.dir.name
            blobs.reset_store()
            store = blobs.get_store()
            self.assertIsInstance(store, blobs.DiskStore)
            store.put('updates/latest.yml', b'v', 'text/yaml')
            self.assertTrue((Path(self.dir.name) / 'blobs' / 'updates' / 'latest.yml').is_file())  # subpasta "blobs" do volume
            os.environ['BLOB_DIR'] = self.dir.name
            blobs.reset_store()
            blobs.get_store().put('k.txt', b'v', 'text/plain')
            self.assertTrue((Path(self.dir.name) / 'k.txt').is_file())  # BLOB_DIR é usado como está
            os.environ.update(SUPABASE_URL='https://x.supabase.test', SUPABASE_SERVICE_KEY='k')
            blobs.reset_store()
            self.assertIsInstance(blobs.get_store(), blobs.SupabaseStore)  # Supabase tem prioridade
            # chave colada em duas linhas / com espaço: o cabeçalho não pode sair inválido (LocalProtocolError)
            os.environ.update(SUPABASE_URL=' https://x.supabase.test\n', SUPABASE_SERVICE_KEY='sb_secret_ab\n cd ')
            blobs.reset_store()
            store = blobs.get_store()
            self.assertEqual(store._client.headers['apikey'], 'sb_secret_abcd')
            self.assertEqual(store._base, 'https://x.supabase.test/storage/v1')
        finally:
            for k, v in saved.items():
                os.environ.pop(k, None)
                if v is not None:
                    os.environ[k] = v
            blobs.reset_store()


def tearDownModule():
    engine.dispose()


if __name__ == '__main__':
    unittest.main()
