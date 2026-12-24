"""Tenant isolation, the reminder worker and the demo seed."""

from datetime import timedelta

from conftest import add_doctor, make_client, register
from test_queue_visits import status, walk_in

from clinicdesk.db import SessionLocal, utcnow
from clinicdesk.models import Appointment, Notification
from clinicdesk.seed import seed
from clinicdesk.worker import send_due_reminders


def test_one_clinic_cannot_reach_another_clinics_records(clinic):
    owner_a = clinic["client"]
    appt = walk_in(owner_a, clinic["doctor"]["id"])
    status(owner_a, appt["id"], "in_consultation")
    visit = owner_a.put(f"/api/appointments/{appt['id']}/visit", json={"diagnosis": "A only"}).json()
    invoice_id = status(owner_a, appt["id"], "completed").json()["invoice_id"]
    patient_id = appt["patient"]["id"]

    owner_b = make_client()
    register(owner_b, "other-clinic", "b@example.com")
    for path in (
        f"/api/patients/{patient_id}",
        f"/api/appointments/{appt['id']}",
        f"/api/visits/{visit['id']}",
        f"/api/visits/{visit['id']}/prescription.pdf",
        f"/api/invoices/{invoice_id}",
        f"/api/doctors/{clinic['doctor']['id']}",
    ):
        assert owner_b.get(path).status_code == 404, path
    assert owner_b.patch(f"/api/patients/{patient_id}", json={"notes": "x"}).status_code == 404
    assert (
        owner_b.post(f"/api/invoices/{invoice_id}/payments", json={"amount": 1, "method": "cash"}).status_code
        == 404
    )
    assert (
        owner_b.post(
            "/api/appointments",
            json={"doctor_id": clinic["doctor"]["id"], "walk_in": True, "patient_id": patient_id},
        ).status_code
        == 404
    )
    assert owner_b.get("/api/patients").json()["total"] == 0
    assert owner_b.get("/api/queue").json() == []
    assert owner_b.get("/api/audit").json()["total"] == 1  # only its own registration


def test_reminders_are_sent_once_within_the_window(clinic):
    owner = clinic["client"]
    doctor = add_doctor(owner, "Dr. Reminder")
    soon = owner.post(
        "/api/appointments",
        json={
            "doctor_id": doctor["id"],
            "start_at": (utcnow() + timedelta(hours=5)).isoformat(),
            "skip_slot_check": True,
            "patient": {"full_name": "Soon Patient", "phone": "03001112233", "email": "soon@example.com"},
        },
    ).json()
    owner.post(
        "/api/appointments",
        json={
            "doctor_id": doctor["id"],
            "start_at": (utcnow() + timedelta(days=5)).isoformat(),
            "skip_slot_check": True,
            "patient": {"full_name": "Later Patient", "phone": "03001112234", "email": "later@example.com"},
        },
    )
    with SessionLocal() as db:
        assert send_due_reminders(db) == 1
        assert send_due_reminders(db) == 0
        reminders = db.query(Notification).filter_by(kind="reminder").all()
        assert [r.appointment_id for r in reminders] == [soon["id"]]
        assert reminders[0].status == "sent"


def test_cancelled_appointments_get_no_reminder(clinic):
    owner = clinic["client"]
    appt = owner.post(
        "/api/appointments",
        json={
            "doctor_id": clinic["doctor"]["id"],
            "start_at": (utcnow() + timedelta(hours=3)).isoformat(),
            "skip_slot_check": True,
            "patient": {"full_name": "Cancel Patient", "phone": "03001112235", "email": "c@example.com"},
        },
    ).json()
    status(owner, appt["id"], "cancelled", "changed plans")
    with SessionLocal() as db:
        assert send_due_reminders(db) == 0


def test_demo_seed_builds_a_usable_clinic():
    with SessionLocal() as db:
        clinic = seed(db)
        assert db.query(Appointment).filter_by(clinic_id=clinic.id).count() > 100
    client = make_client()
    response = client.post("/api/auth/login", json={"email": "owner@example.com", "password": "demo12345"})
    assert response.status_code == 200
    dash = client.get("/api/dashboard").json()
    assert dash["patients_total"] == 48
    assert client.get("/api/public/clinics/green-valley/queue").status_code == 200
