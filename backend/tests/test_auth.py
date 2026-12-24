from conftest import PASSWORD, make_client


def test_register_signs_the_owner_in(owner):
    me = owner.get("/api/auth/me").json()
    assert me["user"]["role"] == "owner"
    assert me["clinic"]["slug"] == "city-clinic"
    assert me["clinic"]["currency"] == "PKR"


def test_session_cookie_is_httponly():
    client = make_client()
    response = client.post(
        "/api/auth/register",
        json={
            "clinic_name": "Cookie Clinic",
            "slug": "cookie",
            "full_name": "A Person",
            "email": "c@example.com",
            "password": PASSWORD,
        },
    )
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_duplicate_slug_and_email_are_rejected(owner):
    other = make_client()
    dup_slug = other.post(
        "/api/auth/register",
        json={
            "clinic_name": "X Clinic",
            "slug": "city-clinic",
            "full_name": "X Y",
            "email": "x@example.com",
            "password": PASSWORD,
        },
    )
    assert dup_slug.status_code == 409
    dup_email = other.post(
        "/api/auth/register",
        json={
            "clinic_name": "X Clinic",
            "slug": "x-clinic",
            "full_name": "X Y",
            "email": "OWNER@example.com",
            "password": PASSWORD,
        },
    )
    assert dup_email.status_code == 409


def test_invalid_and_reserved_slugs():
    client = make_client()
    base = {"clinic_name": "Bad Clinic", "full_name": "A B", "email": "b@example.com", "password": PASSWORD}
    assert client.post("/api/auth/register", json={**base, "slug": "Bad Slug!"}).status_code == 422
    assert client.post("/api/auth/register", json={**base, "slug": "admin"}).status_code == 409


def test_login_logout_and_wrong_password(owner):
    client = make_client()
    assert (
        client.post("/api/auth/login", json={"email": "owner@example.com", "password": "nope"}).status_code
        == 401
    )
    assert (
        client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "x"}).status_code
        == 401
    )
    ok = client.post("/api/auth/login", json={"email": "Owner@Example.com", "password": PASSWORD})
    assert ok.status_code == 200
    assert client.get("/api/auth/me").status_code == 200
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401


def test_login_is_rate_limited(owner):
    client = make_client()
    codes = [
        client.post("/api/auth/login", json={"email": "owner@example.com", "password": "wrong"}).status_code
        for _ in range(11)
    ]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


def test_password_change_signs_out_other_sessions(owner):
    second = make_client()
    second.post("/api/auth/login", json={"email": "owner@example.com", "password": PASSWORD})
    assert second.get("/api/auth/me").status_code == 200
    bad = owner.post("/api/auth/password", json={"current_password": "wrong", "new_password": "another-pass"})
    assert bad.status_code == 400
    ok = owner.post("/api/auth/password", json={"current_password": PASSWORD, "new_password": "another-pass"})
    assert ok.status_code == 204
    assert owner.get("/api/auth/me").status_code == 200  # this device got a fresh cookie
    assert second.get("/api/auth/me").status_code == 401


def test_staff_roles_and_permissions(owner):
    created = owner.post(
        "/api/staff",
        json={
            "full_name": "Desk Person",
            "email": "desk@example.com",
            "role": "receptionist",
            "password": PASSWORD,
        },
    )
    assert created.status_code == 201
    desk = make_client()
    desk.post("/api/auth/login", json={"email": "desk@example.com", "password": PASSWORD})
    assert desk.patch("/api/clinic", json={"name": "Hacked"}).status_code == 403
    assert (
        desk.post(
            "/api/staff",
            json={"full_name": "Q Q", "email": "q@example.com", "role": "owner", "password": PASSWORD},
        ).status_code
        == 403
    )
    assert desk.get("/api/audit").status_code == 403
    # Deactivating a member ends their session immediately.
    member_id = created.json()["id"]
    assert owner.patch(f"/api/staff/{member_id}", json={"is_active": False}).status_code == 200
    assert desk.get("/api/auth/me").status_code == 401


def test_owner_cannot_demote_self(owner):
    me = owner.get("/api/auth/me").json()["user"]
    assert owner.patch(f"/api/staff/{me['id']}", json={"role": "doctor"}).status_code == 409


def test_clinic_settings_update(owner):
    response = owner.patch(
        "/api/clinic", json={"timezone": "Asia/Dubai", "currency": "aed", "reminder_hours": 12}
    )
    assert response.status_code == 200
    assert response.json()["currency"] == "AED"
    assert owner.patch("/api/clinic", json={"timezone": "Mars/Base"}).status_code == 422


def test_unauthenticated_requests_are_rejected():
    client = make_client()
    for path in ("/api/patients", "/api/appointments", "/api/invoices", "/api/dashboard"):
        assert client.get(path).status_code == 401


def test_health_and_security_headers():
    response = make_client().get("/api/health")
    assert response.json()["status"] == "ok"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-store"
    # Load balancers and uptime checks often probe with HEAD.
    assert make_client().head("/api/health").status_code == 200


def test_register_rejects_unknown_timezone():
    response = make_client().post(
        "/api/auth/register",
        json={
            "clinic_name": "Tz Clinic",
            "slug": "tz",
            "full_name": "T Z",
            "email": "tz@example.com",
            "password": PASSWORD,
            "timezone": "Nowhere/City",
        },
    )
    assert response.status_code == 422
