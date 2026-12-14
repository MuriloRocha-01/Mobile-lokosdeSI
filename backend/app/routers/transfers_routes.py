"""Transferências entre as suas contas: o dinheiro muda de lugar, sem virar receita nem despesa."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..accounts import resolve_account
from ..auth import get_current_user
from ..database import get_db
from ..models import FinanceTransfer, User
from ..schemas import TransferCreate, TransferOut, TransferUpdate
from .finance_routes import _check_date, _clean_description, _money, finance_today

router = APIRouter(prefix="/finance/transfers", tags=["finance"])


def _get_own_transfer(db: Session, user: User, transfer_id: int) -> FinanceTransfer:
    transfer = db.scalar(select(FinanceTransfer).where(FinanceTransfer.id == transfer_id, FinanceTransfer.user_id == user.id))
    if transfer is None:
        raise HTTPException(404, "Transferência não encontrada.")
    return transfer


def _settle(transfer: FinanceTransfer, status: str) -> None:
    transfer.status = status
    transfer.settled_at = min(transfer.date, finance_today()) if status == "settled" else None


@router.get("", response_model=list[TransferOut])
def list_transfers(
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    account_id: int | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FinanceTransfer]:
    """Suas transferências, da mais recente para a mais antiga; `account_id` traz as que entram ou saem dela."""
    query = select(FinanceTransfer).where(FinanceTransfer.user_id == user.id)
    if date_from is not None:
        query = query.where(FinanceTransfer.date >= date_from)
    if date_to is not None:
        query = query.where(FinanceTransfer.date <= date_to)
    if account_id is not None:
        query = query.where((FinanceTransfer.from_account_id == account_id) | (FinanceTransfer.to_account_id == account_id))
    return list(db.scalars(query.order_by(FinanceTransfer.date.desc(), FinanceTransfer.id.desc()).limit(limit)))


@router.post("", response_model=TransferOut, status_code=201)
def create_transfer(payload: TransferCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> FinanceTransfer:
    if payload.from_account_id == payload.to_account_id:
        raise HTTPException(400, "Escolha duas contas diferentes.")
    source = resolve_account(db, user.id, payload.from_account_id)
    target = resolve_account(db, user.id, payload.to_account_id)
    when = _check_date(payload.date or finance_today())
    transfer = FinanceTransfer(
        user_id=user.id, from_account_id=source.id, to_account_id=target.id, amount=_money(payload.amount), date=when,
        time=payload.time, description=_clean_description(payload.description),
    )
    _settle(transfer, payload.status or ("pending" if when > finance_today() else "settled"))
    db.add(transfer)
    db.commit()
    return transfer


@router.put("/{transfer_id}", response_model=TransferOut)
def update_transfer(transfer_id: int, payload: TransferUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> FinanceTransfer:
    """Atualização parcial: só o que for enviado muda."""
    transfer = _get_own_transfer(db, user, transfer_id)
    sent = payload.model_fields_set
    from_id = payload.from_account_id if payload.from_account_id is not None else transfer.from_account_id
    to_id = payload.to_account_id if payload.to_account_id is not None else transfer.to_account_id
    if from_id == to_id:
        raise HTTPException(400, "Escolha duas contas diferentes.")
    if from_id != transfer.from_account_id:
        transfer.from_account_id = resolve_account(db, user.id, from_id).id
    if to_id != transfer.to_account_id:
        transfer.to_account_id = resolve_account(db, user.id, to_id).id
    if payload.amount is not None:
        transfer.amount = _money(payload.amount)
    if payload.date is not None:
        transfer.date = _check_date(payload.date)
        if transfer.status == "settled":
            transfer.settled_at = min(transfer.date, finance_today())
    if "time" in sent:
        transfer.time = payload.time
    if payload.description is not None:
        transfer.description = _clean_description(payload.description)
    if payload.status is not None and payload.status != transfer.status:
        _settle(transfer, payload.status)
    db.commit()
    return transfer


@router.delete("/{transfer_id}", status_code=204)
def delete_transfer(transfer_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    db.delete(_get_own_transfer(db, user, transfer_id))
    db.commit()
    return Response(status_code=204)
