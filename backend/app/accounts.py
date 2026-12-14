"""Contas financeiras: a conta padrão, a escolha da conta de um lançamento e o saldo inicial."""

from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .models import FinanceAccount, FinanceTransfer

DEFAULT_ACCOUNT_NAME = "Conta principal"


def default_account(db: Session, user_id: int) -> FinanceAccount:
    """A conta padrão do usuário. Se não houver, promove a mais antiga ativa ou cria a "Conta principal"."""
    query = select(FinanceAccount).where(FinanceAccount.user_id == user_id)
    account = db.scalar(query.where(FinanceAccount.is_default.is_(True)))
    if account is not None:
        return account
    account = db.scalar(query.where(FinanceAccount.archived.is_(False)).order_by(FinanceAccount.id))
    try:
        with db.begin_nested():
            if account is None:
                account = FinanceAccount(user_id=user_id, name=DEFAULT_ACCOUNT_NAME)
                db.add(account)
            account.is_default = True
            db.flush()
    except IntegrityError:  # outra requisição criou a padrão no mesmo instante
        account = db.scalar(query.where(FinanceAccount.is_default.is_(True)))
        if account is None:
            raise
    return account


def resolve_account(db: Session, user_id: int, account_id: int | None) -> FinanceAccount:
    """A conta pedida (precisa ser sua e estar ativa) ou, sem pedido, a conta padrão."""
    if account_id is None:
        return default_account(db, user_id)
    account = db.scalar(select(FinanceAccount).where(FinanceAccount.id == account_id, FinanceAccount.user_id == user_id))
    if account is None:
        raise HTTPException(404, "Conta não encontrada.")
    if account.archived:
        raise HTTPException(400, "Essa conta está arquivada. Escolha outra ou desarquive.")
    return account


def account_for_purchase(db: Session, user_id: int, account_id: int | None, card) -> FinanceAccount:
    """Conta de uma compra: a escolhida; sem escolha, a do cartão (se ainda ativa); sem isso, a padrão."""
    if account_id is None and card is not None and card.account_id is not None:
        linked = db.get(FinanceAccount, card.account_id)
        if linked is not None and linked.user_id == user_id and not linked.archived:
            return linked
    return resolve_account(db, user_id, account_id)


def opening_balance(db: Session, user_id: int, account_id: int | None = None) -> Decimal:
    """Soma dos saldos iniciais (de todas as contas, ou só da indicada). Entra no saldo antes dos lançamentos."""
    query = select(func.coalesce(func.sum(FinanceAccount.opening_balance), 0)).where(FinanceAccount.user_id == user_id)
    if account_id is not None:
        query = query.where(FinanceAccount.id == account_id)
    return Decimal(db.scalar(query) or 0)


def transfer_movement(db: Session, user_id: int, end: date) -> dict[int, Decimal]:
    """Quanto cada conta recebeu menos o que enviou em transferências já realizadas, até `end`."""
    movement: dict[int, Decimal] = {}
    for column, sign in ((FinanceTransfer.to_account_id, 1), (FinanceTransfer.from_account_id, -1)):
        rows = db.execute(
            select(column, func.sum(FinanceTransfer.amount))
            .where(FinanceTransfer.user_id == user_id, FinanceTransfer.status == "settled", FinanceTransfer.financial_date <= end)
            .group_by(column)
        )
        for account_id, total in rows:
            movement[account_id] = movement.get(account_id, Decimal(0)) + sign * total
    return movement
