from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from ..db import get_db
from ..deps import audit, get_owned
from ..models import (
    Appointment,
    AppointmentSource,
    AppointmentStatus,
    Doctor,
    Invoice,
    Patient,
    User,
    Visit,
)
from ..schemas import AppointmentOut, Page, RescheduleIn, StaffBookingIn, StatusIn
from ..security import ALL_STAFF, require_roles
from ..services.billing import ensure_consultation_invoice
from ..services.scheduling import (
    book_appointment,
    change_status,
    find_or_create_patient,
    local_today,
    reschedule,
)
from .public import send_in_background

router = APIRouter(prefix="/api", tags=["appointments"])
staff = require_roles(*ALL_STAFF)
S = AppointmentStatus


def serialize(db: Session, appointments: list[Appointment]) -> list[AppointmentOut]:
    """Attach visit and invoice ids with two queries instead of one per row."""
    ids = [a.id for a in appointments]
    visits = dict(
        db.execute(select(Visit.appointment_id, Visit.id).where(Visit.appointment_id.in_(ids))).all()
    )
    invoices = dict(
        db.execute(select(Invoice.appointment_id, Invoice.id).where(Invoice.appointment_id.in_(ids))).all()
    )
    out = []
    for a in appointments:
        item = AppointmentOut.model_validate(a)
        item.visit_id = visits.get(a.id)
        item.invoice_id = invoices.get(a.id)
        out.append(item)
    return out


def _base_query(clinic_id: int):
    return (
        select(Appointment)
        .where(Appointment.clinic_id == clinic_id)
        .options(joinedload(Appointment.doctor), joinedload(Appointment.patient))
    )


@router.get("/appointments", response_model=Page[AppointmentOut])
def list_appointments(
    date_from: date | None = None,
    date_to: date | None = None,
    doctor_id: int | None = None,
    patient_id: int | None = None,
    status_filter: list[AppointmentStatus] | None = Query(None, alias="status"),
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    query = _base_query(user.clinic_id)
    if date_from:
        query = query.where(Appointment.day >= date_from)
    if date_to:
        query = query.where(Appointment.day <= date_to)
    if doctor_id:
        query = query.where(Appointment.doctor_id == doctor_id)
    if patient_id:
        query = query.where(Appointment.patient_id == patient_id)
    if status_filter:
        query = query.where(Appointment.status.in_(status_filter))
    if q:
        like = f"%{q.strip().lower()}%"
        query = query.join(Patient, Patient.id == Appointment.patient_id).where(
            or_(
                func.lower(Patient.full_name).like(like),
                Patient.phone.like(like),
                func.lower(Patient.mrn).like(like),
            )
        )
    total = db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    rows = (
        db.scalars(
            query.order_by(Appointment.start_at.desc() if patient_id else Appointment.start_at)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .unique()
        .all()
    )
    return Page[AppointmentOut](items=serialize(db, rows), total=total, page=page, page_size=page_size)


@router.post("/appointments", response_model=AppointmentOut, status_code=201)
def create_appointment(
    data: StaffBookingIn,
    request: Request,
    background: BackgroundTasks,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    clinic = user.clinic
    doctor = get_owned(db, Doctor, data.doctor_id, clinic.id)
    if data.patient_id is not None:
        patient = get_owned(db, Patient, data.patient_id, clinic.id)
    else:
        patient, _ = find_or_create_patient(
            db, clinic, data.patient.full_name, data.patient.phone, data.patient.email
        )
    appointment = book_appointment(
        db,
        clinic,
        doctor,
        patient,
        None if data.walk_in else data.start_at,
        source=AppointmentSource.WALK_IN if data.walk_in else AppointmentSource.STAFF,
        reason=data.reason,
        check_slot=not data.skip_slot_check,
    )
    audit(
        db,
        user,
        clinic.id,
        "appointment.created",
        "appointment",
        appointment.id,
        {"walk_in": data.walk_in, "token": appointment.token_number},
        request,
    )
    db.commit()
    if not data.walk_in:
        background.add_task(send_in_background, appointment.id, "confirmation")
    return serialize(db, [appointment])[0]


@router.get("/appointments/{appointment_id}", response_model=AppointmentOut)
def get_appointment(appointment_id: int, user: User = Depends(staff), db: Session = Depends(get_db)):
    return serialize(db, [get_owned(db, Appointment, appointment_id, user.clinic_id)])[0]


@router.post("/appointments/{appointment_id}/status", response_model=AppointmentOut)
def set_status(
    appointment_id: int,
    data: StatusIn,
    request: Request,
    background: BackgroundTasks,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    appointment = get_owned(db, Appointment, appointment_id, user.clinic_id)
    if data.status in (S.IN_CONSULTATION, S.COMPLETED) and user.role == "receptionist":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "only a doctor or the owner can start or finish a consultation"
        )
    previous = appointment.status
    change_status(appointment, data.status, data.reason)
    if data.status == S.COMPLETED:
        ensure_consultation_invoice(db, user.clinic, appointment)
    audit(
        db,
        user,
        user.clinic_id,
        "appointment.status_changed",
        "appointment",
        appointment.id,
        {"from": previous, "to": data.status},
        request,
    )
    db.commit()
    if data.status == S.CANCELLED:
        background.add_task(send_in_background, appointment.id, "cancellation")
    return serialize(db, [appointment])[0]


@router.post("/appointments/{appointment_id}/reschedule", response_model=AppointmentOut)
def reschedule_appointment(
    appointment_id: int,
    data: RescheduleIn,
    request: Request,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    appointment = get_owned(db, Appointment, appointment_id, user.clinic_id)
    old = appointment.start_at
    reschedule(db, user.clinic, appointment, data.start_at)
    audit(
        db,
        user,
        user.clinic_id,
        "appointment.rescheduled",
        "appointment",
        appointment.id,
        {"from": old.isoformat(), "to": appointment.start_at.isoformat()},
        request,
    )
    db.commit()
    return serialize(db, [appointment])[0]


@router.get("/queue", response_model=list[AppointmentOut])
def queue(
    day: date | None = None,
    doctor_id: int | None = None,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    """Today's appointments in token order, for the front desk and doctors."""
    query = _base_query(user.clinic_id).where(Appointment.day == (day or local_today(user.clinic)))
    if doctor_id:
        query = query.where(Appointment.doctor_id == doctor_id)
    rows = db.scalars(query.order_by(Appointment.doctor_id, Appointment.token_number)).unique().all()
    return serialize(db, rows)
