from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..db import utcnow
from ..models import Appointment, Clinic, Invoice, InvoiceItem, InvoiceStatus, Payment


def next_invoice_number(db: Session, clinic: Clinic) -> str:
    seq = db.execute(
        update(Clinic)
        .where(Clinic.id == clinic.id)
        .values(invoice_seq=Clinic.invoice_seq + 1)
        .returning(Clinic.invoice_seq)
    ).scalar_one()
    return f"INV-{utcnow().year}-{seq:05d}"


def create_invoice(
    db: Session,
    clinic: Clinic,
    patient_id: int,
    items: list[tuple[str, int, Decimal]],
    discount: Decimal = Decimal("0"),
    notes: str = "",
    appointment_id: int | None = None,
) -> Invoice:
    invoice = Invoice(
        clinic_id=clinic.id,
        number=next_invoice_number(db, clinic),
        patient_id=patient_id,
        appointment_id=appointment_id,
        discount=discount,
        notes=notes,
        items=[InvoiceItem(description=d, quantity=q, unit_price=p) for d, q, p in items],
    )
    if invoice.total == 0:
        invoice.status = InvoiceStatus.PAID
    db.add(invoice)
    db.flush()
    return invoice


def ensure_consultation_invoice(db: Session, clinic: Clinic, appointment: Appointment) -> Invoice:
    """Bill the consultation fee once per completed appointment."""
    existing = db.scalar(select(Invoice).where(Invoice.appointment_id == appointment.id))
    if existing:
        return existing
    doctor = appointment.doctor
    return create_invoice(
        db,
        clinic,
        appointment.patient_id,
        [(f"Consultation - {doctor.full_name}", 1, doctor.consultation_fee)],
        appointment_id=appointment.id,
    )


def refresh_status(invoice: Invoice) -> None:
    if invoice.status == InvoiceStatus.VOID:
        return
    if invoice.paid >= invoice.total:
        invoice.status = InvoiceStatus.PAID
    elif invoice.paid > 0:
        invoice.status = InvoiceStatus.PARTIAL
    else:
        invoice.status = InvoiceStatus.UNPAID


def record_payment(
    db: Session, invoice: Invoice, amount: Decimal, method: str, reference: str, user_id: int | None
) -> Payment:
    if invoice.status == InvoiceStatus.VOID:
        raise HTTPException(status.HTTP_409_CONFLICT, "this invoice is void")
    if amount > invoice.balance:
        raise HTTPException(422, f"amount is more than the balance due ({invoice.balance})")
    payment = Payment(amount=amount, method=method, reference=reference, received_by_id=user_id)
    invoice.payments.append(payment)
    db.flush()
    refresh_status(invoice)
    return payment


def void_invoice(invoice: Invoice) -> None:
    if invoice.payments:
        raise HTTPException(status.HTTP_409_CONFLICT, "an invoice with payments can't be voided")
    invoice.status = InvoiceStatus.VOID
