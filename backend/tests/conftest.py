import os
import tempfile
from datetime import date, timedelta

# Point the app at a throwaway database before it is imported. CI sets TEST_DATABASE_URL to PostgreSQL.
_tmp = tempfile.mkdtemp()
os.environ["CLINICDESK_DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ["CLINICDESK_SECRET_KEY"] = "test-secret-key-that-is-long-enough-123"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from clinicdesk.db import Base, engine  # noqa: E402
from clinicdesk.deps import ALL_LIMITERS  # noqa: E402
from clinicdesk.main import app  # noqa: E402

PASSWORD = "s3cure-pass"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    for limiter in ALL_LIMITERS:
        limiter.reset()
    yield


def make_client() -> TestClient:
    return TestClient(app, base_url="http://testserver")


def register(client: TestClient, slug: str = "city-clinic", email: str = "owner@example.com") -> dict:
    response = client.post(
        "/api/auth/register",
        json={
            "clinic_name": f"Clinic {slug}",
            "slug": slug,
            "full_name": "Owner Person",
            "email": email,
            "password": PASSWORD,
            "city": "Lahore",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def add_doctor(client: TestClient, name: str = "Dr. Test", fee: float = 1000, **extra) -> dict:
    response = client.post(
        "/api/doctors",
        json={"full_name": name, "consultation_fee": fee, "slot_minutes": 30, **extra},
    )
    assert response.status_code == 201, response.text
    doctor = response.json()
    # Open every day 09:00-12:00 so tests don't depend on the weekday they run on.
    windows = [{"weekday": d, "start_time": "09:00", "end_time": "12:00"} for d in range(7)]
    response = client.put(f"/api/doctors/{doctor['id']}/availability", json=windows)
    assert response.status_code == 200, response.text
    return response.json()


def future_day(days: int = 2) -> date:
    return date.today() + timedelta(days=days)


def slots(client: TestClient, slug: str, doctor_id: int, day: date) -> list[str]:
    response = client.get(
        f"/api/public/clinics/{slug}/doctors/{doctor_id}/slots", params={"day": day.isoformat()}
    )
    assert response.status_code == 200, response.text
    return response.json()["slots"]


def book(
    client: TestClient,
    slug: str,
    doctor_id: int,
    start_at: str,
    name="Ali Khan",
    phone="0300-1234567",
    email="ali@example.com",
):
    return client.post(
        f"/api/public/clinics/{slug}/appointments",
        json={
            "doctor_id": doctor_id,
            "start_at": start_at,
            "patient": {"full_name": name, "phone": phone, "email": email},
        },
    )


@pytest.fixture
def owner() -> TestClient:
    client = make_client()
    register(client)
    return client


@pytest.fixture
def clinic(owner):
    """An owner client with one doctor, plus helpers."""
    doctor = add_doctor(owner)
    return {"client": owner, "slug": "city-clinic", "doctor": doctor}
