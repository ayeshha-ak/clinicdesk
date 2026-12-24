from datetime import datetime, timedelta

from conftest import book, future_day, make_client, slots


def test_public_profile_lists_active_doctors(clinic):
    data = make_client().get("/api/public/clinics/city-clinic").json()
    assert data["name"] == "Clinic city-clinic"
    assert [d["full_name"] for d in data["doctors"]] == ["Dr. Test"]
    assert make_client().get("/api/public/clinics/nope").status_code == 404


def test_slots_follow_the_schedule(clinic):
    available = slots(make_client(), "city-clinic", clinic["doctor"]["id"], future_day())
    # 09:00-12:00 with 30-minute slots = 6 slots, returned in UTC (Karachi is UTC+5).
    assert len(available) == 6
    first = datetime.fromisoformat(available[0])
    assert first.utcoffset() == timedelta(0)
    assert (first.hour, first.minute) == (4, 0)


def test_booking_gives_sequential_tokens_and_frees_the_slot(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    day = future_day()
    free = slots(public, "city-clinic", doctor_id, day)
    first = book(public, "city-clinic", doctor_id, free[0])
    assert first.status_code == 201, first.text
    assert first.json()["token_number"] == 1
    second = book(public, "city-clinic", doctor_id, free[1], name="Sara Ahmed", phone="03001112222")
    assert second.json()["token_number"] == 2
    assert free[0] not in slots(public, "city-clinic", doctor_id, day)


def test_the_same_slot_cannot_be_booked_twice(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    start = slots(public, "city-clinic", doctor_id, future_day())[0]
    assert book(public, "city-clinic", doctor_id, start).status_code == 201
    again = book(public, "city-clinic", doctor_id, start, name="Someone Else", phone="03009999999")
    assert again.status_code == 409


def test_unlisted_and_naive_times_are_rejected(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    day = future_day()
    assert book(public, "city-clinic", doctor_id, f"{day}T23:00:00+05:00").status_code == 409
    assert book(public, "city-clinic", doctor_id, f"{day}T09:00:00").status_code == 422
    far = future_day(40)
    assert book(public, "city-clinic", doctor_id, f"{far}T09:00:00+05:00").status_code == 422


def test_patient_is_reused_by_phone_and_name(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    free = slots(public, "city-clinic", doctor_id, future_day())
    book(public, "city-clinic", doctor_id, free[0], phone="0300 1234567")
    book(public, "city-clinic", doctor_id, free[1], name="ali khan", phone="0300-1234567")
    book(public, "city-clinic", doctor_id, free[2], name="Bilal Khan", phone="0300-1234567")
    patients = clinic["client"].get("/api/patients").json()
    assert patients["total"] == 2
    assert sorted(p["mrn"] for p in patients["items"]) == ["P-000001", "P-000002"]


def test_time_off_removes_slots(clinic):
    owner = clinic["client"]
    doctor_id = clinic["doctor"]["id"]
    day = future_day()
    response = owner.post(
        f"/api/doctors/{doctor_id}/time-off",
        json={"start_date": str(day), "end_date": str(day), "reason": "Conference"},
    )
    assert response.status_code == 201
    assert slots(make_client(), "city-clinic", doctor_id, day) == []
    time_off_id = response.json()["time_off"][0]["id"]
    owner.delete(f"/api/doctors/{doctor_id}/time-off/{time_off_id}")
    assert len(slots(make_client(), "city-clinic", doctor_id, day)) == 6


def test_overlapping_schedule_is_rejected(clinic):
    windows = [
        {"weekday": 0, "start_time": "09:00", "end_time": "12:00"},
        {"weekday": 0, "start_time": "11:00", "end_time": "13:00"},
    ]
    response = clinic["client"].put(f"/api/doctors/{clinic['doctor']['id']}/availability", json=windows)
    assert response.status_code == 422


def test_disabled_booking(clinic):
    clinic["client"].patch("/api/clinic", json={"booking_enabled": False})
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    assert slots(public, "city-clinic", doctor_id, future_day()) == []
    assert book(public, "city-clinic", doctor_id, f"{future_day()}T09:00:00+05:00").status_code == 403


def test_patient_can_view_and_cancel_with_private_link(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    start = slots(public, "city-clinic", doctor_id, future_day())[0]
    code = book(public, "city-clinic", doctor_id, start).json()["manage_code"]
    view = public.get(f"/api/public/appointments/{code}").json()
    assert view["can_cancel"] is True and view["patient_name"] == "Ali Khan"
    cancelled = public.post(f"/api/public/appointments/{code}/cancel")
    assert cancelled.json()["status"] == "cancelled"
    assert public.post(f"/api/public/appointments/{code}/cancel").status_code == 409
    assert start in slots(public, "city-clinic", doctor_id, future_day())
    assert public.get("/api/public/appointments/not-a-real-code").status_code == 404


def test_confirmation_and_cancellation_emails_are_logged(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    free = slots(public, "city-clinic", doctor_id, future_day())
    code = book(public, "city-clinic", doctor_id, free[0]).json()["manage_code"]
    book(public, "city-clinic", doctor_id, free[1], name="No Email", phone="03005550000", email=None)
    public.post(f"/api/public/appointments/{code}/cancel")
    log = clinic["client"].get("/api/notifications").json()["items"]
    kinds = sorted((n["kind"], n["status"]) for n in log)
    assert kinds == [("cancellation", "sent"), ("confirmation", "sent"), ("confirmation", "skipped")]


def test_public_booking_is_rate_limited(clinic):
    public = make_client()
    doctor_id = clinic["doctor"]["id"]
    codes = [
        book(public, "city-clinic", doctor_id, f"{future_day()}T23:00:00+05:00").status_code
        for _ in range(11)
    ]
    assert codes[-1] == 429
