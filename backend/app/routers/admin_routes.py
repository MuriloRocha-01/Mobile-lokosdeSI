"""Só o dono do servidor: as contas dos convidados."""

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth
from ..database import get_db
from ..models import User
from ..schemas import GuestOut

router = APIRouter(prefix="/admin", tags=["convidados"])


# ---------------------------------------------------------------- contas


@router.get("/users", response_model=list[GuestOut])
def list_users(db: Session = Depends(get_db)) -> list[GuestOut]:
    """Todas as contas do servidor."""
    result = []
    for user in db.scalars(select(User).order_by(User.id)):
        result.append(
            GuestOut(
                id=user.id,
                name=user.name,
                email=user.email,
                is_admin=user.is_admin,
                created_at=user.created_at,
            )
        )
    return result


@router.delete("/users/{user_id}", status_code=204)
def remove_user(user_id: int, admin: User = Depends(auth.require_admin), db: Session = Depends(get_db)) -> Response:
    """Remove o acesso de um convidado: a conta, as notas, os projetos e o token do GitHub dele."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")
    if user.is_admin:
        raise HTTPException(status_code=400, detail="A conta do dono do servidor não pode ser removida.")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Você não pode remover a si mesmo.")

    db.delete(user)  # o banco apaga notas, projetos, registros e convites em cascata
    db.commit()
    return Response(status_code=204)
