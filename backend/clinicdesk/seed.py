"""Fill the database with a demo clinic so every screen has something to show.

    python -m clinicdesk.seed            # create the demo clinic if it doesn't exist
    python -m clinicdesk.seed --reset    # delete and recreate it

All people and the clinic are fictional. Demo logins (password: demo12345):
    owner@example.com, reception@example.com, dr.sana@example.com
"""

import argparse
import random
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import Base, SessionLocal, engine, utcnow
from .models import (
    Appointment,
    AppointmentSource,
    AppointmentStatus,
    Availability,
    Clinic,
    Doctor,
    PaymentMethod,
    PrescriptionItem,
    Role,
    User,
    Visit,
)
from .security import hash_password
from .services.billing import ensure_consultation_invoice, record_payment
from .services.scheduling import (
    available_slots,
    book_appointment,
    clinic_tz,
    find_or_create_patient,
    local_today,
)

DEMO_SLUG = "green-valley"
PASSWORD = "demo12345"
S = AppointmentStatus

FIRST = [
    "Ali",
    "Fatima",
    "Hamza",
    "Ayesha",
    "Bilal",
    "Zainab",
    "Usman",
    "Maryam",
    "Hassan",
    "Hira",
    "Omar",
    "Sara",
    "Ahmed",
    "Noor",
    "Imran",
    "Amna",
    "Faisal",
    "Mahnoor",
    "Saad",
    "Iqra",
    "Kamran",
    "Rabia",
]
LAST = [
    "Khan",
    "Ahmed",
    "Malik",
    "Hussain",
    "Raza",
    "Qureshi",
    "Siddiqui",
    "Butt",
    "Chaudhry",
    "Sheikh",
    "Mirza",
]
COMPLAINTS = [
    (
        "Fever and sore throat for 3 days",
        "Acute pharyngitis",
        [
            ("Paracetamol 500mg", "1 tablet", "Three times a day", "5 days", "After meals"),
            ("Azithromycin 250mg", "1 capsule", "Once a day", "5 days", "Before breakfast"),
        ],
    ),
    (
        "Seasonal sneezing and itchy eyes",
        "Allergic rhinitis",
        [("Cetirizine 10mg", "1 tablet", "At night", "10 days", "")],
    ),
    (
        "Follow-up for blood pressure",
        "Essential hypertension, controlled",
        [("Amlodipine 5mg", "1 tablet", "Once a day", "30 days", "Same time each day")],
    ),
    (
        "Upper abdominal pain after meals",
        "Gastritis",
        [("Omeprazole 20mg", "1 capsule", "Before breakfast", "14 days", "Avoid spicy food")],
    ),
    (
        "Child with cough and runny nose",
        "Viral upper respiratory infection",
        [
            ("Paracetamol syrup", "5 ml", "Every 6 hours if fever", "3 days", ""),
            ("Saline nasal drops", "2 drops", "Three times a day", "5 days", ""),
        ],
    ),
    ("Routine check-up", "Healthy, no acute complaint", []),
]


def _reset(db: Session) -> None:
    clinic = db.scalar(select(Clinic).where(Clinic.slug == DEMO_SLUG))
    if clinic:
        db.delete(clinic)
        db.commit()


def seed(db: Session, now: datetime | None = None) -> Clinic:
    rng = random.Random(42)
    now = now or utcnow()
    clinic = Clinic(
        name="Green Valley Family Clinic",
        slug=DEMO_SLUG,
        phone="+92 51 0000000",
        email="hello@example.com",
        address="Street 1, Sector F (demo address)",
        city="Islamabad",
        timezone="Asia/Karachi",
        currency="PKR",
    )
    db.add(clinic)
    db.flush()
    pw = hash_password(PASSWORD)
    owner = User(
        clinic_id=clinic.id,
        email="owner@example.com",
        full_name="Dr. Imran Qureshi",
        role=Role.OWNER,
        password_hash=pw,
    )
    reception = User(
        clinic_id=clinic.id,
        email="reception@example.com",
        full_name="Hina Saeed",
        role=Role.RECEPTIONIST,
        password_hash=pw,
    )
    sana_user = User(
        clinic_id=clinic.id,
        email="dr.sana@example.com",
        full_name="Dr. Sana Malik",
        role=Role.DOCTOR,
        password_hash=pw,
    )
    db.add_all([owner, reception, sana_user])
    db.flush()

    specs = [
        (
            "Dr. Imran Qureshi",
            "General Physician",
            "MBBS, FCPS (Medicine)",
            Decimal("1500"),
            "#0f766e",
            owner,
        ),
        (
            "Dr. Sana Malik",
            "Paediatrician",
            "MBBS, FCPS (Paediatrics)",
            Decimal("2000"),
            "#7c3aed",
            sana_user,
        ),
        ("Dr. Faisal Raza", "Dermatologist", "MBBS, MCPS (Dermatology)", Decimal("2500"), "#d97706", None),
    ]
    doctors = []
    for name, specialty, quals, fee, color, user in specs:
        doctor = Doctor(
            clinic_id=clinic.id,
            full_name=name,
            specialty=specialty,
            qualifications=quals,
            consultation_fee=fee,
            slot_minutes=15,
            color=color,
            user_id=user.id if user else None,
            bio=f"{specialty} at Green Valley Family Clinic.",
        )
        for weekday in range(6):  # Monday to Saturday
            doctor.availability.append(Availability(weekday=weekday, start_time=time(9), end_time=time(13)))
            doctor.availability.append(Availability(weekday=weekday, start_time=time(17), end_time=time(21)))
        db.add(doctor)
        doctors.append(doctor)
    db.flush()

    patients = []
    for i in range(48):
        first, last = rng.choice(FIRST), rng.choice(LAST)
        phone = f"+92300{1000000 + i * 7919:07d}"
        email = f"{first.lower()}.{last.lower()}{i}@example.com" if i % 3 else ""
        patient, _ = find_or_create_patient(db, clinic, f"{first} {last}", phone, email)
        patient.gender = rng.choice(["male", "female"])
        patient.blood_group = rng.choice(["A+", "B+", "O+", "AB+", "O-", ""])
        patient.created_at = now - timedelta(days=rng.randint(0, 60))
        if i % 9 == 0:
            patient.allergies = "Penicillin"
        patients.append(patient)
    db.flush()

    tz = clinic_tz(clinic)
    today = local_today(clinic, now)

    def finish(appointment: Appointment, doctor: Doctor, start: datetime, pay: bool) -> None:
        complaint, diagnosis, meds = rng.choice(COMPLAINTS)
        appointment.status = S.COMPLETED
        appointment.checked_in_at = start - timedelta(minutes=rng.randint(5, 25))
        appointment.started_at = start + timedelta(minutes=rng.randint(0, 20))
        appointment.completed_at = appointment.started_at + timedelta(minutes=12)
        visit = Visit(
            appointment_id=appointment.id,
            clinic_id=clinic.id,
            patient_id=appointment.patient_id,
            doctor_id=doctor.id,
            chief_complaint=complaint,
            diagnosis=diagnosis,
            vitals={
                "blood_pressure": f"{rng.randint(110, 140)}/{rng.randint(70, 90)}",
                "pulse": rng.randint(64, 96),
                "temperature_c": round(rng.uniform(36.5, 38.6), 1),
                "weight_kg": rng.randint(18, 90),
                "spo2": rng.randint(95, 99),
            },
            created_at=appointment.started_at,
            items=[
                PrescriptionItem(position=i, medicine=m, dosage=d, frequency=f, duration=du, instructions=ins)
                for i, (m, d, f, du, ins) in enumerate(meds)
            ],
        )
        db.add(visit)
        db.flush()
        invoice = ensure_consultation_invoice(db, clinic, appointment)
        invoice.created_at = appointment.completed_at
        if pay:
            payment = record_payment(
                db, invoice, invoice.total, rng.choice(list(PaymentMethod)), "", reception.id
            )
            payment.paid_at = appointment.completed_at

    # Past 30 days of history.
    for offset in range(30, 0, -1):
        day = today - timedelta(days=offset)
        if day.weekday() == 6:
            continue
        for doctor in doctors:
            for _ in range(rng.randint(3, 7)):
                hour = rng.choice([9, 10, 11, 12, 17, 18, 19, 20])
                start = datetime.combine(day, time(hour, rng.choice([0, 15, 30, 45])), tz).astimezone(UTC)
                if db.scalar(
                    select(Appointment.id).where(
                        Appointment.doctor_id == doctor.id, Appointment.start_at == start
                    )
                ):
                    continue
                appt = book_appointment(
                    db,
                    clinic,
                    doctor,
                    rng.choice(patients),
                    start,
                    source=rng.choice(list(AppointmentSource)),
                    check_slot=False,
                    now=now,
                )
                appt.created_at = start - timedelta(days=rng.randint(0, 3))
                roll = rng.random()
                if roll < 0.08:
                    appt.status = S.NO_SHOW
                elif roll < 0.14:
                    appt.status, appt.cancel_reason = S.CANCELLED, "Patient couldn't make it"
                else:
                    finish(appt, doctor, start, pay=rng.random() > 0.07)

    # Today: a live queue in different states.
    if today.weekday() != 6:
        for d_index, doctor in enumerate(doctors):
            day_start = datetime.combine(today, time(9), tz).astimezone(UTC)
            for i in range(6):
                start = day_start + timedelta(minutes=15 * (i + d_index))
                appt = book_appointment(
                    db,
                    clinic,
                    doctor,
                    patients[(i * 5 + d_index) % len(patients)],
                    start,
                    source=AppointmentSource.ONLINE if i % 2 else AppointmentSource.STAFF,
                    check_slot=False,
                    now=now,
                )
                if i < 2:
                    finish(appt, doctor, start, pay=True)
                elif i == 2:
                    appt.status, appt.checked_in_at, appt.started_at = (
                        S.IN_CONSULTATION,
                        now - timedelta(minutes=20),
                        now - timedelta(minutes=4),
                    )
                elif i < 5:
                    appt.status, appt.checked_in_at = S.CHECKED_IN, now - timedelta(minutes=10 - i)
                else:
                    appt.status = S.CONFIRMED

    # Upcoming bookings in real free slots.
    for offset in range(1, 8):
        day = today + timedelta(days=offset)
        for doctor in doctors:
            slots = available_slots(db, clinic, doctor, day, now)
            for start in rng.sample(slots, min(len(slots), rng.randint(2, 5))):
                book_appointment(
                    db,
                    clinic,
                    doctor,
                    rng.choice(patients),
                    start,
                    source=rng.choice([AppointmentSource.ONLINE, AppointmentSource.STAFF]),
                    check_slot=False,
                    now=now,
                )
    db.commit()
    return clinic


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--reset", action="store_true", help="delete the demo clinic first")
    parser.add_argument(
        "--create-tables", action="store_true", help="create tables without Alembic (SQLite demo)"
    )
    args = parser.parse_args()
    if args.create_tables:
        Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if args.reset:
            _reset(db)
        if db.scalar(select(Clinic.id).where(Clinic.slug == DEMO_SLUG)):
            print("Demo clinic already exists. Use --reset to recreate it.")
            return
        clinic = seed(db)
        print(f"Created demo clinic '{clinic.name}'. Sign in as owner@example.com / {PASSWORD}")


if __name__ == "__main__":
    main()
