import csv
import io

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import audit, get_owned
from ..models import Invoice, Patient, User, Visit
from ..schemas import InvoiceOut, Page, PatientIn, PatientOut, PatientUpdate
from ..security import ALL_STAFF, FRONT_DESK, require_roles
from ..services.scheduling import next_mrn, normalise_phone

router = APIRouter(prefix="/api/patients", tags=["patients"])
staff = require_roles(*ALL_STAFF)


def _search(query, q: str | None):
    if not q:
        return query
    like = f"%{q.strip().lower()}%"
    return query.where(
        or_(
            func.lower(Patient.full_name).like(like),
            Patient.phone.like(f"%{normalise_phone(q) or q}%"),
            func.lower(Patient.mrn).like(like),
        )
    )


@router.get("", response_model=Page[PatientOut])
def list_patients(
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    query = _search(select(Patient).where(Patient.clinic_id == user.clinic_id), q)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.order_by(Patient.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    )
    return Page[PatientOut](items=list(rows), total=total, page=page, page_size=page_size)


@router.post("", response_model=PatientOut, status_code=201)
def create_patient(
    data: PatientIn, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)
):
    values = data.model_dump()
    values["email"] = values["email"] or ""
    patient = Patient(clinic_id=user.clinic_id, mrn=next_mrn(db, user.clinic), **values)
    db.add(patient)
    db.flush()
    audit(db, user, user.clinic_id, "patient.created", "patient", patient.id, request=request)
    db.commit()
    return patient


@router.get("/export.csv")
def export_patients(
    request: Request, user: User = Depends(require_roles(*FRONT_DESK)), db: Session = Depends(get_db)
):
    """Contact list for the clinic's own records. Clinical notes are never included."""
    rows = db.scalars(select(Patient).where(Patient.clinic_id == user.clinic_id).order_by(Patient.mrn))
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["MRN", "Name", "Phone", "Email", "Gender", "Date of birth", "Blood group", "Registered"])
    for p in rows:
        writer.writerow(
            [
                p.mrn,
                p.full_name,
                p.phone,
                p.email,
                p.gender,
                p.date_of_birth or "",
                p.blood_group,
                p.created_at.date(),
            ]
        )
    audit(db, user, user.clinic_id, "patient.exported", "patient", request=request)
    db.commit()
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="patients.csv"'},
    )


@router.get("/{patient_id}", response_model=PatientOut)
def get_patient(patient_id: int, user: User = Depends(staff), db: Session = Depends(get_db)):
    return get_owned(db, Patient, patient_id, user.clinic_id)


@router.patch("/{patient_id}", response_model=PatientOut)
def update_patient(
    patient_id: int,
    data: PatientUpdate,
    request: Request,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    patient = get_owned(db, Patient, patient_id, user.clinic_id)
    changes = data.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(patient, key, "" if value is None and key == "email" else value)
    audit(
        db,
        user,
        user.clinic_id,
        "patient.updated",
        "patient",
        patient.id,
        {"fields": sorted(changes)},
        request,
    )
    db.commit()
    return patient


@router.get("/{patient_id}/visits")
def patient_visits(
    patient_id: int, user: User = Depends(require_roles("owner", "doctor")), db: Session = Depends(get_db)
):
    """Clinical history. Reception staff can't read consultation notes."""
    get_owned(db, Patient, patient_id, user.clinic_id)
    visits = db.scalars(select(Visit).where(Visit.patient_id == patient_id).order_by(Visit.created_at.desc()))
    return [
        {
            "id": v.id,
            "appointment_id": v.appointment_id,
            "date": v.created_at,
            "doctor": v.doctor.full_name,
            "chief_complaint": v.chief_complaint,
            "diagnosis": v.diagnosis,
            "medicines": [i.medicine for i in v.items],
            "follow_up_date": v.follow_up_date,
        }
        for v in visits
    ]


@router.get("/{patient_id}/invoices", response_model=list[InvoiceOut])
def patient_invoices(
    patient_id: int, user: User = Depends(require_roles(*FRONT_DESK)), db: Session = Depends(get_db)
):
    get_owned(db, Patient, patient_id, user.clinic_id)
    return db.scalars(
        select(Invoice).where(Invoice.patient_id == patient_id).order_by(Invoice.created_at.desc())
    ).all()
