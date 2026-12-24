# ClinicDesk

[![CI](https://github.com/ayeshha-ak/clinicdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/ayeshha-ak/clinicdesk/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776ab)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688)
![Next.js](https://img.shields.io/badge/Web-Next.js%2016-000000)
![PostgreSQL](https://img.shields.io/badge/DB-PostgreSQL-336791)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

**Appointments, a live token queue, patient records, prescriptions and billing for small clinics.**

Many family clinics still run on a paper register: patients phone to ask whether the doctor is in, wait
without knowing their turn, and receipts are written by hand. ClinicDesk is a multi-clinic web app that
covers the whole visit, from the online booking link to the printed prescription and the receipt.

![ClinicDesk dashboard](docs/screenshots/dashboard.png)

## Features

- **Online booking page per clinic** (`/book/<clinic>`): patients choose a doctor, a day and a free slot.
  A partial unique index in PostgreSQL makes double booking impossible, even when two people click at once.
- **Token queue**: every appointment gets the next token number for that doctor and day. Reception checks
  patients in, sees how long each has waited, and adds walk-ins to the same queue.
- **Waiting-room screen** (`/display/<clinic>`): a full-screen "Now serving" board for a TV. It only ever
  receives token numbers, never names.
- **Consultation notes**: vitals with range checks, complaint, diagnosis, prescriptions with medicine
  autocomplete from the clinic's own history, follow-up date, and a **PDF prescription**.
- **Billing**: finishing a consultation bills the doctor's fee automatically. Manual invoices, discounts,
  partial payments (cash, card, bank transfer, mobile wallet), voiding, and **PDF receipts**.
- **Email confirmations, reminders and cancellations**, with a private link patients use to view or cancel.
  A background worker sends reminders a configurable number of hours ahead; every email is logged.
- **Doctors' schedules**: several working windows per day (morning and evening shifts), slot length,
  fee, and time off.
- **Patients**: MRN numbers, search by name, phone or MRN, history timeline, allergy warnings, CSV export.
- **Reports**: money collected per day, payment methods, no-show rate, average waiting time, busiest
  hours and per-doctor figures.
- **Roles**: owner, doctor and reception. Reception can't read clinical notes; doctors can only edit their own
  consultations and schedule.
- **Audit log** of who did what, which deliberately stores identifiers and never clinical text.
- Time-zone aware (each clinic sets its zone and currency), responsive, keyboard accessible, light and dark themes.

## Try it

```bash
git clone https://github.com/ayeshha-ak/clinicdesk.git
cd clinicdesk
docker compose up --build -d
docker compose run --rm api python -m clinicdesk.seed     # fictional demo clinic
```

Open <http://localhost:3000> and choose **Try the demo clinic**. The demo logins use the password `demo12345`:

| Role | Email | Sees |
| --- | --- | --- |
| Owner | `owner@example.com` | Everything, including reports, staff and audit log |
| Reception | `reception@example.com` | Bookings, queue, patients and billing |
| Doctor | `dr.sana@example.com` | Own queue, consultations and schedule |

The demo has three doctors, 48 patients, a month of history and a live queue for today.
All names, phone numbers and the clinic itself are made up.

## Screenshots

| | |
| --- | --- |
| ![Token queue](docs/screenshots/queue.png) **Today's queue** | ![Consultation](docs/screenshots/consultation.png) **Consultation notes** |
| ![Appointments calendar](docs/screenshots/appointments.png) **Day calendar** | ![Reports](docs/screenshots/reports.png) **Reports** |
| ![Invoice](docs/screenshots/invoice.png) **Invoice and payments** | ![Waiting-room screen](docs/screenshots/waiting-room-screen.png) **Waiting-room screen** |

<p align="center">
  <img src="docs/screenshots/booking-mobile.png" width="300" alt="Booking page on a phone">
  <br><b>Patient booking page on a phone</b>
</p>

## Architecture

```mermaid
flowchart LR
    patient([Patient's phone]) --> web
    staff([Front desk and doctors]) --> web
    tv([Waiting-room TV]) --> web
    subgraph web [Next.js web app]
        pages[React pages] --> proxy["/api/* rewrite"]
    end
    proxy --> api[FastAPI]
    api --> db[(PostgreSQL)]
    worker[Reminder worker] --> db
    worker --> smtp[SMTP or console]
    api --> smtp
```

- The browser only talks to the Next.js server. `/api/*` is rewritten to FastAPI, so the session cookie is
  **first-party, httpOnly and SameSite=Lax**, and the API doesn't need to be public.
- **FastAPI** holds all business rules in a `services` layer (scheduling, billing, PDFs, email) that the
  routes and the worker share. **SQLAlchemy 2** models, **Alembic** migrations, **Pydantic v2** validation.
- **Next.js 16 (App Router) + TypeScript + Tailwind CSS 4**, SWR for data fetching, Recharts for charts,
  Framer Motion for small transitions. Fonts are self-hosted.

### Data model

```mermaid
erDiagram
    CLINIC ||--o{ USER : employs
    CLINIC ||--o{ DOCTOR : has
    CLINIC ||--o{ PATIENT : registers
    DOCTOR ||--o{ AVAILABILITY : "works"
    DOCTOR ||--o{ TIME_OFF : takes
    DOCTOR ||--o{ APPOINTMENT : sees
    PATIENT ||--o{ APPOINTMENT : books
    APPOINTMENT ||--o| VISIT : "is recorded in"
    VISIT ||--o{ PRESCRIPTION_ITEM : prescribes
    APPOINTMENT ||--o| INVOICE : "is billed by"
    INVOICE ||--o{ INVOICE_ITEM : lists
    INVOICE ||--o{ PAYMENT : "is paid by"
    APPOINTMENT ||--o{ NOTIFICATION : triggers
    CLINIC ||--o{ AUDIT_LOG : records
```

## Design decisions

| Problem | Approach |
| --- | --- |
| Two patients booking the same slot at the same moment | A **partial unique index** on `(doctor_id, start_at)` for live appointments. Cancelled bookings free the slot; walk-ins don't hold one. The API turns the conflict into a clear 409. |
| Token numbers under concurrency | `max + 1` per doctor and day inside a savepoint, with a unique constraint and a retry if two bookings race. |
| Patient and invoice numbers | One atomic `UPDATE … RETURNING` on a per-clinic counter, so numbers never repeat or skip. |
| Clinics must never see each other's data | Every lookup goes through `get_owned()`, which returns 404 for another clinic's rows. Tests check this for every record type. |
| Time zones | Times are stored in UTC; slots are generated in the clinic's zone; the UI formats with the clinic's zone, not the browser's. |
| Sessions | Signed JWT in an httpOnly cookie, with a per-user `session_version` so a password change or deactivation signs out every device immediately. |
| Brute force | Rate limits on sign-in, sign-up and public booking; failed logins take the same time whether or not the email exists. |
| Privacy | Reception can't read consultation notes; the waiting-room screen gets token numbers only; the audit log never stores clinical text; CSV export leaves out notes. |
| Duplicate patients | Patients are matched on phone **and** name, because families often share one phone. |

## Local development

Requirements: Python 3.12+, Node 22+, PostgreSQL 16 (or SQLite for a quick try).

```bash
# API
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env              # set CLINICDESK_DATABASE_URL and CLINICDESK_SECRET_KEY
alembic upgrade head
python -m clinicdesk.seed         # optional demo data
uvicorn clinicdesk.main:app --reload
python -m clinicdesk.worker       # in another terminal, for reminder emails

# Web app
cd frontend
npm install
npm run dev                       # http://localhost:3000, proxies /api to :8000
```

Interactive API docs are at <http://localhost:8000/api/docs>.

### Configuration

All backend settings are environment variables prefixed with `CLINICDESK_`; see
[`backend/.env.example`](backend/.env.example). In production (`CLINICDESK_ENVIRONMENT=production`) the app
refuses to start without a long random `SECRET_KEY` and secure cookies. Email goes to the log unless you set
`CLINICDESK_EMAIL_BACKEND=smtp` and the SMTP settings. The web app needs `BACKEND_URL` **at build time**,
because Next.js bakes rewrites into the build.

## Tests

```bash
cd backend && pytest --cov=clinicdesk          # 48 tests; set TEST_DATABASE_URL to run on PostgreSQL
cd frontend && npm run typecheck && npx playwright test   # needs the API (with demo data) and the web app running
```

The backend suite covers sign-up and sessions, roles, rate limits, slot generation, double-booking, the status
workflow, visits and prescription PDFs, billing, reports, the reminder worker, the demo seed, and tenant
isolation. CI runs it on **PostgreSQL and SQLite**, checks that migrations match the models, type-checks and
builds the web app, runs the **Playwright** flows in a real browser (online booking and cancellation; walk-in →
doctor's consultation → invoice), and starts the whole stack with Docker Compose.

## Project structure

```text
backend/
  clinicdesk/
    models.py  schemas.py  security.py  deps.py
    services/   scheduling, billing, pdf, notify
    routers/    auth, clinic, doctors, public, appointments, patients, visits, billing, reports, admin
    worker.py   reminder emails
    seed.py     demo clinic
  migrations/   Alembic
  tests/
frontend/
  app/          landing, pricing, login, register, book/[slug], appointment/[code], display/[slug], app/*
  components/   UI kit, charts, booking dialog, queue actions
  lib/          API client, types, formatting
  e2e/          Playwright tests
docker-compose.yml
.github/workflows/ci.yml
```

## Deploying

The repository includes Dockerfiles for both services and a Compose file. One straightforward setup is a
managed PostgreSQL database, the backend image as a web service plus a second service running
`python -m clinicdesk.worker`, and the frontend on any Node host built with `BACKEND_URL` pointing at the API.
Set `CLINICDESK_ENVIRONMENT=production`, `CLINICDESK_COOKIE_SECURE=true` and a random `CLINICDESK_SECRET_KEY`.

## Limitations and ideas

- Reminders are email only; SMS or WhatsApp would need a paid provider.
- Rate limits are kept in memory per process; several API instances would need Redis.
- Payments are recorded, not processed; there is no card gateway.
- Ideas: lab reports, stock of medicines, several branches per clinic, Urdu translation of the patient pages.

## About

Built by [Ayesha Kanwal](https://github.com/ayeshha-ak) as a portfolio project. Developed with the help of an
AI coding assistant (Claude); the behaviour is covered by the automated tests and CI described above.
The demo clinic, its doctors and patients are fictional.

Released under the [MIT License](LICENSE).
