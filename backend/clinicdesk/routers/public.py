"""Routes patients use without an account: the booking page, their appointment link and the queue screen.

These never expose patient names or contact details except to the holder of the private manage link.
"""

from datetime import date, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import SessionLocal, get_db, utcnow
from ..deps import audit, booking_limiter
from ..models import Appointment, AppointmentSource, AppointmentStatus, Clinic, Doctor
from ..schemas import (
    BookingConfirmationOut,
    ManagedAppointmentOut,
    PublicBookingIn,
    PublicClinicOut,
    PublicDoctorOut,
    PublicQueueDoctor,
    PublicQueueOut,
    SlotsOut,
)
from ..services.notify import notify_appointment
from ..services.scheduling import (
    UPCOMING,
    available_slots,
    book_appointment,
    change_status,
    find_or_create_patient,
    local_today,
)

router = APIRouter(prefix="/api/public", tags=["public"])
S = AppointmentStatus
CANCEL_CUTOFF = timedelta(hours=2)


def _clinic(db: Session, slug: str) -> Clinic:
    clinic = db.scalar(select(Clinic).where(Clinic.slug == slug))
    if clinic is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "clinic not found")
    return clinic


def _doctor(db: Session, clinic: Clinic, doctor_id: int) -> Doctor:
    doctor = db.get(Doctor, doctor_id)
    if doctor is None or doctor.clinic_id != clinic.id or not doctor.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "doctor not found")
    return doctor


def send_in_background(appointment_id: int, kind: str) -> None:
    """Runs after the response is sent, with its own database session."""
    with SessionLocal() as db:
        appointment = db.get(Appointment, appointment_id)
        if appointment is None:
            return
        clinic = db.get(Clinic, appointment.clinic_id)
        notify_appointment(db, clinic, appointment, kind)
        db.commit()


@router.get("/clinics/{slug}", response_model=PublicClinicOut)
def clinic_profile(slug: str, db: Session = Depends(get_db)):
    clinic = _clinic(db, slug)
    doctors = db.scalars(
        select(Doctor)
        .where(Doctor.clinic_id == clinic.id, Doctor.is_active.is_(True))
        .order_by(Doctor.full_name)
    )
    return PublicClinicOut(
        **{k: getattr(clinic, k) for k in PublicClinicOut.model_fields if k != "doctors"},
        doctors=[PublicDoctorOut.model_validate(d) for d in doctors],
    )


@router.get("/clinics/{slug}/doctors/{doctor_id}/slots", response_model=SlotsOut)
def public_slots(slug: str, doctor_id: int, day: date, db: Session = Depends(get_db)):
    clinic = _clinic(db, slug)
    doctor = _doctor(db, clinic, doctor_id)
    today = local_today(clinic)
    if not clinic.booking_enabled or day < today or day > today + timedelta(days=clinic.booking_days_ahead):
        return SlotsOut(date=day, timezone=clinic.timezone, slots=[])
    return SlotsOut(date=day, timezone=clinic.timezone, slots=available_slots(db, clinic, doctor, day))


@router.post(
    "/clinics/{slug}/appointments",
    response_model=BookingConfirmationOut,
    status_code=201,
    dependencies=[Depends(booking_limiter)],
)
def public_book(
    slug: str,
    data: PublicBookingIn,
    request: Request,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
):
    clinic = _clinic(db, slug)
    if not clinic.booking_enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "this clinic isn't taking online bookings right now")
    doctor = _doctor(db, clinic, data.doctor_id)
    patient, _ = find_or_create_patient(
        db, clinic, data.patient.full_name, data.patient.phone, data.patient.email
    )
    appointment = book_appointment(
        db, clinic, doctor, patient, data.start_at, source=AppointmentSource.ONLINE, reason=data.reason
    )
    audit(db, None, clinic.id, "appointment.booked_online", "appointment", appointment.id, request=request)
    db.commit()
    background.add_task(send_in_background, appointment.id, "confirmation")
    return BookingConfirmationOut(
        clinic_name=clinic.name,
        doctor_name=doctor.full_name,
        start_at=appointment.start_at,
        timezone=clinic.timezone,
        token_number=appointment.token_number,
        status=appointment.status,
        manage_code=appointment.manage_code,
        patient_name=patient.full_name,
    )


def _by_code(db: Session, code: str) -> Appointment:
    appointment = db.scalar(select(Appointment).where(Appointment.manage_code == code))
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "appointment not found")
    return appointment


def _managed(db: Session, appointment: Appointment) -> ManagedAppointmentOut:
    clinic = db.get(Clinic, appointment.clinic_id)
    return ManagedAppointmentOut(
        clinic_name=clinic.name,
        clinic_phone=clinic.phone,
        clinic_address=" ".join(x for x in (clinic.address, clinic.city) if x),
        doctor_name=appointment.doctor.full_name,
        start_at=appointment.start_at,
        timezone=clinic.timezone,
        token_number=appointment.token_number,
        status=appointment.status,
        manage_code=appointment.manage_code,
        patient_name=appointment.patient.full_name,
        can_cancel=appointment.status in UPCOMING and appointment.start_at - utcnow() > CANCEL_CUTOFF,
    )


@router.get("/appointments/{code}", response_model=ManagedAppointmentOut)
def view_appointment(code: str, db: Session = Depends(get_db)):
    return _managed(db, _by_code(db, code))


@router.post("/appointments/{code}/cancel", response_model=ManagedAppointmentOut)
def cancel_appointment(
    code: str, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)
):
    appointment = _by_code(db, code)
    if not _managed(db, appointment).can_cancel:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "this appointment can no longer be cancelled online; please call the clinic",
        )
    change_status(appointment, S.CANCELLED, "cancelled by patient")
    audit(
        db,
        None,
        appointment.clinic_id,
        "appointment.cancelled_by_patient",
        "appointment",
        appointment.id,
        request=request,
    )
    db.commit()
    background.add_task(send_in_background, appointment.id, "cancellation")
    return _managed(db, appointment)


@router.get("/clinics/{slug}/queue", response_model=PublicQueueOut)
def public_queue(slug: str, db: Session = Depends(get_db)):
    """The waiting-room screen: token numbers only, no names."""
    clinic = _clinic(db, slug)
    today = local_today(clinic)
    doctors = db.scalars(
        select(Doctor)
        .where(Doctor.clinic_id == clinic.id, Doctor.is_active.is_(True))
        .order_by(Doctor.full_name)
    ).all()
    rows = db.scalars(
        select(Appointment)
        .where(Appointment.clinic_id == clinic.id, Appointment.day == today)
        .order_by(Appointment.token_number)
    ).all()
    out = []
    for doctor in doctors:
        mine = [a for a in rows if a.doctor_id == doctor.id]
        if not mine:
            continue
        serving = [a.token_number for a in mine if a.status == S.IN_CONSULTATION]
        out.append(
            PublicQueueDoctor(
                doctor_name=doctor.full_name,
                specialty=doctor.specialty,
                now_serving=serving[-1] if serving else None,
                waiting=[a.token_number for a in mine if a.status == S.CHECKED_IN],
                completed_count=sum(a.status == S.COMPLETED for a in mine),
            )
        )
    return PublicQueueOut(clinic_name=clinic.name, date=today, doctors=out)
