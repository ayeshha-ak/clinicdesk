from conftest import PASSWORD, add_doctor, book, future_day, make_client, slots


def walk_in(client, doctor_id, name="Walk In", phone="03001230000"):
    response = client.post(
        "/api/appointments",
        json={"doctor_id": doctor_id, "walk_in": True, "patient": {"full_name": name, "phone": phone}},
    )
    assert response.status_code == 201, response.text
    return response.json()


def status(client, appointment_id, value, reason=""):
    return client.post(f"/api/appointments/{appointment_id}/status", json={"status": value, "reason": reason})


def test_walk_ins_join_the_queue_in_token_order(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    first = walk_in(owner, doctor_id)
    second = walk_in(owner, doctor_id, "Second Person", "03001230001")
    assert (first["token_number"], second["token_number"]) == (1, 2)
    assert first["status"] == "checked_in" and first["source"] == "walk_in"
    queue = owner.get("/api/queue").json()
    assert [a["token_number"] for a in queue] == [1, 2]


def test_status_workflow_and_invalid_transitions(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    appt = walk_in(owner, doctor_id)
    assert status(owner, appt["id"], "completed").status_code == 409  # must start first
    started = status(owner, appt["id"], "in_consultation").json()
    assert started["started_at"] is not None
    done = status(owner, appt["id"], "completed").json()
    assert done["status"] == "completed" and done["invoice_id"] is not None
    assert status(owner, appt["id"], "cancelled").status_code == 409


def test_completing_bills_the_consultation_fee_once(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    appt = walk_in(owner, doctor_id)
    status(owner, appt["id"], "in_consultation")
    invoice_id = status(owner, appt["id"], "completed").json()["invoice_id"]
    invoice = owner.get(f"/api/invoices/{invoice_id}").json()
    assert invoice["total"] == 1000.0 and invoice["status"] == "unpaid"
    assert invoice["items"][0]["description"] == "Consultation - Dr. Test"


def test_receptionist_cannot_run_consultations(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    owner.post(
        "/api/staff",
        json={"full_name": "Desk", "email": "desk@example.com", "role": "receptionist", "password": PASSWORD},
    )
    desk = make_client()
    desk.post("/api/auth/login", json={"email": "desk@example.com", "password": PASSWORD})
    appt = walk_in(desk, doctor_id)
    assert status(desk, appt["id"], "in_consultation").status_code == 403
    assert desk.put(f"/api/appointments/{appt['id']}/visit", json={"diagnosis": "x"}).status_code == 403
    assert desk.get(f"/api/patients/{appt['patient']['id']}/visits").status_code == 403


def test_only_the_treating_doctor_writes_notes(clinic):
    owner = clinic["client"]
    owner.post(
        "/api/staff",
        json={"full_name": "Dr. Other", "email": "other@example.com", "role": "doctor", "password": PASSWORD},
    )
    other = make_client()
    other.post("/api/auth/login", json={"email": "other@example.com", "password": PASSWORD})
    appt = walk_in(owner, clinic["doctor"]["id"])
    assert other.put(f"/api/appointments/{appt['id']}/visit", json={"diagnosis": "x"}).status_code == 403


def test_linked_doctor_sees_and_edits_own_schedule(owner):
    owner.post(
        "/api/staff",
        json={
            "full_name": "Dr. Linked",
            "email": "linked@example.com",
            "role": "doctor",
            "password": PASSWORD,
        },
    )
    user_id = next(u["id"] for u in owner.get("/api/staff").json() if u["email"] == "linked@example.com")
    doctor = add_doctor(owner, "Dr. Linked", user_id=user_id)
    other = add_doctor(owner, "Dr. Unlinked")
    linked = make_client()
    me = linked.post("/api/auth/login", json={"email": "linked@example.com", "password": PASSWORD}).json()
    assert me["user"]["doctor_id"] == doctor["id"]
    windows = [{"weekday": 1, "start_time": "10:00", "end_time": "11:00"}]
    assert linked.put(f"/api/doctors/{doctor['id']}/availability", json=windows).status_code == 200
    assert linked.put(f"/api/doctors/{other['id']}/availability", json=windows).status_code == 403
    assert owner.post("/api/doctors", json={"full_name": "Dr. Dup", "user_id": user_id}).status_code == 409


def test_visit_notes_prescription_and_pdf(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    public = make_client()
    start = slots(public, "city-clinic", doctor_id, future_day())[0]
    book(public, "city-clinic", doctor_id, start)
    appt = owner.get("/api/appointments").json()["items"][0]
    visit = {
        "chief_complaint": "Fever",
        "diagnosis": "Viral fever",
        "vitals": {"blood_pressure": "120/80", "pulse": 88, "temperature_c": 38.2},
        "items": [
            {"medicine": "Paracetamol 500mg", "dosage": "1 tab", "frequency": "TDS", "duration": "3 days"}
        ],
    }
    assert owner.put(f"/api/appointments/{appt['id']}/visit", json=visit).status_code == 409  # not checked in
    status(owner, appt["id"], "checked_in")
    saved = owner.put(f"/api/appointments/{appt['id']}/visit", json=visit)
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["items"][0]["medicine"] == "Paracetamol 500mg"
    visit["items"].append({"medicine": "ORS sachet"})
    updated = owner.put(f"/api/appointments/{appt['id']}/visit", json=visit).json()
    assert updated["id"] == body["id"] and len(updated["items"]) == 2
    pdf = owner.get(f"/api/visits/{body['id']}/prescription.pdf")
    assert pdf.headers["content-type"] == "application/pdf" and pdf.content.startswith(b"%PDF")
    assert owner.get("/api/medicines/suggest", params={"q": "par"}).json() == ["Paracetamol 500mg"]
    history = owner.get(f"/api/patients/{appt['patient']['id']}/visits").json()
    assert history[0]["diagnosis"] == "Viral fever"


def test_invalid_vitals_are_rejected(clinic):
    owner = clinic["client"]
    appt = walk_in(owner, clinic["doctor"]["id"])
    bad = owner.put(f"/api/appointments/{appt['id']}/visit", json={"vitals": {"pulse": 900}})
    assert bad.status_code == 422


def test_public_queue_shows_tokens_without_names(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    a = walk_in(owner, doctor_id, "Private Name")
    walk_in(owner, doctor_id, "Another Name", "03001230002")
    status(owner, a["id"], "in_consultation")
    response = make_client().get("/api/public/clinics/city-clinic/queue")
    data = response.json()
    assert data["doctors"][0]["now_serving"] == 1
    assert data["doctors"][0]["waiting"] == [2]
    assert "Private Name" not in response.text


def test_reschedule_moves_to_a_free_slot(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    public = make_client()
    free = slots(public, "city-clinic", doctor_id, future_day())
    book(public, "city-clinic", doctor_id, free[0])
    appt = owner.get("/api/appointments").json()["items"][0]
    moved = owner.post(f"/api/appointments/{appt['id']}/reschedule", json={"start_at": free[3]})
    assert moved.status_code == 200
    assert free[0] in slots(public, "city-clinic", doctor_id, future_day())
    later = slots(public, "city-clinic", doctor_id, future_day(3))[0]
    moved_day = owner.post(f"/api/appointments/{appt['id']}/reschedule", json={"start_at": later}).json()
    assert moved_day["day"] == str(future_day(3)) and moved_day["token_number"] == 1


def test_staff_can_book_for_existing_patient_and_filter(clinic):
    owner, doctor_id = clinic["client"], clinic["doctor"]["id"]
    patient = owner.post("/api/patients", json={"full_name": "Hira Butt", "phone": "0321 5550000"}).json()
    assert patient["phone"] == "03215550000"
    start = slots(make_client(), "city-clinic", doctor_id, future_day())[0]
    created = owner.post(
        "/api/appointments", json={"doctor_id": doctor_id, "start_at": start, "patient_id": patient["id"]}
    )
    assert created.status_code == 201
    found = owner.get("/api/appointments", params={"q": "hira", "status": ["booked"]}).json()
    assert found["total"] == 1
    assert owner.get("/api/appointments", params={"status": ["completed"]}).json()["total"] == 0
