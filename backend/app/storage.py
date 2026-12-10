"""Utilidades de armazenamento: chaves dos arquivos na nuvem (ver blobs.py)."""


def note_key(file_path: str) -> str:
    """Chave de um anexo de nota; 'file_path' é o "<id da nota>/<nome>" guardado no banco."""
    return f"notes/{file_path}"


def note_prefix(note_id: int) -> str:
    return f"notes/{note_id}/"


def project_key(project_id: int, stored_name: str) -> str:
    return f"projects/{project_id}/{stored_name}"


def project_prefix(project_id: int) -> str:
    return f"projects/{project_id}/"


def update_key(filename: str) -> str:
    return f"updates/{filename}"


async def read_upload(file, head: bytes, limit: int, too_big: str, budget: int | None, chunk_size: int = 1024 * 1024) -> bytes:
    """Lê o resto do envio (já com o começo em 'head') para a memória, respeitando o limite do arquivo
    e o espaço restante do convidado. Como o destino é a nuvem, o arquivo inteiro é montado antes de subir."""
    from fastapi import HTTPException

    data = bytearray()
    chunk = head
    while chunk:
        data += chunk
        if len(data) > limit:
            raise HTTPException(status_code=413, detail=too_big)
        if budget is not None and len(data) > budget:
            raise HTTPException(status_code=413, detail="Isso não cabe no seu espaço restante neste servidor.")
        chunk = await file.read(chunk_size)
    return bytes(data)
