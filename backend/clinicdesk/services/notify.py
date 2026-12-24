"""Appointment emails: confirmation, reminder and cancellation.

The console backend logs emails instead of sending them, so the app works without an SMTP account.
Every attempt is recorded in the notifications table, which the app shows as a delivery log.
"""

import logging
import smtplib
from email.message import EmailMessage

from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..models import Appointment, Clinic, Notification
from .scheduling import clinic_tz

log = logging.getLogger("clinicdesk.email")


def send_email(settings: Settings, to: str, subject: str, body: str) -> None:
    if settings.email_backend == "smtp":
        msg = EmailMessage()
        msg["From"] = settings.smtp_from
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(msg)
    else:
        log.info("email to=%s subject=%s\n%s", to, subject, body)


def _compose(clinic: Clinic, appointment: Appointment, kind: str, settings: Settings) -> tuple[str, str]:
    when = appointment.start_at.astimezone(clinic_tz(clinic)).strftime("%A %d %B %Y at %I:%M %p")
    link = f"{settings.public_app_url.rstrip('/')}/appointment/{appointment.manage_code}"
    doctor = appointment.doctor.full_name
    name = appointment.patient.full_name
    if kind == "confirmation":
        subject = f"Appointment confirmed - {clinic.name}"
        token = appointment.token_number
        lead = f"Your appointment with {doctor} is booked for {when}. Your token number is {token}."
    elif kind == "reminder":
        subject = f"Reminder: appointment {when.split(' at ')[0]} - {clinic.name}"
        token = appointment.token_number
        lead = f"This is a reminder of your appointment with {doctor} on {when} (token {token})."
    else:
        subject = f"Appointment cancelled - {clinic.name}"
        lead = f"Your appointment with {doctor} on {when} has been cancelled."
    body = (
        f"Hello {name},\n\n{lead}\n\n"
        f"View or cancel your appointment: {link}\n\n"
        f"{clinic.name}\n{clinic.address} {clinic.city}\n{clinic.phone}\n"
    )
    return subject, body


def notify_appointment(
    db: Session, clinic: Clinic, appointment: Appointment, kind: str, settings: Settings | None = None
) -> Notification:
    settings = settings or get_settings()
    recipient = appointment.patient.email
    subject, body = _compose(clinic, appointment, kind, settings)
    notification = Notification(
        clinic_id=clinic.id,
        appointment_id=appointment.id,
        kind=kind,
        recipient=recipient or "-",
        subject=subject,
        status="skipped",
    )
    if not recipient:
        notification.error = "patient has no email address"
    else:
        try:
            send_email(settings, recipient, subject, body)
            notification.status = "sent"
        except (OSError, smtplib.SMTPException) as exc:
            notification.status = "failed"
            notification.error = str(exc)[:255]
            log.warning("email to %s failed: %s", recipient, exc)
    db.add(notification)
    return notification
