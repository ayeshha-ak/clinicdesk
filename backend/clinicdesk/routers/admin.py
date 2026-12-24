from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import AuditLog, Notification, Role, User
from ..schemas import AuditOut, NotificationOut, Page
from ..security import FRONT_DESK, require_roles

router = APIRouter(prefix="/api", tags=["admin"])


@router.get("/audit", response_model=Page[AuditOut])
def audit_log(
    action: str | None = Query(None, max_length=60),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    user: User = Depends(require_roles(Role.OWNER)),
    db: Session = Depends(get_db),
):
    query = select(AuditLog).where(AuditLog.clinic_id == user.clinic_id)
    if action:
        query = query.where(AuditLog.action.startswith(action))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.order_by(AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    items = []
    for row in rows:
        item = AuditOut.model_validate(row)
        item.user_name = row.user.full_name if row.user else "Patient (online)"
        items.append(item)
    return Page[AuditOut](items=items, total=total, page=page, page_size=page_size)


@router.get("/notifications", response_model=Page[NotificationOut])
def notifications(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    user: User = Depends(require_roles(*FRONT_DESK)),
    db: Session = Depends(get_db),
):
    query = select(Notification).where(Notification.clinic_id == user.clinic_id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.order_by(Notification.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return Page[NotificationOut](items=rows, total=total, page=page, page_size=page_size)
