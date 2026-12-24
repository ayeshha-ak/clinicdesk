import re
from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated
from zoneinfo import available_timezones

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    StringConstraints,
    field_validator,
    model_validator,
)

from .models import AppointmentStatus, PaymentMethod, Role

Money = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]
PositiveMoney = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
Password = Annotated[str, StringConstraints(min_length=8, max_length=72)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, min_length=7, max_length=30)]
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


def _phone(value: str) -> str:
    cleaned = re.sub(r"[^\d+]", "", value)
    if len(re.sub(r"\D", "", cleaned)) < 7:
        raise ValueError("enter a valid phone number")
    return cleaned


# ---------- auth and clinic ----------


class RegisterIn(BaseModel):
    clinic_name: Name
    slug: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, min_length=3, max_length=60)]
    city: Short = ""
    phone: str = ""
    full_name: Name
    email: EmailStr
    password: Password
    timezone: str = "Asia/Karachi"
    currency: Annotated[str, StringConstraints(to_upper=True, min_length=3, max_length=3)] = "PKR"

    @field_validator("slug")
    @classmethod
    def _slug(cls, v: str) -> str:
        if not SLUG_RE.match(v):
            raise ValueError("use lowercase letters, numbers and single hyphens")
        return v

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        if v not in available_timezones():
            raise ValueError("unknown time zone")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: Annotated[str, StringConstraints(max_length=72)]


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: Password


class ClinicOut(ORM):
    id: int
    name: str
    slug: str
    phone: str
    email: str
    address: str
    city: str
    timezone: str
    currency: str
    booking_enabled: bool
    booking_days_ahead: int
    reminder_hours: int


class ClinicUpdate(BaseModel):
    name: Name | None = None
    phone: Short | None = None
    email: EmailStr | None = None
    address: Short | None = None
    city: Short | None = None
    timezone: str | None = None
    currency: Annotated[str, StringConstraints(to_upper=True, min_length=3, max_length=3)] | None = None
    booking_enabled: bool | None = None
    booking_days_ahead: int | None = Field(None, ge=1, le=90)
    reminder_hours: int | None = Field(None, ge=1, le=72)

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v):
        if v is not None and v not in available_timezones():
            raise ValueError("unknown time zone")
        return v


class UserOut(ORM):
    id: int
    email: str
    full_name: str
    role: Role
    is_active: bool
    last_login_at: datetime | None
    doctor_id: int | None = None


class MeOut(BaseModel):
    user: UserOut
    clinic: ClinicOut


class StaffIn(BaseModel):
    full_name: Name
    email: EmailStr
    role: Role
    password: Password


class StaffUpdate(BaseModel):
    full_name: Name | None = None
    role: Role | None = None
    is_active: bool | None = None


# ---------- doctors ----------


class AvailabilityIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def _order(self):
        if self.end_time <= self.start_time:
            raise ValueError("end time must be after start time")
        return self


class AvailabilityOut(AvailabilityIn, ORM):
    id: int


class TimeOffIn(BaseModel):
    start_date: date
    end_date: date
    reason: Short = ""

    @model_validator(mode="after")
    def _order(self):
        if self.end_date < self.start_date:
            raise ValueError("end date must not be before start date")
        return self


class TimeOffOut(TimeOffIn, ORM):
    id: int


class DoctorIn(BaseModel):
    full_name: Name
    specialty: Short = "General Physician"
    qualifications: Short = ""
    bio: LongText = ""
    consultation_fee: PositiveMoney = Decimal("0")
    slot_minutes: int = Field(15, ge=5, le=120)
    color: Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")] = "#0f766e"
    is_active: bool = True
    user_id: int | None = None


class DoctorOut(ORM):
    id: int
    full_name: str
    specialty: str
    qualifications: str
    bio: str
    consultation_fee: Money
    slot_minutes: int
    color: str
    is_active: bool
    user_id: int | None
    availability: list[AvailabilityOut] = []
    time_off: list[TimeOffOut] = []


class PublicDoctorOut(ORM):
    id: int
    full_name: str
    specialty: str
    qualifications: str
    bio: str
    consultation_fee: Money
    slot_minutes: int
    color: str


class PublicClinicOut(BaseModel):
    name: str
    slug: str
    phone: str
    address: str
    city: str
    timezone: str
    currency: str
    booking_enabled: bool
    booking_days_ahead: int
    doctors: list[PublicDoctorOut]


class SlotsOut(BaseModel):
    date: date
    timezone: str
    slots: list[datetime]


# ---------- patients ----------


class PatientIn(BaseModel):
    full_name: Name
    phone: Phone
    email: EmailStr | None = None
    gender: Annotated[str, StringConstraints(max_length=10)] = ""
    date_of_birth: date | None = None
    blood_group: Annotated[str, StringConstraints(max_length=5)] = ""
    allergies: LongText = ""
    notes: LongText = ""

    _p = field_validator("phone")(classmethod(lambda cls, v: _phone(v)))

    @field_validator("date_of_birth")
    @classmethod
    def _dob(cls, v):
        if v and v > date.today():
            raise ValueError("date of birth can't be in the future")
        return v


class PatientUpdate(PatientIn):
    full_name: Name | None = None
    phone: Phone | None = None

    _p = field_validator("phone")(classmethod(lambda cls, v: v if v is None else _phone(v)))


class PatientOut(ORM):
    id: int
    mrn: str
    full_name: str
    phone: str
    email: str
    gender: str
    date_of_birth: date | None
    blood_group: str
    allergies: str
    notes: str
    created_at: datetime


class PatientBrief(ORM):
    id: int
    mrn: str
    full_name: str
    phone: str


# ---------- appointments and queue ----------


class BookingPatient(BaseModel):
    full_name: Name
    phone: Phone
    email: EmailStr | None = None

    _p = field_validator("phone")(classmethod(lambda cls, v: _phone(v)))


class PublicBookingIn(BaseModel):
    doctor_id: int
    start_at: datetime
    patient: BookingPatient
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class StaffBookingIn(BaseModel):
    doctor_id: int
    start_at: datetime | None = None  # omitted for walk-ins: they join today's queue now
    patient_id: int | None = None
    patient: BookingPatient | None = None
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    walk_in: bool = False
    skip_slot_check: bool = False

    @model_validator(mode="after")
    def _check(self):
        if self.patient_id is None and self.patient is None:
            raise ValueError("choose an existing patient or enter new patient details")
        if not self.walk_in and self.start_at is None:
            raise ValueError("start_at is required unless the appointment is a walk-in")
        return self


class RescheduleIn(BaseModel):
    start_at: datetime


class StatusIn(BaseModel):
    status: AppointmentStatus
    reason: Annotated[str, StringConstraints(max_length=255)] = ""


class DoctorBrief(ORM):
    id: int
    full_name: str
    specialty: str
    color: str


class AppointmentOut(ORM):
    id: int
    day: date
    start_at: datetime
    end_at: datetime
    token_number: int
    status: AppointmentStatus
    source: str
    reason: str
    cancel_reason: str
    checked_in_at: datetime | None
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    doctor: DoctorBrief
    patient: PatientBrief
    visit_id: int | None = None
    invoice_id: int | None = None


class BookingConfirmationOut(BaseModel):
    clinic_name: str
    doctor_name: str
    start_at: datetime
    timezone: str
    token_number: int
    status: AppointmentStatus
    manage_code: str
    patient_name: str


class ManagedAppointmentOut(BookingConfirmationOut):
    can_cancel: bool
    clinic_phone: str
    clinic_address: str


class PublicQueueDoctor(BaseModel):
    doctor_name: str
    specialty: str
    now_serving: int | None
    waiting: list[int]
    completed_count: int


class PublicQueueOut(BaseModel):
    clinic_name: str
    date: date
    doctors: list[PublicQueueDoctor]


# ---------- visits ----------


class PrescriptionItemIn(BaseModel):
    medicine: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    dosage: Annotated[str, StringConstraints(max_length=80)] = ""
    frequency: Annotated[str, StringConstraints(max_length=80)] = ""
    duration: Annotated[str, StringConstraints(max_length=80)] = ""
    instructions: Annotated[str, StringConstraints(max_length=255)] = ""


class PrescriptionItemOut(PrescriptionItemIn, ORM):
    id: int


class Vitals(BaseModel):
    blood_pressure: Annotated[str, StringConstraints(max_length=15)] = ""
    pulse: int | None = Field(None, ge=20, le=250)
    temperature_c: float | None = Field(None, ge=30, le=45)
    weight_kg: float | None = Field(None, ge=0.5, le=400)
    spo2: int | None = Field(None, ge=50, le=100)


class VisitIn(BaseModel):
    chief_complaint: LongText = ""
    diagnosis: LongText = ""
    notes: LongText = ""
    vitals: Vitals = Vitals()
    follow_up_date: date | None = None
    items: list[PrescriptionItemIn] = Field(default_factory=list, max_length=30)


class VisitOut(ORM):
    id: int
    appointment_id: int
    chief_complaint: str
    diagnosis: str
    notes: str
    vitals: dict
    follow_up_date: date | None
    created_at: datetime
    updated_at: datetime
    items: list[PrescriptionItemOut]
    doctor: DoctorBrief
    patient: PatientBrief


# ---------- billing ----------


class InvoiceItemIn(BaseModel):
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    quantity: int = Field(1, ge=1, le=1000)
    unit_price: PositiveMoney


class InvoiceItemOut(ORM):
    id: int
    description: str
    quantity: int
    unit_price: Money


class InvoiceIn(BaseModel):
    patient_id: int
    items: list[InvoiceItemIn] = Field(min_length=1, max_length=50)
    discount: PositiveMoney = Decimal("0")
    notes: Short = ""


class PaymentIn(BaseModel):
    amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    method: PaymentMethod
    reference: Annotated[str, StringConstraints(max_length=100)] = ""


class PaymentOut(ORM):
    id: int
    amount: Money
    method: PaymentMethod
    reference: str
    paid_at: datetime


class InvoiceOut(ORM):
    id: int
    number: str
    status: str
    discount: Money
    notes: str
    created_at: datetime
    appointment_id: int | None
    patient: PatientBrief
    items: list[InvoiceItemOut]
    payments: list[PaymentOut]
    subtotal: Money
    total: Money
    paid: Money
    balance: Money


# ---------- misc ----------


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int


class NotificationOut(ORM):
    id: int
    appointment_id: int | None
    kind: str
    channel: str
    recipient: str
    subject: str
    status: str
    error: str
    created_at: datetime


class AuditOut(ORM):
    id: int
    action: str
    entity: str
    entity_id: int | None
    details: dict
    ip: str
    created_at: datetime
    user_name: str | None = None
