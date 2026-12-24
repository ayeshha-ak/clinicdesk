export type Role = "owner" | "doctor" | "receptionist";

export type AppointmentStatus =
  | "booked"
  | "confirmed"
  | "checked_in"
  | "in_consultation"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Clinic {
  id: number;
  name: string;
  slug: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  timezone: string;
  currency: string;
  booking_enabled: boolean;
  booking_days_ahead: number;
  reminder_hours: number;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  last_login_at: string | null;
  doctor_id: number | null;
}

export interface Me {
  user: User;
  clinic: Clinic;
}

export interface Availability {
  id?: number;
  weekday: number;
  start_time: string;
  end_time: string;
}

export interface TimeOff {
  id: number;
  start_date: string;
  end_date: string;
  reason: string;
}

export interface Doctor {
  id: number;
  full_name: string;
  specialty: string;
  qualifications: string;
  bio: string;
  consultation_fee: number;
  slot_minutes: number;
  color: string;
  is_active: boolean;
  user_id: number | null;
  availability: Availability[];
  time_off: TimeOff[];
}

export interface PatientBrief {
  id: number;
  mrn: string;
  full_name: string;
  phone: string;
}

export interface Patient extends PatientBrief {
  email: string;
  gender: string;
  date_of_birth: string | null;
  blood_group: string;
  allergies: string;
  notes: string;
  created_at: string;
}

export interface Appointment {
  id: number;
  day: string;
  start_at: string;
  end_at: string;
  token_number: number;
  status: AppointmentStatus;
  source: "online" | "staff" | "walk_in";
  reason: string;
  cancel_reason: string;
  checked_in_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  doctor: { id: number; full_name: string; specialty: string; color: string };
  patient: PatientBrief;
  visit_id: number | null;
  invoice_id: number | null;
}

export interface PrescriptionItem {
  id?: number;
  medicine: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface Vitals {
  blood_pressure: string;
  pulse: number | null;
  temperature_c: number | null;
  weight_kg: number | null;
  spo2: number | null;
}

export interface Visit {
  id: number;
  appointment_id: number;
  chief_complaint: string;
  diagnosis: string;
  notes: string;
  vitals: Partial<Vitals>;
  follow_up_date: string | null;
  created_at: string;
  updated_at: string;
  items: PrescriptionItem[];
}

export interface Payment {
  id: number;
  amount: number;
  method: "cash" | "card" | "bank_transfer" | "mobile_wallet";
  reference: string;
  paid_at: string;
}

export interface Invoice {
  id: number;
  number: string;
  status: "unpaid" | "partial" | "paid" | "void";
  discount: number;
  notes: string;
  created_at: string;
  appointment_id: number | null;
  patient: PatientBrief;
  items: { id: number; description: string; quantity: number; unit_price: number }[];
  payments: Payment[];
  subtotal: number;
  total: number;
  paid: number;
  balance: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface PublicDoctor {
  id: number;
  full_name: string;
  specialty: string;
  qualifications: string;
  bio: string;
  consultation_fee: number;
  slot_minutes: number;
  color: string;
}

export interface PublicClinic {
  name: string;
  slug: string;
  phone: string;
  address: string;
  city: string;
  timezone: string;
  currency: string;
  booking_enabled: boolean;
  booking_days_ahead: number;
  doctors: PublicDoctor[];
}

export interface BookingConfirmation {
  clinic_name: string;
  doctor_name: string;
  start_at: string;
  timezone: string;
  token_number: number;
  status: AppointmentStatus;
  manage_code: string;
  patient_name: string;
}

export interface ManagedAppointment extends BookingConfirmation {
  can_cancel: boolean;
  clinic_phone: string;
  clinic_address: string;
}
