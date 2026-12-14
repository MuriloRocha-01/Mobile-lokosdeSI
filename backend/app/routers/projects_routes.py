import re
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Project, ProjectLog, User
from ..schemas import (
    LogCreate,
    LogOut,
    ProjectCreate,
    ProjectOut,
    ProjectSummary,
    ProjectUpdate,
)

router = APIRouter(prefix="/projects", tags=["projetos"])

MAX_NAME_LENGTH = 120
MAX_REPOSITORY_LENGTH = 300
MAX_CONTENT_LENGTH = 1_000_000  # caracteres de documentação por projeto
MAX_LOG_LENGTH = 1000


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------- validação


def _clean_name(name: str) -> str:
    name = " ".join(name.split())
    if not name:
        raise HTTPException(status_code=400, detail="Dê um nome ao projeto.")
    if len(name) > MAX_NAME_LENGTH:
        raise HTTPException(status_code=400, detail=f"O nome pode ter até {MAX_NAME_LENGTH} caracteres.")
    return name


def _clean_repository(value: str) -> str:
    value = value.strip()
    if len(value) > MAX_REPOSITORY_LENGTH:
        raise HTTPException(status_code=400, detail="O endereço do repositório é longo demais.")
    if re.search(r"[\s\x00-\x1f]", value):
        raise HTTPException(status_code=400, detail="O endereço do repositório não pode ter espaços.")
    return value


def _clean_content(content: str) -> str:
    if len(content) > MAX_CONTENT_LENGTH:
        raise HTTPException(status_code=413, detail="A documentação é grande demais (máximo de 1 milhão de caracteres).")
    return content


def get_owned_project(db: Session, user: User, project_id: int) -> Project:
    """O projeto, se existir E for desta conta; senão 404 (não revela que existe)."""
    project = db.scalar(select(Project).where(Project.id == project_id, Project.user_id == user.id))
    if project is None:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    return project


def _log_counts(db: Session, project_ids: list[int]) -> dict[int, int]:
    return dict(
        db.execute(
            select(ProjectLog.project_id, func.count()).where(ProjectLog.project_id.in_(project_ids)).group_by(ProjectLog.project_id)
        ).all()
    )


def _as_out(db: Session, project: Project) -> ProjectOut:
    out = ProjectOut.model_validate(project)
    out.log_count = _log_counts(db, [project.id]).get(project.id, 0)
    return out


# ---------------------------------------------------------------- projetos


@router.get("", response_model=list[ProjectSummary])
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[ProjectSummary]:
    """Seus projetos, do alterado mais recentemente para o mais antigo (sem a documentação)."""
    projects = list(
        db.scalars(select(Project).where(Project.user_id == user.id).order_by(Project.updated_at.desc(), Project.id.desc()))
    )
    logs = _log_counts(db, [p.id for p in projects])
    result = []
    for project in projects:
        item = ProjectSummary.model_validate(project)
        item.log_count = logs.get(project.id, 0)
        result.append(item)
    return result


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(payload: ProjectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> ProjectOut:
    project = Project(
        user_id=user.id,
        name=_clean_name(payload.name),
        status=payload.status,
        repository_url=_clean_repository(payload.repository_url),
        content=_clean_content(payload.content),
        created_at=_now(),
        updated_at=_now(),
    )
    db.add(project)
    db.commit()
    return _as_out(db, project)


@router.get("/{project_id}", response_model=ProjectOut)
def read_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> ProjectOut:
    return _as_out(db, get_owned_project(db, user, project_id))


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: int,
    payload: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectOut:
    """Atualiza nome, situação, repositório e/ou documentação. O que não for enviado continua igual."""
    project = get_owned_project(db, user, project_id)
    if payload.name is not None:
        project.name = _clean_name(payload.name)
    if payload.status is not None:
        project.status = payload.status
    if payload.repository_url is not None:
        project.repository_url = _clean_repository(payload.repository_url)
    if payload.content is not None:
        project.content = _clean_content(payload.content)
    project.updated_at = _now()
    db.commit()
    return _as_out(db, project)


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    """Exclui o projeto e o changelog. Não dá para desfazer."""
    project = get_owned_project(db, user, project_id)
    db.delete(project)  # o banco apaga os registros do changelog em cascata (ON DELETE CASCADE)
    db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- changelog manual


@router.get("/{project_id}/logs", response_model=list[LogOut])
def list_logs(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[ProjectLog]:
    """Registros do changelog, do dia mais recente para o mais antigo."""
    get_owned_project(db, user, project_id)
    query = select(ProjectLog).where(ProjectLog.project_id == project_id).order_by(ProjectLog.date.desc(), ProjectLog.id.desc())
    return list(db.scalars(query))


@router.post("/{project_id}/logs", response_model=LogOut, status_code=201)
def add_log(
    project_id: int,
    payload: LogCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectLog:
    project = get_owned_project(db, user, project_id)
    description = " ".join(payload.description.split())
    if not description:
        raise HTTPException(status_code=400, detail="Escreva o que foi feito.")
    if len(description) > MAX_LOG_LENGTH:
        raise HTTPException(status_code=400, detail=f"O registro pode ter até {MAX_LOG_LENGTH} caracteres.")
    log = ProjectLog(project_id=project_id, date=payload.date or date.today(), description=description, created_at=_now())
    db.add(log)
    project.updated_at = _now()
    db.commit()
    return log


@router.delete("/{project_id}/logs/{log_id}", status_code=204)
def delete_log(project_id: int, log_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    project = get_owned_project(db, user, project_id)
    log = db.scalar(select(ProjectLog).where(ProjectLog.id == log_id, ProjectLog.project_id == project_id))
    if log is None:
        raise HTTPException(status_code=404, detail="Registro não encontrado.")
    db.delete(log)
    project.updated_at = _now()
    db.commit()
    return Response(status_code=204)
