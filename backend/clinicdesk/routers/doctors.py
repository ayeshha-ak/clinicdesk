from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import audit, get_owned
from ..models import Availability, Doctor, Role, TimeOff, User
from ..schemas import AvailabilityIn, DoctorIn, DoctorOut, SlotsOut, TimeOffIn
from ..security import ALL_STAFF, require_roles
from ..services.scheduling import available_slots

router = APIRouter(prefix="/api/doctors", tags=["doctors"])
staff = require_roles(*ALL_STAFF)
owner_only = require_roles(Role.OWNER)


def _check_linked_user(db: Session, clinic_id: int, user_id: int | None, doctor_id: int | None = None):
    if user_id is None:
        return
    linked = get_owned(db, User, user_id, clinic_id)
    if linked.role != Role.DOCTOR:
        raise HTTPException(422, "only a user with the doctor role can be linked")
    other = db.scalar(select(Doctor.id).where(Doctor.user_id == user_id))
    if other and other != doctor_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "that user is already linked to another doctor")


def _can_edit_schedule(user: User, doctor: Doctor) -> None:
    if user.role == Role.OWNER or (user.role == Role.DOCTOR and doctor.user_id == user.id):
        return
    raise HTTPException(status.HTTP_403_FORBIDDEN, "only the owner or this doctor can change the schedule")


@router.get("", response_model=list[DoctorOut])
def list_doctors(include_inactive: bool = False, user: User = Depends(staff), db: Session = Depends(get_db)):
    query = select(Doctor).where(Doctor.clinic_id == user.clinic_id).order_by(Doctor.full_name)
    if not include_inactive:
        query = query.where(Doctor.is_active.is_(True))
    return db.scalars(query).all()


@router.post("", response_model=DoctorOut, status_code=201)
def create_doctor(
    data: DoctorIn, request: Request, user: User = Depends(owner_only), db: Session = Depends(get_db)
):
    _check_linked_user(db, user.clinic_id, data.user_id)
    doctor = Doctor(clinic_id=user.clinic_id, **data.model_dump())
    db.add(doctor)
    db.flush()
    audit(db, user, user.clinic_id, "doctor.created", "doctor", doctor.id, request=request)
    db.commit()
    return doctor


@router.get("/{doctor_id}", response_model=DoctorOut)
def get_doctor(doctor_id: int, user: User = Depends(staff), db: Session = Depends(get_db)):
    return get_owned(db, Doctor, doctor_id, user.clinic_id)


@router.put("/{doctor_id}", response_model=DoctorOut)
def update_doctor(
    doctor_id: int,
    data: DoctorIn,
    request: Request,
    user: User = Depends(owner_only),
    db: Session = Depends(get_db),
):
    doctor = get_owned(db, Doctor, doctor_id, user.clinic_id)
    _check_linked_user(db, user.clinic_id, data.user_id, doctor.id)
    for key, value in data.model_dump().items():
        setattr(doctor, key, value)
    audit(db, user, user.clinic_id, "doctor.updated", "doctor", doctor.id, request=request)
    db.commit()
    return doctor


@router.put("/{doctor_id}/availability", response_model=DoctorOut)
def set_availability(
    doctor_id: int,
    windows: list[AvailabilityIn],
    request: Request,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    """Replace the weekly schedule. Overlapping windows on the same day are rejected."""
    doctor = get_owned(db, Doctor, doctor_id, user.clinic_id)
    _can_edit_schedule(user, doctor)
    ordered = sorted(windows, key=lambda w: (w.weekday, w.start_time))
    for a, b in zip(ordered, ordered[1:], strict=False):
        if a.weekday == b.weekday and b.start_time < a.end_time:
            raise HTTPException(422, "working hours overlap on the same day")
    doctor.availability = [Availability(**w.model_dump()) for w in ordered]
    audit(
        db,
        user,
        user.clinic_id,
        "doctor.schedule_updated",
        "doctor",
        doctor.id,
        {"windows": len(ordered)},
        request,
    )
    db.commit()
    db.refresh(doctor)
    return doctor


@router.post("/{doctor_id}/time-off", response_model=DoctorOut, status_code=201)
def add_time_off(
    doctor_id: int,
    data: TimeOffIn,
    request: Request,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
):
    doctor = get_owned(db, Doctor, doctor_id, user.clinic_id)
    _can_edit_schedule(user, doctor)
    doctor.time_off.append(TimeOff(**data.model_dump()))
    audit(db, user, user.clinic_id, "doctor.time_off_added", "doctor", doctor.id, request=request)
    db.commit()
    db.refresh(doctor)
    return doctor


@router.delete("/{doctor_id}/time-off/{time_off_id}", response_model=DoctorOut)
def delete_time_off(
    doctor_id: int, time_off_id: int, user: User = Depends(staff), db: Session = Depends(get_db)
):
    doctor = get_owned(db, Doctor, doctor_id, user.clinic_id)
    _can_edit_schedule(user, doctor)
    entry = next((t for t in doctor.time_off if t.id == time_off_id), None)
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "time off not found")
    doctor.time_off.remove(entry)
    db.commit()
    db.refresh(doctor)
    return doctor


@router.get("/{doctor_id}/slots", response_model=SlotsOut)
def doctor_slots(doctor_id: int, day: date, user: User = Depends(staff), db: Session = Depends(get_db)):
    doctor = get_owned(db, Doctor, doctor_id, user.clinic_id)
    return SlotsOut(
        date=day, timezone=user.clinic.timezone, slots=available_slots(db, user.clinic, doctor, day)
    )
