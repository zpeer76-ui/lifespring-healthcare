-- Life Spring Healthcare Centre — Supabase (PostgreSQL) Schema & Seed
-- Run this in your Supabase Dashboard -> SQL Editor

CREATE TABLE IF NOT EXISTS clinic_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  clinic_name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  opening_hours TEXT NOT NULL,
  map_embed_url TEXT NOT NULL DEFAULT '',
  directions_url TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  hero_image_url TEXT NOT NULL DEFAULT '',
  diagnostics_image_url TEXT NOT NULL DEFAULT '',
  manual_approval INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctors (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  qualification TEXT NOT NULL DEFAULT '',
  specialty TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  consultation_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  slot_start TEXT NOT NULL DEFAULT '09:30',
  slot_end TEXT NOT NULL DEFAULT '13:30',
  slot_duration_minutes INTEGER NOT NULL DEFAULT 20,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS diagnostic_services (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short_description TEXT NOT NULL,
  description TEXT NOT NULL,
  icon_name TEXT NOT NULL DEFAULT 'activity',
  image_url TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointments (
  id SERIAL PRIMARY KEY,
  reference_code TEXT UNIQUE NOT NULL,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  appointment_date TEXT NOT NULL,
  appointment_time TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL,
  patient_email TEXT NOT NULL DEFAULT '',
  visit_reason TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled', 'Rejected')),
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent double booking of the same doctor, date, and time for active appointments
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_slot
  ON appointments(doctor_id, appointment_date, appointment_time)
  WHERE status IN ('Pending', 'Confirmed');

CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);

CREATE TABLE IF NOT EXISTS admin_users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS faqs (
  id SERIAL PRIMARY KEY,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

-- Enable RLS on all tables (backend uses service_role key; anon clients cannot read/write directly)
ALTER TABLE clinic_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE diagnostic_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE faqs ENABLE ROW LEVEL SECURITY;

-- Seed initial data
INSERT INTO clinic_settings (
  id, clinic_name, tagline, address, phone, whatsapp_number, email,
  opening_hours, map_embed_url, directions_url, logo_url, hero_image_url,
  diagnostics_image_url, manual_approval
) VALUES (
  1,
  'Life Spring Healthcare Centre',
  'Specialist Cardiology, Gynaecology & Diagnostic Care',
  'Clinic address placeholder — update in Administrator Dashboard.',
  '+91 91494 21440',
  '919149421440',
  'appointments@healthcarecentre.example',
  'Mon – Sat: 9:30 AM – 6:30 PM | Sun: Closed',
  '',
  '',
  '',
  '/images/clinic-exterior.jpg',
  '',
  1
) ON CONFLICT (id) DO NOTHING;

INSERT INTO doctors (
  slug, name, qualification, specialty, gender, bio, photo_url,
  consultation_days, slot_start, slot_end, slot_duration_minutes, is_active, sort_order
) VALUES
(
  'dr-kaiser-habib',
  'Dr. Kaiser Habib',
  'DM Cardiology',
  'Cardiology',
  '',
  'Consultant in Cardiology providing clinical cardiac consultations and diagnostic evaluation. Approved professional biography and consultation details can be updated by the clinic administrator.',
  '/images/dr-kaiser-habib.jpg',
  '[1,2,3,4,5,6]'::jsonb,
  '09:30',
  '13:30',
  20,
  1,
  1
),
(
  'dr-shani-aalam',
  'Dr. Shani Aalam',
  '',
  'Gynaecology',
  'Male',
  'Specialist in Gynaecology providing clinical consultations and patient-centred care. Verified qualifications and professional biography can be updated by the clinic administrator.',
  '',
  '[1,2,3,4,5,6]'::jsonb,
  '14:30',
  '18:30',
  20,
  1,
  2
) ON CONFLICT (slug) DO NOTHING;

INSERT INTO diagnostic_services (
  slug, name, short_description, description, icon_name, image_url, is_active, sort_order
) VALUES
(
  'ecg',
  'ECG',
  'Electrocardiogram recording to assess heart rhythm and electrical activity.',
  'A non-invasive electrocardiogram (ECG) test used to record the electrical signals of the heart and support cardiac evaluation. Enquire with our front desk or via WhatsApp for scheduling and preparation details.',
  'activity',
  '',
  1,
  1
),
(
  'echo',
  'ECHO',
  'Echocardiography ultrasound imaging of heart chambers, valves, and blood flow.',
  'Echocardiography (ECHO) uses ultrasound imaging to visualize heart structure, chamber function, and valve movement. Contact our clinic team to confirm slot availability and preparation instructions.',
  'heart-pulse',
  '',
  1,
  2
),
(
  'blood-tests',
  'Blood Tests',
  'Clinical laboratory blood sample collection and diagnostic panels.',
  'Routine and specialist blood sample collection supporting cardiology and gynaecology consultations. Contact the clinic for fasting requirements, collection timings, and report turnaround.',
  'flask-conical',
  '',
  1,
  3
),
(
  'holter-monitoring',
  'Holter Monitoring',
  'Continuous ambulatory ECG monitoring over an extended period.',
  'Portable Holter monitoring records continuous heart rhythm activity during daily routines to help evaluate intermittent symptoms. Enquire with our clinic to arrange device fitting and scheduling.',
  'monitor-heart',
  '',
  1,
  4
) ON CONFLICT (slug) DO NOTHING;

INSERT INTO faqs (question, answer, sort_order, is_active)
SELECT * FROM (VALUES
  ('How do I book an appointment?', 'Use the Book Appointment page to choose your doctor, select an available date and time slot, and submit your contact details. You will receive a booking reference number immediately.', 1, 1),
  ('When is my appointment confirmed?', 'When manual clinic approval is active, new bookings are submitted with a Pending status and confirmed by our clinic reception team. You can also send your booking reference via WhatsApp for quick coordination.', 2, 1),
  ('Can I enquire on WhatsApp before visiting?', 'Yes. Click any Chat on WhatsApp button on the website to open a WhatsApp chat with our clinic desk with a prefilled enquiry message.', 3, 1),
  ('What diagnostic services are available at the centre?', 'Our centre offers ECG, ECHO, Blood Tests, and Holter Monitoring. Please contact us via WhatsApp or phone to confirm timings and any pre-test preparation.', 4, 1)
) AS v(question, answer, sort_order, is_active)
WHERE NOT EXISTS (SELECT 1 FROM faqs);
