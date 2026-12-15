"""Open Finance via Pluggy: conexões com vários bancos.

O Client ID e o Client Secret ficam apenas neste servidor (PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET).
O app recebe só um token temporário de conexão e a lista das conexões. Senha de banco nunca passa por aqui:
quem autentica é o próprio banco, dentro do widget da Pluggy.
"""

import hmac
import logging
import os
from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import SessionLocal, get_db
from ..models import BankConnection, User

router = APIRouter(prefix="/pluggy", tags=["pluggy"])
# Sem login do app: quem chama é a Pluggy. A autenticação é o segredo no endereço (PLUGGY_WEBHOOK_SECRET).
webhook_router = APIRouter(prefix="/pluggy", tags=["pluggy"])
log = logging.getLogger("lokos.pluggy")

PLUGGY_API_URL = os.environ.get("PLUGGY_API_URL", "https://api.pluggy.ai").rstrip("/")
_UNAVAILABLE = "Não foi possível falar com o banco agora. Tente de novo em instantes."


class ConnectTokenRequest(BaseModel):
    # ID de uma conexão existente: o widget abre em modo de atualização (reconectar em 1 toque).
    item_id: str | None = Field(default=None, max_length=64)


class ConnectTokenOut(BaseModel):
    access_token: str


class ConnectionCreate(BaseModel):
    item_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")


class PluggyAccountOut(BaseModel):
    id: str
    type: str = ""
    subtype: str = ""
    name: str = ""
    balance: float | None = None
    currency: str = "BRL"


class ConnectionOut(BaseModel):
    id: int
    item_id: str
    connector_name: str
    connector_image: str
    status: str
    last_updated_at: datetime | None
    accounts: list[PluggyAccountOut]


def _credentials() -> tuple[str, str]:
    client_id = os.environ.get("PLUGGY_CLIENT_ID", "").strip()
    client_secret = os.environ.get("PLUGGY_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        raise HTTPException(503, "Conexão bancária não configurada no servidor.")
    return client_id, client_secret


def _api_key(http: httpx.Client) -> str:
    client_id, client_secret = _credentials()
    auth = http.post("/auth", json={"clientId": client_id, "clientSecret": client_secret})
    auth.raise_for_status()
    return auth.json()["apiKey"]


def _parse_time(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _apply_item(connection: BankConnection, item: dict) -> None:
    connector = item.get("connector") or {}
    connection.connector_name = str(connector.get("name") or connection.connector_name)[:80]
    connection.connector_image = str(connector.get("imageUrl") or connection.connector_image)[:300]
    connection.status = str(item.get("status") or connection.status)[:30]
    connection.last_updated_at = _parse_time(item.get("lastUpdatedAt")) or connection.last_updated_at


def _accounts(http: httpx.Client, key: str, item_id: str) -> list[PluggyAccountOut]:
    """Contas do banco, lidas na hora (o saldo é do banco; não copiamos para o nosso). Falha vira lista vazia."""
    try:
        response = http.get("/accounts", params={"itemId": item_id}, headers={"X-API-KEY": key})
        response.raise_for_status()
        result = []
        for acc in response.json().get("results", []):
            balance = acc.get("balance")
            result.append(PluggyAccountOut(
                id=str(acc.get("id", "")),
                type=str(acc.get("type") or ""),
                subtype=str(acc.get("subtype") or ""),
                name=str(acc.get("name") or acc.get("marketingName") or ""),
                balance=float(balance) if isinstance(balance, (int, float)) else None,
                currency=str(acc.get("currencyCode") or "BRL"),
            ))
        return result
    except (httpx.HTTPError, ValueError, TypeError):
        return []


def _out(connection: BankConnection, accounts: list[PluggyAccountOut]) -> ConnectionOut:
    return ConnectionOut(
        id=connection.id, item_id=connection.item_id, connector_name=connection.connector_name,
        connector_image=connection.connector_image, status=connection.status,
        last_updated_at=connection.last_updated_at, accounts=accounts,
    )


def _own(db: Session, user: User, connection_id: int) -> BankConnection:
    connection = db.scalar(select(BankConnection).where(BankConnection.id == connection_id, BankConnection.user_id == user.id))
    if connection is None:
        raise HTTPException(404, "Conexão não encontrada.")
    return connection


@router.post("/connect-token", response_model=ConnectTokenOut)
def create_connect_token(payload: ConnectTokenRequest | None = None, user: User = Depends(get_current_user)) -> ConnectTokenOut:
    _credentials()
    # O clientUserId liga as conexões a este usuário do Lokos; precisa ir dentro de "options".
    body: dict = {"options": {"clientUserId": str(user.id)}}
    if payload and payload.item_id:
        body["itemId"] = payload.item_id
    try:
        with httpx.Client(base_url=PLUGGY_API_URL, timeout=20) as http:
            token = http.post("/connect_token", json=body, headers={"X-API-KEY": _api_key(http)})
            token.raise_for_status()
            access_token = token.json()["accessToken"]
    except (httpx.HTTPError, KeyError, ValueError):
        # Nada da resposta da Pluggy (que pode citar credenciais) é repassado ao app.
        raise HTTPException(502, _UNAVAILABLE) from None
    return ConnectTokenOut(access_token=access_token)


@router.post("/connections", response_model=ConnectionOut, status_code=201)
def register_connection(payload: ConnectionCreate, response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> ConnectionOut:
    """O app avisa que o widget criou/atualizou uma conexão. O servidor confere na Pluggy antes de guardar."""
    _credentials()
    try:
        with httpx.Client(base_url=PLUGGY_API_URL, timeout=20) as http:
            key = _api_key(http)
            item_response = http.get(f"/items/{payload.item_id}", headers={"X-API-KEY": key})
            item_response.raise_for_status()
            item = item_response.json()
            accounts = _accounts(http, key, payload.item_id)
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(502, _UNAVAILABLE) from None
    # Só vale se a conexão foi criada com o token DESTE usuário: impede registrar a conexão de outra pessoa.
    if str(item.get("clientUserId") or "") != str(user.id):
        raise HTTPException(403, "Esta conexão não pertence à sua conta.")
    connection = db.scalar(select(BankConnection).where(BankConnection.item_id == payload.item_id))
    if connection is not None and connection.user_id != user.id:
        raise HTTPException(409, "Esta conexão já está em outra conta.")
    if connection is None:
        connection = BankConnection(user_id=user.id, item_id=payload.item_id)
        db.add(connection)
    else:
        response.status_code = 200  # já existia (reconexão): atualiza em vez de criar
    _apply_item(connection, item)
    db.commit()
    return _out(connection, accounts)


@router.get("/connections", response_model=list[ConnectionOut])
def list_connections(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[ConnectionOut]:
    connections = list(db.scalars(select(BankConnection).where(BankConnection.user_id == user.id).order_by(BankConnection.created_at)))
    if not connections:
        return []
    accounts: dict[str, list[PluggyAccountOut]] = {}
    try:
        with httpx.Client(base_url=PLUGGY_API_URL, timeout=20) as http:
            key = _api_key(http)
            for connection in connections:
                accounts[connection.item_id] = _accounts(http, key, connection.item_id)
    except (httpx.HTTPError, KeyError, ValueError, HTTPException):
        pass  # sem a Pluggy, mostra os bancos já conhecidos, sem as contas
    return [_out(c, accounts.get(c.item_id, [])) for c in connections]


@router.delete("/connections/{connection_id}", status_code=204)
def delete_connection(connection_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    """Desconecta: revoga na Pluggy (melhor esforço) e apaga daqui. Os lançamentos que você já tem continuam."""
    connection = _own(db, user, connection_id)
    try:
        with httpx.Client(base_url=PLUGGY_API_URL, timeout=20) as http:
            http.delete(f"/items/{connection.item_id}", headers={"X-API-KEY": _api_key(http)})
    except (httpx.HTTPError, KeyError, ValueError, HTTPException):
        log.warning("Não foi possível revogar a conexão %s na Pluggy; removida só daqui.", connection.id)
    db.delete(connection)
    db.commit()
    return Response(status_code=204)


def _refresh_from_webhook(event: str, item_id: str) -> None:
    """Atualiza o estado da conexão depois de um aviso. Roda em segundo plano, depois de responder à Pluggy."""
    try:
        with SessionLocal() as db:
            connection = db.scalar(select(BankConnection).where(BankConnection.item_id == item_id))
            if connection is None:
                return
            if event == "item/deleted":
                db.delete(connection)
                db.commit()
                return
            with httpx.Client(base_url=PLUGGY_API_URL, timeout=20) as http:
                response = http.get(f"/items/{item_id}", headers={"X-API-KEY": _api_key(http)})
                response.raise_for_status()
                _apply_item(connection, response.json())
            db.commit()
    except Exception:  # noqa: BLE001 - aviso em segundo plano nunca derruba o servidor
        log.warning("Falha ao atualizar a conexão após o aviso %s.", event[:40])


@webhook_router.post("/webhook/{secret}")
async def receive_webhook(secret: str, request: Request, background: BackgroundTasks) -> dict:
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
        name = str(event.get("event") or "")[:40]
        item_id = str(event.get("itemId") or "")[:64]
        # Só o tipo e os ids: o corpo pode ter dados do banco e não vai para o log.
        log.info("pluggy event=%s item=%s", name, item_id)
        if name.startswith("item/") and item_id:
            background.add_task(_refresh_from_webhook, name, item_id)
    return {"ok": True}
