"""Dashboard and reports. Aggregation is done in Python over one date range, so it behaves the
same on PostgreSQL and SQLite and stays easy to read; ranges are capped at a year."""

from collections import Counter, defaultdict
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from ..db import get_db
from ..models import Appointment, AppointmentStatus, Doctor, Invoice, Patient, Payment, Role, User
from ..security import ALL_STAFF, require_roles
from ..services.scheduling import clinic_tz, local_today

router = APIRouter(prefix="/api", tags=["reports"])
S = AppointmentStatus


def _utc_bounds(tz, start: date, end: date) -> tuple[datetime, datetime]:
    return (
        datetime.combine(start, time.min, tz).astimezone(UTC),
        datetime.combine(end + timedelta(days=1), time.min, tz).astimezone(UTC),
    )


def _payments(db: Session, clinic_id: int, lo: datetime, hi: datetime) -> list[Payment]:
    return db.scalars(
        select(Payment)
        .join(Invoice, Invoice.id == Payment.invoice_id)
        .where(Invoice.clinic_id == clinic_id, Payment.paid_at >= lo, Payment.paid_at < hi)
    ).all()


@router.get("/dashboard")
def dashboard(user: User = Depends(require_roles(*ALL_STAFF)), db: Session = Depends(get_db)):
    clinic = user.clinic
    tz = clinic_tz(clinic)
    today = local_today(clinic)
    start = today - timedelta(days=13)
    appts = (
        db.scalars(
            select(Appointment)
            .where(
                Appointment.clinic_id == clinic.id,
                Appointment.day >= start,
                Appointment.day <= today + timedelta(days=7),
            )
            .options(joinedload(Appointment.patient), joinedload(Appointment.doctor))
        )
        .unique()
        .all()
    )
    todays = [a for a in appts if a.day == today]
    counts = Counter(a.status for a in todays)

    days = [start + timedelta(days=i) for i in range(14)]
    per_day = {d: {"date": d, "appointments": 0, "completed": 0, "revenue": 0.0} for d in days}
    for a in appts:
        if a.day in per_day:
            per_day[a.day]["appointments"] += 1
            per_day[a.day]["completed"] += a.status == S.COMPLETED

    show_money = user.role in (Role.OWNER, Role.RECEPTIONIST)
    revenue_today = revenue_month = Decimal("0")
    if show_money:
        month_start = today.replace(day=1)
        lo, hi = _utc_bounds(tz, min(month_start, start), today)
        for p in _payments(db, clinic.id, lo, hi):
            d = p.paid_at.astimezone(tz).date()
            if d in per_day:
                per_day[d]["revenue"] += float(p.amount)
            if d >= month_start:
                revenue_month += p.amount
            if d == today:
                revenue_today += p.amount
    month_start_utc = datetime.combine(today.replace(day=1), time.min, tz).astimezone(UTC)
    upcoming = sorted(
        (a for a in todays if a.status in (S.BOOKED, S.CONFIRMED, S.CHECKED_IN)), key=lambda a: a.start_at
    )[:8]
    return {
        "date": today,
        "today": {
            "total": len([a for a in todays if a.status != S.CANCELLED]),
            "waiting": counts[S.CHECKED_IN],
            "in_consultation": counts[S.IN_CONSULTATION],
            "completed": counts[S.COMPLETED],
            "no_show": counts[S.NO_SHOW],
            "cancelled": counts[S.CANCELLED],
            "booked": counts[S.BOOKED] + counts[S.CONFIRMED],
        },
        "next_7_days": len(
            [a for a in appts if today < a.day <= today + timedelta(days=7) and a.status != S.CANCELLED]
        ),
        "patients_total": db.scalar(select(func.count(Patient.id)).where(Patient.clinic_id == clinic.id)),
        "patients_new_this_month": db.scalar(
            select(func.count(Patient.id)).where(
                Patient.clinic_id == clinic.id, Patient.created_at >= month_start_utc
            )
        ),
        "revenue_today": float(revenue_today) if show_money else None,
        "revenue_month": float(revenue_month) if show_money else None,
        "unpaid_invoices": db.scalar(
            select(func.count(Invoice.id)).where(
                Invoice.clinic_id == clinic.id, Invoice.status.in_(["unpaid", "partial"])
            )
        )
        if show_money
        else None,
        "chart": list(per_day.values()),
        "upcoming": [
            {
                "id": a.id,
                "start_at": a.start_at,
                "token_number": a.token_number,
                "status": a.status,
                "patient": a.patient.full_name,
                "doctor": a.doctor.full_name,
                "color": a.doctor.color,
            }
            for a in upcoming
        ],
    }


@router.get("/reports")
def reports(
    date_from: date,
    date_to: date,
    user: User = Depends(require_roles(Role.OWNER)),
    db: Session = Depends(get_db),
):
    if date_to < date_from or (date_to - date_from).days > 366:
        raise HTTPException(422, "choose a range of up to one year")
    clinic = user.clinic
    tz = clinic_tz(clinic)
    appts = db.scalars(
        select(Appointment).where(
            Appointment.clinic_id == clinic.id, Appointment.day >= date_from, Appointment.day <= date_to
        )
    ).all()
    lo, hi = _utc_bounds(tz, date_from, date_to)
    payments = _payments(db, clinic.id, lo, hi)
    doctors = {d.id: d for d in db.scalars(select(Doctor).where(Doctor.clinic_id == clinic.id))}
    invoice_by_appt = dict(
        db.execute(
            select(Invoice.appointment_id, Invoice.id).where(
                Invoice.clinic_id == clinic.id, Invoice.appointment_id.in_([a.id for a in appts])
            )
        ).all()
    )
    paid_by_invoice: dict[int, Decimal] = defaultdict(Decimal)
    for p in payments:
        paid_by_invoice[p.invoice_id] += p.amount

    by_status = Counter(a.status for a in appts)
    finished = by_status[S.COMPLETED] + by_status[S.NO_SHOW]
    by_doctor = []
    for doctor_id, doctor in doctors.items():
        mine = [a for a in appts if a.doctor_id == doctor_id]
        if not mine:
            continue
        revenue = sum(
            (paid_by_invoice.get(invoice_by_appt.get(a.id), Decimal("0")) for a in mine), Decimal("0")
        )
        by_doctor.append(
            {
                "doctor": doctor.full_name,
                "color": doctor.color,
                "appointments": len(mine),
                "completed": sum(a.status == S.COMPLETED for a in mine),
                "no_show": sum(a.status == S.NO_SHOW for a in mine),
                "consultation_revenue": float(revenue),
            }
        )
    revenue_by_day: dict[date, Decimal] = defaultdict(Decimal)
    by_method: dict[str, Decimal] = defaultdict(Decimal)
    for p in payments:
        revenue_by_day[p.paid_at.astimezone(tz).date()] += p.amount
        by_method[p.method] += p.amount
    waits = [
        (a.started_at - a.checked_in_at).total_seconds() / 60
        for a in appts
        if a.started_at and a.checked_in_at and a.started_at >= a.checked_in_at
    ]
    hours = Counter(a.start_at.astimezone(tz).hour for a in appts if a.status != S.CANCELLED)
    span = (date_to - date_from).days + 1
    return {
        "date_from": date_from,
        "date_to": date_to,
        "appointments": len(appts),
        "by_status": {s.value: by_status[s] for s in S},
        "by_source": dict(Counter(a.source for a in appts)),
        "no_show_rate": round(by_status[S.NO_SHOW] / finished, 3) if finished else 0,
        "average_wait_minutes": round(mean(waits), 1) if waits else None,
        "revenue_total": float(sum(by_method.values(), Decimal("0"))),
        "revenue_by_day": [
            {
                "date": date_from + timedelta(days=i),
                "revenue": float(revenue_by_day[date_from + timedelta(days=i)]),
            }
            for i in range(span)
        ],
        "revenue_by_method": {k: float(v) for k, v in by_method.items()},
        "by_doctor": sorted(by_doctor, key=lambda r: -r["appointments"]),
        "busiest_hours": [{"hour": h, "appointments": hours[h]} for h in sorted(hours)],
        "new_patients": db.scalar(
            select(func.count(Patient.id)).where(
                Patient.clinic_id == clinic.id, Patient.created_at >= lo, Patient.created_at < hi
            )
        ),
    }
