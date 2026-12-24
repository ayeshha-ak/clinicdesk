from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import audit, get_owned
from ..models import Invoice, InvoiceStatus, Patient, User
from ..schemas import InvoiceIn, InvoiceOut, Page, PaymentIn
from ..security import FRONT_DESK, require_roles
from ..services.billing import create_invoice, record_payment, void_invoice
from ..services.pdf import invoice_pdf

router = APIRouter(prefix="/api/invoices", tags=["billing"])
desk = require_roles(*FRONT_DESK)


@router.get("", response_model=Page[InvoiceOut])
def list_invoices(
    status_filter: InvoiceStatus | None = Query(None, alias="status"),
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    user: User = Depends(desk),
    db: Session = Depends(get_db),
):
    query = select(Invoice).where(Invoice.clinic_id == user.clinic_id)
    if status_filter:
        query = query.where(Invoice.status == status_filter)
    if q:
        like = f"%{q.strip().lower()}%"
        query = query.join(Patient, Patient.id == Invoice.patient_id).where(
            or_(
                func.lower(Invoice.number).like(like),
                func.lower(Patient.full_name).like(like),
                Patient.phone.like(like),
            )
        )
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.order_by(Invoice.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    )
    return Page[InvoiceOut](items=list(rows), total=total, page=page, page_size=page_size)


@router.post("", response_model=InvoiceOut, status_code=201)
def new_invoice(data: InvoiceIn, request: Request, user: User = Depends(desk), db: Session = Depends(get_db)):
    get_owned(db, Patient, data.patient_id, user.clinic_id)
    invoice = create_invoice(
        db,
        user.clinic,
        data.patient_id,
        [(i.description, i.quantity, i.unit_price) for i in data.items],
        discount=data.discount,
        notes=data.notes,
    )
    audit(
        db,
        user,
        user.clinic_id,
        "invoice.created",
        "invoice",
        invoice.id,
        {"number": invoice.number},
        request,
    )
    db.commit()
    return invoice


@router.get("/{invoice_id}", response_model=InvoiceOut)
def get_invoice(invoice_id: int, user: User = Depends(desk), db: Session = Depends(get_db)):
    return get_owned(db, Invoice, invoice_id, user.clinic_id)


@router.post("/{invoice_id}/payments", response_model=InvoiceOut)
def add_payment(
    invoice_id: int,
    data: PaymentIn,
    request: Request,
    user: User = Depends(desk),
    db: Session = Depends(get_db),
):
    invoice = get_owned(db, Invoice, invoice_id, user.clinic_id)
    record_payment(db, invoice, data.amount, data.method, data.reference, user.id)
    audit(
        db,
        user,
        user.clinic_id,
        "invoice.payment_recorded",
        "invoice",
        invoice.id,
        {"amount": str(data.amount), "method": data.method},
        request,
    )
    db.commit()
    db.refresh(invoice)
    return invoice


@router.post("/{invoice_id}/void", response_model=InvoiceOut)
def void(invoice_id: int, request: Request, user: User = Depends(desk), db: Session = Depends(get_db)):
    invoice = get_owned(db, Invoice, invoice_id, user.clinic_id)
    void_invoice(invoice)
    audit(db, user, user.clinic_id, "invoice.voided", "invoice", invoice.id, request=request)
    db.commit()
    return invoice


@router.get("/{invoice_id}/pdf")
def pdf(invoice_id: int, user: User = Depends(desk), db: Session = Depends(get_db)):
    invoice = get_owned(db, Invoice, invoice_id, user.clinic_id)
    return Response(
        invoice_pdf(user.clinic, invoice),
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{invoice.number}.pdf"'},
    )
