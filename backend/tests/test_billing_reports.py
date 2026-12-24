from datetime import date, timedelta

from conftest import make_client, register
from test_queue_visits import status, walk_in


def completed_invoice(client, doctor_id):
    appt = walk_in(client, doctor_id)
    status(client, appt["id"], "in_consultation")
    return status(client, appt["id"], "completed").json()["invoice_id"]


def test_partial_then_full_payment(clinic):
    owner = clinic["client"]
    invoice_id = completed_invoice(owner, clinic["doctor"]["id"])
    partial = owner.post(
        f"/api/invoices/{invoice_id}/payments", json={"amount": 400, "method": "cash"}
    ).json()
    assert partial["status"] == "partial" and partial["balance"] == 600.0
    too_much = owner.post(f"/api/invoices/{invoice_id}/payments", json={"amount": 601, "method": "cash"})
    assert too_much.status_code == 422
    paid = owner.post(
        f"/api/invoices/{invoice_id}/payments",
        json={"amount": 600, "method": "mobile_wallet", "reference": "TX123"},
    ).json()
    assert paid["status"] == "paid" and paid["balance"] == 0
    assert owner.post(f"/api/invoices/{invoice_id}/void").status_code == 409


def test_manual_invoice_with_discount_and_pdf(clinic):
    owner = clinic["client"]
    patient = owner.post("/api/patients", json={"full_name": "Omar Sheikh", "phone": "03334445555"}).json()
    invoice = owner.post(
        "/api/invoices",
        json={
            "patient_id": patient["id"],
            "items": [
                {"description": "Dressing", "quantity": 2, "unit_price": 300},
                {"description": "Injection", "unit_price": 250},
            ],
            "discount": 50,
        },
    )
    assert invoice.status_code == 201
    body = invoice.json()
    assert (body["subtotal"], body["total"]) == (850.0, 800.0)
    assert body["number"].startswith("INV-") and body["number"].endswith("00001")
    pdf = owner.get(f"/api/invoices/{body['id']}/pdf")
    assert pdf.content.startswith(b"%PDF")
    voided = owner.post(f"/api/invoices/{body['id']}/void").json()
    assert voided["status"] == "void"
    assert (
        owner.post(f"/api/invoices/{body['id']}/payments", json={"amount": 1, "method": "cash"}).status_code
        == 409
    )
    assert owner.get("/api/invoices", params={"status": "void"}).json()["total"] == 1
    assert owner.get("/api/invoices", params={"q": "omar"}).json()["total"] == 1


def test_doctor_cannot_see_billing(clinic):
    owner = clinic["client"]
    owner.post(
        "/api/staff",
        json={"full_name": "Dr. X", "email": "drx@example.com", "role": "doctor", "password": "s3cure-pass"},
    )
    doctor = make_client()
    doctor.post("/api/auth/login", json={"email": "drx@example.com", "password": "s3cure-pass"})
    assert doctor.get("/api/invoices").status_code == 403
    assert doctor.get("/api/dashboard").json()["revenue_today"] is None


def test_dashboard_and_reports(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    invoice_id = completed_invoice(owner, doctor_id)
    owner.post(f"/api/invoices/{invoice_id}/payments", json={"amount": 1000, "method": "card"})
    no_show = walk_in(owner, doctor_id, "Late Person", "03001110000")
    status(owner, no_show["id"], "no_show")
    walk_in(owner, doctor_id, "Waiting Person", "03001110001")

    dash = owner.get("/api/dashboard").json()
    assert dash["today"]["completed"] == 1 and dash["today"]["waiting"] == 1 and dash["today"]["no_show"] == 1
    assert dash["revenue_today"] == 1000.0 and dash["patients_total"] == 3
    assert len(dash["chart"]) == 14 and dash["chart"][-1]["revenue"] == 1000.0

    today = date.today()
    report = owner.get(
        "/api/reports",
        params={"date_from": str(today - timedelta(days=7)), "date_to": str(today + timedelta(days=1))},
    ).json()
    assert report["appointments"] == 3
    assert report["no_show_rate"] == 0.5
    assert report["revenue_total"] == 1000.0 and report["revenue_by_method"] == {"card": 1000.0}
    assert report["by_doctor"][0]["consultation_revenue"] == 1000.0
    assert report["average_wait_minutes"] is not None
    bad = owner.get("/api/reports", params={"date_from": "2026-01-10", "date_to": "2026-01-01"})
    assert bad.status_code == 422


def test_audit_log_records_actions_without_clinical_details(clinic):
    owner = clinic["client"]
    appt = walk_in(owner, clinic["doctor"]["id"])
    status(owner, appt["id"], "in_consultation")
    owner.put(f"/api/appointments/{appt['id']}/visit", json={"diagnosis": "Secret diagnosis"})
    response = owner.get("/api/audit")
    actions = [e["action"] for e in response.json()["items"]]
    assert (
        "visit.created" in actions
        and "appointment.status_changed" in actions
        and "clinic.registered" in actions
    )
    assert "Secret diagnosis" not in response.text


def test_patient_export_csv_and_search(clinic):
    owner = clinic["client"]
    owner.post(
        "/api/patients",
        json={
            "full_name": "Zainab Mirza",
            "phone": "03007778888",
            "date_of_birth": "1990-05-01",
            "notes": "private",
        },
    )
    csv_response = owner.get("/api/patients/export.csv")
    assert csv_response.headers["content-type"].startswith("text/csv")
    assert "Zainab Mirza" in csv_response.text and "private" not in csv_response.text
    assert owner.get("/api/patients", params={"q": "0300-777"}).json()["total"] == 1
    future = owner.post(
        "/api/patients",
        json={"full_name": "Future Kid", "phone": "03007778889", "date_of_birth": "2999-01-01"},
    )
    assert future.status_code == 422


def test_patient_update_and_invoices(clinic):
    owner = clinic["client"]
    patient = owner.post("/api/patients", json={"full_name": "Kamran Butt", "phone": "03001239999"}).json()
    updated = owner.patch(
        f"/api/patients/{patient['id']}", json={"allergies": "Sulfa drugs", "blood_group": "B+"}
    )
    assert updated.json()["allergies"] == "Sulfa drugs"
    assert owner.get(f"/api/patients/{patient['id']}/invoices").json() == []


def test_register_second_clinic_numbers_start_fresh(clinic):
    other = make_client()
    register(other, "second", "second@example.com")
    patient = other.post("/api/patients", json={"full_name": "First Patient", "phone": "03001231231"}).json()
    assert patient["mrn"] == "P-000001"
