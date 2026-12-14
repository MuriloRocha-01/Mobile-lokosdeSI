"""Armazenamento de arquivos na nuvem: hoje só as atualizações do app (a última versão do instalador e do APK).

Nada depende de um HD do usuário. O armazenamento é escolhido pelas variáveis de ambiente:

1. Supabase Storage (SUPABASE_URL + SUPABASE_SERVICE_KEY): bucket privado, via API REST (httpx).
2. Disco de um volume persistente (BLOB_DIR, ou RAILWAY_VOLUME_MOUNT_PATH, que o Railway define sozinho
   quando um volume é anexado ao serviço): os arquivos ficam numa pasta desse volume.
3. Memória (nenhuma das anteriores): só para desenvolvimento e testes; some ao reiniciar.

Chaves usadas: ``notes/<id da nota>/<arquivo>``, ``projects/<id do projeto>/<arquivo>``
e ``updates/<arquivo>``.

Supabase: SUPABASE_SERVICE_KEY é a chave "service_role" (só no servidor) e STORAGE_BUCKET (padrão
``lokos-files``) deve ser um bucket privado. Sem nenhum armazenamento configurado o servidor avisa no log.
"""

import logging
import os
import shutil
import threading
import uuid
from pathlib import Path
from typing import Protocol
from urllib.parse import quote

import httpx

log = logging.getLogger("uvicorn.error")


class BlobError(RuntimeError):
    """Falha ao falar com o armazenamento (rede, permissão, bucket inexistente)."""


class BlobStore(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...
    def get(self, key: str) -> bytes | None: ...
    def exists(self, key: str) -> bool: ...
    def delete(self, key: str) -> None: ...
    def delete_prefix(self, prefix: str) -> None: ...


class MemoryStore:
    """Só para desenvolvimento e testes: nada sobrevive ao reinício."""

    def __init__(self) -> None:
        self._items: dict[str, bytes] = {}
        self._lock = threading.Lock()

    def put(self, key: str, data: bytes, content_type: str) -> None:
        with self._lock:
            self._items[key] = bytes(data)

    def get(self, key: str) -> bytes | None:
        with self._lock:
            return self._items.get(key)

    def exists(self, key: str) -> bool:
        with self._lock:
            return key in self._items

    def delete(self, key: str) -> None:
        with self._lock:
            self._items.pop(key, None)

    def delete_prefix(self, prefix: str) -> None:
        with self._lock:
            for key in [k for k in self._items if k.startswith(prefix)]:
                del self._items[key]


class DiskStore:
    """Arquivos numa pasta de um volume persistente (ex.: o volume do Railway). Sem banco nem rede."""

    def __init__(self, root: str | Path) -> None:
        self._root = Path(root).resolve()
        self._root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        target = (self._root / key).resolve()
        if target == self._root or self._root not in target.parents:
            raise BlobError("Chave de arquivo inválida.")
        return target

    def put(self, key: str, data: bytes, content_type: str) -> None:
        target = self._path(key)
        tmp = target.with_name(f".{uuid.uuid4().hex}.tmp")
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp.write_bytes(data)
            os.replace(tmp, target)  # troca atômica: nunca fica um arquivo pela metade
        except OSError as exc:
            tmp.unlink(missing_ok=True)
            raise BlobError("Não foi possível gravar o arquivo no volume.") from exc

    def get(self, key: str) -> bytes | None:
        path = self._path(key)
        try:
            if not path.is_file():  # inexistente ou pasta (o erro de ler uma pasta muda entre Windows e Linux)
                return None
            return path.read_bytes()
        except FileNotFoundError:
            return None
        except OSError as exc:
            raise BlobError("Não foi possível ler o arquivo do volume.") from exc

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def delete(self, key: str) -> None:
        try:
            self._path(key).unlink(missing_ok=True)
        except (IsADirectoryError, PermissionError, OSError) as exc:
            raise BlobError("Não foi possível apagar o arquivo do volume.") from exc

    def delete_prefix(self, prefix: str) -> None:
        folder = self._path(prefix.rstrip("/"))
        try:
            if folder.is_dir():
                shutil.rmtree(folder)
        except OSError as exc:
            raise BlobError("Não foi possível apagar a pasta do volume.") from exc


class SupabaseStore:
    def __init__(self, url: str, service_key: str, bucket: str) -> None:
        self._base = f"{url.rstrip('/')}/storage/v1"
        self._bucket = bucket
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {service_key}", "apikey": service_key},
            timeout=httpx.Timeout(60.0, connect=10.0),
        )

    def _object_url(self, key: str) -> str:
        return f"{self._base}/object/{self._bucket}/{quote(key, safe='/')}"

    def _check(self, response: httpx.Response, action: str) -> None:
        if response.status_code >= 400:
            # Só o código HTTP vai para o log (o corpo pode citar chaves); sem isso, um 503 não diz o motivo.
            log.warning("Supabase Storage: falha ao %s (HTTP %s).", action, response.status_code)
            raise BlobError(f"Armazenamento: falha ao {action} ({response.status_code}).")

    def put(self, key: str, data: bytes, content_type: str) -> None:
        try:
            response = self._client.post(
                self._object_url(key), content=data, headers={"Content-Type": content_type, "x-upsert": "true"}
            )
        except httpx.HTTPError as exc:
            raise BlobError("Armazenamento indisponível.") from exc
        self._check(response, "gravar o arquivo")

    def get(self, key: str) -> bytes | None:
        try:
            response = self._client.get(self._object_url(key))
        except httpx.HTTPError as exc:
            log.warning("Supabase Storage: sem conexão (%s).", type(exc).__name__)
            raise BlobError("Armazenamento indisponível.") from exc
        if response.status_code in (400, 404):  # o Supabase responde 400 "not_found" para objeto inexistente
            return None
        self._check(response, "ler o arquivo")
        return response.content

    def exists(self, key: str) -> bool:
        return self.get(key) is not None

    def _remove(self, keys: list[str]) -> None:
        if not keys:
            return
        try:
            response = self._client.request("DELETE", f"{self._base}/object/{self._bucket}", json={"prefixes": keys})
        except httpx.HTTPError as exc:
            raise BlobError("Armazenamento indisponível.") from exc
        self._check(response, "apagar arquivos")

    def delete(self, key: str) -> None:
        self._remove([key])

    def delete_prefix(self, prefix: str) -> None:
        """Apaga tudo dentro de 'pasta/' (a API não apaga pastas: lista e remove os arquivos)."""
        folder = prefix.rstrip("/")
        try:
            response = self._client.post(
                f"{self._base}/object/list/{self._bucket}", json={"prefix": folder, "limit": 1000, "offset": 0}
            )
        except httpx.HTTPError as exc:
            raise BlobError("Armazenamento indisponível.") from exc
        self._check(response, "listar arquivos")
        self._remove([f"{folder}/{item['name']}" for item in response.json() if item.get("name")])


_store: BlobStore | None = None
_store_lock = threading.Lock()


def get_store() -> BlobStore:
    global _store
    with _store_lock:
        if _store is None:
            # URL e chave nunca têm espaço: tira qualquer espaço/quebra de linha (colar em duas linhas é comum e
            # faz o httpx recusar o cabeçalho com LocalProtocolError).
            url = "".join(os.environ.get("SUPABASE_URL", "").split())
            key = "".join(os.environ.get("SUPABASE_SERVICE_KEY", "").split())
            if url and key:
                _store = SupabaseStore(url, key, os.environ.get("STORAGE_BUCKET", "lokos-files").strip() or "lokos-files")
            else:
                volume = os.environ.get("BLOB_DIR", "").strip() or os.environ.get("RAILWAY_VOLUME_MOUNT_PATH", "").strip()
                if volume:
                    # Com o volume do Railway o caminho é a raiz dele; os arquivos ficam na subpasta "blobs".
                    _store = DiskStore(volume if os.environ.get("BLOB_DIR", "").strip() else Path(volume) / "blobs")
                else:
                    log.warning(
                        "Nenhum armazenamento de arquivos configurado (SUPABASE_URL/SUPABASE_SERVICE_KEY ou BLOB_DIR): "
                        "as atualizações do app ficam só na memória e somem ao reiniciar."
                    )
                    _store = MemoryStore()
        return _store


def reset_store(store: BlobStore | None = None) -> None:
    """Troca (ou zera) o armazenamento. Usado nos testes."""
    global _store
    with _store_lock:
        _store = store
