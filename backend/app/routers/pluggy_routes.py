"""Open Finance via Pluggy: só emite o Connect Token que o app usa para abrir o Pluggy Connect.

O Client ID e o Client Secret ficam apenas neste servidor (variáveis PLUGGY_CLIENT_ID e
PLUGGY_CLIENT_SECRET); o app recebe só um token temporário, de escopo limitado.
"""

import hmac
import logging
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ..auth import get_current_user
from ..models import User

router = APIRouter(prefix="/pluggy", tags=["pluggy"])
# Sem login do app: quem chama é a Pluggy. A autenticação é o segredo no endereço (PLUGGY_WEBHOOK_SECRET).
webhook_router = APIRouter(prefix="/pluggy", tags=["pluggy"])
log = logging.getLogger("lokos.pluggy")

PLUGGY_API_URL = os.environ.get("PLUGGY_API_URL", "https://api.pluggy.ai").rstrip("/")


class ConnectTokenRequest(BaseModel):
    # ID de uma conexão existente: o widget abre em modo de atualização (reconectar em 1 toque).
    item_id: str | None = Field(default=None, max_length=64)


class ConnectTokenOut(BaseModel):
    access_token: str


def _credentials() -> tuple[str, str]:
    client_id = os.environ.get("PLUGGY_CLIENT_ID", "").strip()
    client_secret = os.environ.get("PLUGGY_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        raise HTTPException(503, "Conexão bancária não configurada no servidor.")
    return client_id, client_secret


@router.post("/connect-token", response_model=ConnectTokenOut)
def create_connect_token(payload: ConnectTokenRequest | None = None, user: User = Depends(get_current_user)) -> ConnectTokenOut:
    client_id, client_secret = _credentials()
    # O clientUserId liga as conexões a este usuário do Lokos; precisa ir dentro de "options".
    body: dict = {"options": {"clientUserId": str(user.id)}}
    if payload and payload.item_id:
        body["itemId"] = payload.item_id
    try:
        with httpx.Client(base_url=PLUGGY_API_URL, timeout=20) as http:
            auth = http.post("/auth", json={"clientId": client_id, "clientSecret": client_secret})
            auth.raise_for_status()
            token = http.post("/connect_token", json=body, headers={"X-API-KEY": auth.json()["apiKey"]})
            token.raise_for_status()
            access_token = token.json()["accessToken"]
    except (httpx.HTTPError, KeyError, ValueError):
        # Nada da resposta da Pluggy (que pode citar credenciais) é repassado ao app.
        raise HTTPException(502, "Não foi possível iniciar a conexão com o banco agora. Tente de novo em instantes.") from None
    return ConnectTokenOut(access_token=access_token)


@webhook_router.post("/webhook/{secret}")
async def receive_webhook(secret: str, request: Request) -> dict:
    """Recebe os avisos da Pluggy. Responde logo (a Pluggy espera 2xx em poucos segundos)."""
    expected = os.environ.get("PLUGGY_WEBHOOK_SECRET", "").strip()
    if not expected:
        raise HTTPException(503, "Webhook não configurado no servidor.")
    if not hmac.compare_digest(secret.encode(), expected.encode()):
        raise HTTPException(404, "Not Found")  # não revela que a rota existe
    try:
        event = await request.json()
    except ValueError:
        event = {}
    if isinstance(event, dict):
        # Só o tipo e os ids: o corpo pode ter dados do banco e não vai para o log.
        log.info("pluggy event=%s item=%s", str(event.get("event"))[:40], str(event.get("itemId"))[:64])
    return {"ok": True}
