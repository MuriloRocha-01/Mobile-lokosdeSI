"""Atualizações do app: serve SÓ A ÚLTIMA VERSÃO (instalador .exe, .blockmap, latest.yml e o .apk do celular com o
mobile.json), guardada no armazenamento em nuvem em updates/<arquivo>. Quem publica (publish-update.ps1) apaga os
arquivos da versão anterior; o backend só serve o que estiver lá, nunca gera nem recebe arquivos.

Sem login: o app confere isso antes mesmo de alguém estar logado (é a primeira coisa que ele faz ao
abrir), e são só binários do instalador — nada sensível. Continua só na rede privada (Tailscale) de
quem o dono convidar, como o resto do servidor.
"""

import json
import mimetypes
from pydantic import BaseModel, Field, model_validator

from fastapi import APIRouter, HTTPException, Response
from fastapi.concurrency import run_in_threadpool

from ..blobs import BlobError, get_store

router = APIRouter(prefix="/updates", tags=["atualizações"])

def update_key(name: str) -> str:
    return f"updates/{name}"


_MEDIA_TYPES = {".yml": "text/yaml", ".yaml": "text/yaml", ".exe": "application/octet-stream", ".blockmap": "application/octet-stream"}


class MobileRelease(BaseModel):
    version: str = Field(min_length=1, max_length=30)
    build_number: int = Field(ge=1)
    min_build_number: int = Field(ge=1)
    android_apk: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*\.apk$")
    md5: str = Field(pattern=r"^[0-9a-f]{32}$")
    notes: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def valid_minimum(self):
        if self.min_build_number > self.build_number:
            raise ValueError("A versão mínima não pode superar a versão publicada.")
        return self


@router.get("/mobile/manifest", response_model=MobileRelease | None)
def mobile_manifest():
    store = get_store()
    try:
        raw = store.get(update_key("mobile.json"))
        if raw is None:
            return None
        release = MobileRelease.model_validate(json.loads(raw.decode("utf-8-sig")))
        if not store.exists(update_key(release.android_apk)):
            raise ValueError("APK ausente")
        return release
    except (ValueError, BlobError):
        raise HTTPException(503, "A atualização está sendo preparada. Tente novamente.")


@router.get("/{filename}")
async def get_update_file(filename: str) -> Response:
    """Um arquivo de atualização (o electron-updater busca 'latest.yml' e o instalador que ele apontar)."""
    if "/" in filename or "\\" in filename:
        raise HTTPException(status_code=400, detail="Nome de arquivo inválido.")
    if filename in {"", ".", ".."}:
        raise HTTPException(status_code=400, detail="Nome de arquivo inválido.")
    try:
        data = await run_in_threadpool(get_store().get, update_key(filename))
    except BlobError:
        raise HTTPException(status_code=503, detail="O armazenamento de arquivos está indisponível. Tente de novo.") from None
    if data is None:
        raise HTTPException(status_code=404, detail="Nenhuma atualização com esse nome.")
    suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    media_type = _MEDIA_TYPES.get(suffix) or mimetypes.guess_type(filename)[0] or "application/octet-stream"
    return Response(content=data, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{filename}"'})
