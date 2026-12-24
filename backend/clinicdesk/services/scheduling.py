"""Slots, booking, token numbers and the appointment status workflow."""

import re
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import utcnow
from ..models import (
    Appointment,
    AppointmentSource,
    AppointmentStatus,
    Clinic,
    Doctor,
    Patient,
)

S = AppointmentStatus

# Which status can follow which. Anything else is rejected.
TRANSITIONS: dict[str, set[str]] = {
    S.BOOKED: {S.CONFIRMED, S.CHECKED_IN, S.CANCELLED, S.NO_SHOW},
    S.CONFIRMED: {S.CHECKED_IN, S.CANCELLED, S.NO_SHOW},
    S.CHECKED_IN: {S.IN_CONSULTATION, S.CANCELLED, S.NO_SHOW},
    S.IN_CONSULTATION: {S.COMPLETED},
    S.COMPLETED: set(),
    S.CANCELLED: set(),
    S.NO_SHOW: set(),
}
UPCOMING = (S.BOOKED, S.CONFIRMED)
WAITING = (S.BOOKED, S.CONFIRMED, S.CHECKED_IN)


def clinic_tz(clinic: Clinic) -> ZoneInfo:
    return ZoneInfo(clinic.timezone)


def local_today(clinic: Clinic, now: datetime | None = None) -> date:
    return (now or utcnow()).astimezone(clinic_tz(clinic)).date()


def local_day(clinic: Clinic, moment: datetime) -> date:
    return moment.astimezone(clinic_tz(clinic)).date()


def ensure_aware(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        raise HTTPException(422, "start_at must include a time zone offset")
    return moment.astimezone(UTC)


def on_leave(doctor: Doctor, day: date) -> bool:
    return any(t.start_date <= day <= t.end_date for t in doctor.time_off)


def available_slots(
    db: Session, clinic: Clinic, doctor: Doctor, day: date, now: datetime | None = None
) -> list[datetime]:
    """Free slot start times (UTC) for a doctor on a local date, excluding past and booked times."""
    now = now or utcnow()
    if not doctor.is_active or on_leave(doctor, day):
        return []
    tz = clinic_tz(clinic)
    step = timedelta(minutes=doctor.slot_minutes)
    taken = set(
        db.scalars(
            select(Appointment.start_at).where(
                Appointment.doctor_id == doctor.id,
                Appointment.day == day,
                Appointment.status != S.CANCELLED,
            )
        )
    )
    slots: list[datetime] = []
    for window in doctor.availability:
        if window.weekday != day.weekday():
            continue
        current = datetime.combine(day, window.start_time, tz)
        end = datetime.combine(day, window.end_time, tz)
        while current + step <= end:
            moment = current.astimezone(UTC)
            if moment > now and moment not in taken:
                slots.append(moment)
            current += step
    return sorted(set(slots))


def normalise_phone(phone: str) -> str:
    return re.sub(r"[^\d+]", "", phone)


def next_mrn(db: Session, clinic: Clinic) -> str:
    # A single atomic UPDATE ... RETURNING, so concurrent registrations never share a number.
    seq = db.execute(
        update(Clinic)
        .where(Clinic.id == clinic.id)
        .values(patient_seq=Clinic.patient_seq + 1)
        .returning(Clinic.patient_seq)
    ).scalar_one()
    return f"P-{seq:06d}"


def find_or_create_patient(
    db: Session, clinic: Clinic, full_name: str, phone: str, email: str | None
) -> tuple[Patient, bool]:
    """Patients are matched on phone + name, because families often share one phone number."""
    phone = normalise_phone(phone)
    existing = db.scalar(
        select(Patient).where(
            Patient.clinic_id == clinic.id,
            Patient.phone == phone,
            func.lower(Patient.full_name) == full_name.strip().lower(),
        )
    )
    if existing:
        if email and not existing.email:
            existing.email = email
        return existing, False
    patient = Patient(
        clinic_id=clinic.id,
        mrn=next_mrn(db, clinic),
        full_name=full_name.strip(),
        phone=phone,
        email=email or "",
    )
    db.add(patient)
    db.flush()
    return patient, True


def _next_token(db: Session, doctor_id: int, day: date) -> int:
    current = db.scalar(
        select(func.max(Appointment.token_number)).where(
            Appointment.doctor_id == doctor_id, Appointment.day == day
        )
    )
    return (current or 0) + 1


def book_appointment(
    db: Session,
    clinic: Clinic,
    doctor: Doctor,
    patient: Patient,
    start_at: datetime | None,
    *,
    source: AppointmentSource,
    reason: str = "",
    check_slot: bool = True,
    now: datetime | None = None,
) -> Appointment:
    """Create an appointment with the next token number for that doctor and day.

    Walk-ins (start_at=None) join today's queue immediately as checked in. Double booking is
    prevented by a unique index, so two people racing for one slot can't both win.
    """
    now = now or utcnow()
    if doctor.clinic_id != clinic.id or not doctor.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "doctor not found")
    walk_in = start_at is None
    start_at = now.replace(microsecond=0) if walk_in else ensure_aware(start_at)
    day = local_day(clinic, start_at)

    if check_slot and not walk_in:
        if day > local_today(clinic, now) + timedelta(days=clinic.booking_days_ahead):
            raise HTTPException(422, "that date is too far ahead")
        if start_at not in available_slots(db, clinic, doctor, day, now):
            raise HTTPException(status.HTTP_409_CONFLICT, "that time is no longer available")

    for _ in range(3):
        try:
            with db.begin_nested():
                appointment = Appointment(
                    clinic_id=clinic.id,
                    doctor_id=doctor.id,
                    patient_id=patient.id,
                    day=day,
                    start_at=start_at,
                    end_at=start_at + timedelta(minutes=doctor.slot_minutes),
                    token_number=_next_token(db, doctor.id, day),
                    status=S.CHECKED_IN if walk_in else S.BOOKED,
                    checked_in_at=now if walk_in else None,
                    source=source,
                    reason=reason,
                )
                db.add(appointment)
                db.flush()
            return appointment
        except IntegrityError as exc:
            if "slot" in str(exc.orig).lower() or "start_at" in str(exc.orig).lower():
                raise HTTPException(status.HTTP_409_CONFLICT, "that time was just booked") from None
            continue  # token collision with a concurrent booking: take the next number
    raise HTTPException(status.HTTP_409_CONFLICT, "could not assign a token, please retry")


def change_status(
    appointment: Appointment, new_status: AppointmentStatus, reason: str = "", now: datetime | None = None
) -> None:
    now = now or utcnow()
    if new_status not in TRANSITIONS[appointment.status]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"can't change an appointment from {appointment.status} to {new_status}",
        )
    appointment.status = new_status
    if new_status == S.CHECKED_IN:
        appointment.checked_in_at = now
    elif new_status == S.IN_CONSULTATION:
        appointment.started_at = now
    elif new_status == S.COMPLETED:
        appointment.completed_at = now
    elif new_status == S.CANCELLED:
        appointment.cancel_reason = reason[:255]


def reschedule(
    db: Session, clinic: Clinic, appointment: Appointment, start_at: datetime, now: datetime | None = None
) -> None:
    if appointment.status not in UPCOMING:
        raise HTTPException(status.HTTP_409_CONFLICT, "only upcoming appointments can be rescheduled")
    start_at = ensure_aware(start_at)
    day = local_day(clinic, start_at)
    if start_at not in available_slots(db, clinic, appointment.doctor, day, now):
        raise HTTPException(status.HTTP_409_CONFLICT, "that time is not available")
    if day != appointment.day:
        appointment.token_number = _next_token(db, appointment.doctor_id, day)
    appointment.day = day
    appointment.start_at = start_at
    appointment.end_at = start_at + timedelta(minutes=appointment.doctor.slot_minutes)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "that time was just booked") from None
