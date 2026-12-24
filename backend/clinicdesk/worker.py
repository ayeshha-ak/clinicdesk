"""Background worker that emails appointment reminders.

Run it next to the API:  python -m clinicdesk.worker
Each clinic chooses how many hours ahead reminders go out (default 24). A reminder is sent once per
appointment; the notifications table is the record of what was sent.
"""

import logging
import signal
import time
from datetime import datetime, timedelta

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from .db import SessionLocal, utcnow
from .models import Appointment, Clinic, Notification
from .services.notify import notify_appointment
from .services.scheduling import UPCOMING

log = logging.getLogger("clinicdesk.worker")
INTERVAL_SECONDS = 60


def send_due_reminders(db: Session, now: datetime | None = None) -> int:
    now = now or utcnow()
    sent = 0
    for clinic in db.scalars(select(Clinic)):
        already = exists().where(
            Notification.appointment_id == Appointment.id, Notification.kind == "reminder"
        )
        due = db.scalars(
            select(Appointment).where(
                Appointment.clinic_id == clinic.id,
                Appointment.status.in_(UPCOMING),
                Appointment.start_at > now,
                Appointment.start_at <= now + timedelta(hours=clinic.reminder_hours),
                ~already,
            )
        ).all()
        for appointment in due:
            notify_appointment(db, clinic, appointment, "reminder")
            sent += 1
        db.commit()
    return sent


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    running = True

    def stop(*_):
        nonlocal running
        running = False

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    log.info("reminder worker started, checking every %ss", INTERVAL_SECONDS)
    while running:
        try:
            with SessionLocal() as db:
                count = send_due_reminders(db)
            if count:
                log.info("processed %s reminders", count)
        except Exception:  # keep the worker alive; the next run retries
            log.exception("reminder run failed")
        for _ in range(INTERVAL_SECONDS):
            if not running:
                break
            time.sleep(1)


if __name__ == "__main__":
    main()
