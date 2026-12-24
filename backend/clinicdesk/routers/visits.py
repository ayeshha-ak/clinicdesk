from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import audit, get_owned
from ..models import Appointment, AppointmentStatus, PrescriptionItem, Role, User, Visit
from ..schemas import VisitIn, VisitOut
from ..security import ALL_STAFF, CLINICAL, require_roles
from ..services.pdf import prescription_pdf

router = APIRouter(prefix="/api", tags=["visits"])
clinical = require_roles(*CLINICAL)
S = AppointmentStatus


def _check_doctor(user: User, appointment: Appointment) -> None:
    if user.role == Role.DOCTOR and appointment.doctor.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "only the treating doctor can edit this consultation")


@router.get("/appointments/{appointment_id}/visit", response_model=VisitOut | None)
def get_visit_for_appointment(
    appointment_id: int, user: User = Depends(clinical), db: Session = Depends(get_db)
):
    appointment = get_owned(db, Appointment, appointment_id, user.clinic_id)
    return appointment.visit


@router.put("/appointments/{appointment_id}/visit", response_model=VisitOut)
def save_visit(
    appointment_id: int,
    data: VisitIn,
    request: Request,
    user: User = Depends(clinical),
    db: Session = Depends(get_db),
):
    """Create or update the consultation notes and prescription for an appointment."""
    appointment = get_owned(db, Appointment, appointment_id, user.clinic_id)
    _check_doctor(user, appointment)
    if appointment.status not in (S.CHECKED_IN, S.IN_CONSULTATION, S.COMPLETED):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "check the patient in before writing consultation notes"
        )
    visit = appointment.visit
    created = visit is None
    if created:
        visit = Visit(
            appointment_id=appointment.id,
            clinic_id=user.clinic_id,
            patient_id=appointment.patient_id,
            doctor_id=appointment.doctor_id,
        )
        db.add(visit)
    visit.chief_complaint = data.chief_complaint
    visit.diagnosis = data.diagnosis
    visit.notes = data.notes
    visit.vitals = data.vitals.model_dump()
    visit.follow_up_date = data.follow_up_date
    visit.items = [PrescriptionItem(position=i, **item.model_dump()) for i, item in enumerate(data.items)]
    db.flush()
    audit(
        db,
        user,
        user.clinic_id,
        "visit.created" if created else "visit.updated",
        "visit",
        visit.id,
        {"medicines": len(data.items)},
        request,
    )
    db.commit()
    db.refresh(visit)
    return visit


@router.get("/visits/{visit_id}", response_model=VisitOut)
def get_visit(visit_id: int, user: User = Depends(clinical), db: Session = Depends(get_db)):
    return get_owned(db, Visit, visit_id, user.clinic_id)


@router.get("/visits/{visit_id}/prescription.pdf")
def visit_pdf(visit_id: int, user: User = Depends(require_roles(*ALL_STAFF)), db: Session = Depends(get_db)):
    """Front desk can print the prescription to hand to the patient."""
    visit = get_owned(db, Visit, visit_id, user.clinic_id)
    data = prescription_pdf(user.clinic, visit)
    name = f"prescription-{visit.patient.mrn}-{visit.created_at:%Y%m%d}.pdf"
    return Response(
        data, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}"'}
    )


@router.get("/medicines/suggest", response_model=list[str])
def suggest_medicines(q: str = "", user: User = Depends(clinical), db: Session = Depends(get_db)):
    """Medicines this clinic has prescribed before, for autocomplete."""
    query = (
        select(PrescriptionItem.medicine)
        .join(Visit, Visit.id == PrescriptionItem.visit_id)
        .where(Visit.clinic_id == user.clinic_id)
        .distinct()
        .order_by(PrescriptionItem.medicine)
        .limit(15)
    )
    if q:
        query = query.where(PrescriptionItem.medicine.ilike(f"{q[:50]}%"))
    return db.scalars(query).all()
