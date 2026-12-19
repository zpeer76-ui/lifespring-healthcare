const fs = require("node:fs");
const path = require("node:path");

function mapDoctorRow(row) {
  let days = [1, 2, 3, 4, 5, 6];
  if (Array.isArray(row.consultation_days)) {
    days = row.consultation_days.map(Number);
  } else {
    try {
      const parsed = JSON.parse(row.consultation_days || "[]");
      if (Array.isArray(parsed)) days = parsed.map(Number);
    } catch {}
  }
  return { ...row, consultation_days: days };
}

function createSupabaseAdapter(supabaseUrl, serviceKey) {
  const baseUrl = supabaseUrl.replace(/\/+$/, "");

  async function sbFetch(pathWithQuery, options = {}) {
    const res = await fetch(`${baseUrl}/rest/v1/${pathWithQuery}`, {
      ...options,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!res.ok) {
      const err = new Error(
        (json && (json.message || json.error)) || `Supabase HTTP ${res.status}`
      );
      err.status = res.status;
      err.code = json && json.code;
      throw err;
    }
    return json;
  }

  return {
    mode: "supabase",

    async ensureAdminSeeded(defaultPasswordHash) {
      const existing = await sbFetch("admin_users?select=id&limit=1");
      if (!existing || existing.length === 0) {
        await sbFetch("admin_users", {
          method: "POST",
          body: JSON.stringify({
            username: "admin",
            password_hash: defaultPasswordHash,
          }),
        });
      }
    },

    async getClinicData() {
      const [settingsArr, doctors, services, faqs] = await Promise.all([
        sbFetch("clinic_settings?id=eq.1&limit=1"),
        sbFetch("doctors?is_active=eq.1&order=sort_order.asc,id.asc"),
        sbFetch("diagnostic_services?is_active=eq.1&order=sort_order.asc,id.asc"),
        sbFetch("faqs?is_active=eq.1&order=sort_order.asc,id.asc"),
      ]);
      return {
        settings: settingsArr[0] || {},
        doctors: doctors.map(mapDoctorRow),
        services,
        faqs,
      };
    },

    async getDoctorById(id) {
      const rows = await sbFetch(`doctors?id=eq.${Number(id)}&limit=1`);
      return rows[0] ? mapDoctorRow(rows[0]) : null;
    },

    async getAppointmentByRef(ref) {
      const rows = await sbFetch(
        `appointments?reference_code=eq.${encodeURIComponent(ref)}&select=*,doctors(name,specialty)&limit=1`
      );
      if (!rows || !rows[0]) return null;
      const r = rows[0];
      return {
        ...r,
        doctor_name: r.doctors ? r.doctors.name : "",
        doctor_specialty: r.doctors ? r.doctors.specialty : "",
      };
    },

    async getBookedSlots(doctorId, date) {
      const rows = await sbFetch(
        `appointments?select=appointment_time&doctor_id=eq.${Number(doctorId)}&appointment_date=eq.${encodeURIComponent(date)}&status=in.(Pending,Confirmed)`
      );
      return rows.map((r) => r.appointment_time);
    },

    async getSettings() {
      const rows = await sbFetch("clinic_settings?id=eq.1&limit=1");
      return rows[0] || {};
    },

    async createAppointment(input) {
      try {
        const rows = await sbFetch("appointments?select=*,doctors(name,specialty)", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(input),
        });
        const row = rows[0];
        return {
          ...row,
          doctor_name: row.doctors ? row.doctors.name : "",
          doctor_specialty: row.doctors ? row.doctors.specialty : "",
        };
      } catch (err) {
        if (err.code === "23505" || String(err.message).includes("idx_unique_active_slot")) {
          const dup = new Error("DOUBLE_BOOKING");
          dup.code = "DOUBLE_BOOKING";
          throw dup;
        }
        throw err;
      }
    },

    async getAdminByUsername(username) {
      const rows = await sbFetch(
        `admin_users?username=eq.${encodeURIComponent(username)}&limit=1`
      );
      return rows[0] || null;
    },

    async updateAdminPassword(userId, newHash) {
      await sbFetch(`admin_users?id=eq.${Number(userId)}`, {
        method: "PATCH",
        body: JSON.stringify({ password_hash: newHash }),
      });
    },

    async getAppointments({ status, doctorId, date, search }) {
      const params = [
        "select=*,doctors(name,specialty)",
        "order=appointment_date.desc,appointment_time.asc,created_at.desc",
      ];
      if (status && status !== "All") params.push(`status=eq.${encodeURIComponent(status)}`);
      if (doctorId) params.push(`doctor_id=eq.${Number(doctorId)}`);
      if (date) params.push(`appointment_date=eq.${encodeURIComponent(date)}`);
      if (search && search.trim()) {
        const q = encodeURIComponent(`*${search.trim()}*`);
        params.push(`or=(reference_code.ilike.${q},patient_name.ilike.${q},patient_phone.ilike.${q})`);
      }
      const rows = await sbFetch(`appointments?${params.join("&")}`);
      return rows.map((r) => ({
        ...r,
        doctor_name: r.doctors ? r.doctors.name : "",
        doctor_specialty: r.doctors ? r.doctors.specialty : "",
      }));
    },

    async updateAppointmentStatus(id, status) {
      try {
        const rows = await sbFetch(
          `appointments?id=eq.${Number(id)}&select=*,doctors(name,specialty)`,
          {
            method: "PATCH",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
          }
        );
        if (!rows || rows.length === 0) return null;
        const row = rows[0];
        return {
          ...row,
          doctor_name: row.doctors ? row.doctors.name : "",
          doctor_specialty: row.doctors ? row.doctors.specialty : "",
        };
      } catch (err) {
        if (err.code === "23505" || String(err.message).includes("idx_unique_active_slot")) {
          const dup = new Error("DOUBLE_BOOKING");
          dup.code = "DOUBLE_BOOKING";
          throw dup;
        }
        throw err;
      }
    },

    async getAllDoctors() {
      const rows = await sbFetch("doctors?order=sort_order.asc,id.asc");
      return rows.map(mapDoctorRow);
    },

    async updateDoctor(id, data) {
      const payload = { ...data, updated_at: new Date().toISOString() };
      const rows = await sbFetch(`doctors?id=eq.${Number(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      return rows[0] ? mapDoctorRow(rows[0]) : null;
    },

    async getAllServices() {
      return sbFetch("diagnostic_services?order=sort_order.asc,id.asc");
    },

    async updateService(id, data) {
      const payload = { ...data, updated_at: new Date().toISOString() };
      const rows = await sbFetch(`diagnostic_services?id=eq.${Number(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      return rows[0] || null;
    },

    async updateSettings(data) {
      const payload = { ...data, updated_at: new Date().toISOString() };
      const rows = await sbFetch("clinic_settings?id=eq.1", {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      return rows[0] || {};
    },
  };
}

function createSqliteAdapter(dataDir) {
  const { DatabaseSync } = require("node:sqlite");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "healthcare.db"));
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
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
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      qualification TEXT NOT NULL DEFAULT '',
      specialty TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      consultation_days TEXT NOT NULL DEFAULT '[1,2,3,4,5,6]',
      slot_start TEXT NOT NULL DEFAULT '09:30',
      slot_end TEXT NOT NULL DEFAULT '13:30',
      slot_duration_minutes INTEGER NOT NULL DEFAULT 20,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diagnostic_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      short_description TEXT NOT NULL,
      description TEXT NOT NULL,
      icon_name TEXT NOT NULL DEFAULT 'activity',
      image_url TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_slot
      ON appointments(doctor_id, appointment_date, appointment_time)
      WHERE status IN ('Pending', 'Confirmed');

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );
  `);

  const now = new Date().toISOString();
  if (db.prepare("SELECT COUNT(*) as c FROM clinic_settings").get().c === 0) {
    db.prepare(`
      INSERT INTO clinic_settings (
        id, clinic_name, tagline, address, phone, whatsapp_number, email,
        opening_hours, map_embed_url, directions_url, logo_url, hero_image_url,
        diagnostics_image_url, manual_approval, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      1,
      "Life Spring Healthcare Centre",
      "Specialist Cardiology, Gynaecology & Diagnostic Care",
      "Clinic address placeholder — update in Administrator Dashboard.",
      "+91 91494 21440",
      "919149421440",
      "appointments@healthcarecentre.example",
      "Mon – Sat: 9:30 AM – 6:30 PM | Sun: Closed",
      "", "", "", "/images/clinic-exterior.jpg", "", 1, now
    );
  }

  if (db.prepare("SELECT COUNT(*) as c FROM doctors").get().c === 0) {
    const ins = db.prepare(`
      INSERT INTO doctors (
        slug, name, qualification, specialty, gender, bio, photo_url,
        consultation_days, slot_start, slot_end, slot_duration_minutes,
        is_active, sort_order, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    ins.run(
      "dr-kaiser-habib", "Dr. Kaiser Habib", "DM Cardiology", "Cardiology", "",
      "Consultant in Cardiology providing clinical cardiac consultations and diagnostic evaluation. Approved professional biography and consultation details can be updated by the clinic administrator.",
      "/images/dr-kaiser-habib.jpg", "[1,2,3,4,5,6]", "09:30", "13:30", 20, 1, 1, now
    );
    ins.run(
      "dr-shani-aalam", "Dr. Shani Aalam", "", "Gynaecology", "Male",
      "Specialist in Gynaecology providing clinical consultations and patient-centred care. Verified qualifications and professional biography can be updated by the clinic administrator.",
      "", "[1,2,3,4,5,6]", "14:30", "18:30", 20, 1, 2, now
    );
  }

  if (db.prepare("SELECT COUNT(*) as c FROM diagnostic_services").get().c === 0) {
    const ins = db.prepare(`
      INSERT INTO diagnostic_services (
        slug, name, short_description, description, icon_name, image_url, is_active, sort_order, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    ins.run("ecg", "ECG", "Electrocardiogram recording to assess heart rhythm and electrical activity.", "A non-invasive electrocardiogram (ECG) test used to record the electrical signals of the heart and support cardiac evaluation. Enquire with our front desk or via WhatsApp for scheduling and preparation details.", "activity", "", 1, 1, now);
    ins.run("echo", "ECHO", "Echocardiography ultrasound imaging of heart chambers, valves, and blood flow.", "Echocardiography (ECHO) uses ultrasound imaging to visualize heart structure, chamber function, and valve movement. Contact our clinic team to confirm slot availability and preparation instructions.", "heart-pulse", "", 1, 2, now);
    ins.run("blood-tests", "Blood Tests", "Clinical laboratory blood sample collection and diagnostic panels.", "Routine and specialist blood sample collection supporting cardiology and gynaecology consultations. Contact the clinic for fasting requirements, collection timings, and report turnaround.", "flask-conical", "", 1, 3, now);
    ins.run("holter-monitoring", "Holter Monitoring", "Continuous ambulatory ECG monitoring over an extended period.", "Portable Holter monitoring records continuous heart rhythm activity during daily routines to help evaluate intermittent symptoms. Enquire with our clinic to arrange device fitting and scheduling.", "monitor-heart", "", 1, 4, now);
  }

  if (db.prepare("SELECT COUNT(*) as c FROM faqs").get().c === 0) {
    const ins = db.prepare("INSERT INTO faqs (question, answer, sort_order, is_active) VALUES (?, ?, ?, ?)");
    ins.run("How do I book an appointment?", "Use the Book Appointment page to choose your doctor, select an available date and time slot, and submit your contact details. You will receive a booking reference number immediately.", 1, 1);
    ins.run("When is my appointment confirmed?", "When manual clinic approval is active, new bookings are submitted with a Pending status and confirmed by our clinic reception team. You can also send your booking reference via WhatsApp for quick coordination.", 2, 1);
    ins.run("Can I enquire on WhatsApp before visiting?", "Yes. Click any Chat on WhatsApp button on the website to open a WhatsApp chat with our clinic desk with a prefilled enquiry message.", 3, 1);
    ins.run("What diagnostic services are available at the centre?", "Our centre offers ECG, ECHO, Blood Tests, and Holter Monitoring. Please contact us via WhatsApp or phone to confirm timings and any pre-test preparation.", 4, 1);
  }

  return {
    mode: "sqlite",

    async ensureAdminSeeded(defaultPasswordHash) {
      if (db.prepare("SELECT COUNT(*) as c FROM admin_users").get().c === 0) {
        db.prepare("INSERT INTO admin_users (username, password_hash, created_at) VALUES (?, ?, ?)").run(
          "admin", defaultPasswordHash, new Date().toISOString()
        );
      }
    },

    async getClinicData() {
      return {
        settings: { ...db.prepare("SELECT * FROM clinic_settings WHERE id = 1").get() },
        doctors: db.prepare("SELECT * FROM doctors WHERE is_active = 1 ORDER BY sort_order ASC, id ASC").all().map(mapDoctorRow),
        services: db.prepare("SELECT * FROM diagnostic_services WHERE is_active = 1 ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r })),
        faqs: db.prepare("SELECT * FROM faqs WHERE is_active = 1 ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r })),
      };
    },

    async getDoctorById(id) {
      const row = db.prepare("SELECT * FROM doctors WHERE id = ?").get(id);
      return row ? mapDoctorRow(row) : null;
    },

    async getAppointmentByRef(ref) {
      const row = db.prepare(`
        SELECT a.*, d.name as doctor_name, d.specialty as doctor_specialty
        FROM appointments a JOIN doctors d ON a.doctor_id = d.id
        WHERE UPPER(a.reference_code) = UPPER(?)
      `).get(ref);
      return row ? { ...row } : null;
    },

    async getBookedSlots(doctorId, date) {
      return db
        .prepare("SELECT appointment_time FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND status IN ('Pending', 'Confirmed')")
        .all(doctorId, date)
        .map((r) => r.appointment_time);
    },

    async getSettings() {
      return { ...db.prepare("SELECT * FROM clinic_settings WHERE id = 1").get() };
    },

    async createAppointment(input) {
      const t = new Date().toISOString();
      try {
        const res = db.prepare(`
          INSERT INTO appointments (
            reference_code, doctor_id, appointment_date, appointment_time,
            patient_name, patient_phone, patient_email, visit_reason,
            notes, status, admin_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)
        `).run(
          input.reference_code, input.doctor_id, input.appointment_date, input.appointment_time,
          input.patient_name, input.patient_phone, input.patient_email, input.visit_reason,
          input.notes, input.status, t, t
        );
        return {
          ...db.prepare(`
            SELECT a.*, d.name as doctor_name, d.specialty as doctor_specialty
            FROM appointments a JOIN doctors d ON a.doctor_id = d.id WHERE a.id = ?
          `).get(Number(res.lastInsertRowid)),
        };
      } catch (err) {
        if (String(err.message).includes("UNIQUE constraint failed")) {
          const dup = new Error("DOUBLE_BOOKING");
          dup.code = "DOUBLE_BOOKING";
          throw dup;
        }
        throw err;
      }
    },

    async getAdminByUsername(username) {
      const row = db.prepare("SELECT * FROM admin_users WHERE username = ?").get(username);
      return row ? { ...row } : null;
    },

    async updateAdminPassword(userId, newHash) {
      db.prepare("UPDATE admin_users SET password_hash = ? WHERE id = ?").run(newHash, userId);
    },

    async getAppointments({ status, doctorId, date, search }) {
      const conds = [];
      const params = [];
      if (status && status !== "All") { conds.push("a.status = ?"); params.push(status); }
      if (doctorId) { conds.push("a.doctor_id = ?"); params.push(Number(doctorId)); }
      if (date) { conds.push("a.appointment_date = ?"); params.push(date); }
      if (search && search.trim()) {
        const q = `%${search.trim()}%`;
        conds.push("(a.reference_code LIKE ? OR a.patient_name LIKE ? OR a.patient_phone LIKE ?)");
        params.push(q, q, q);
      }
      const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
      return db.prepare(`
        SELECT a.*, d.name as doctor_name, d.specialty as doctor_specialty
        FROM appointments a JOIN doctors d ON a.doctor_id = d.id
        ${where}
        ORDER BY a.appointment_date DESC, a.appointment_time ASC, a.created_at DESC
      `).all(...params).map((r) => ({ ...r }));
    },

    async updateAppointmentStatus(id, status) {
      try {
        db.prepare("UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?").run(
          status, new Date().toISOString(), id
        );
        const row = db.prepare(`
          SELECT a.*, d.name as doctor_name, d.specialty as doctor_specialty
          FROM appointments a JOIN doctors d ON a.doctor_id = d.id WHERE a.id = ?
        `).get(id);
        return row ? { ...row } : null;
      } catch (err) {
        if (String(err.message).includes("UNIQUE constraint failed")) {
          const dup = new Error("DOUBLE_BOOKING");
          dup.code = "DOUBLE_BOOKING";
          throw dup;
        }
        throw err;
      }
    },

    async getAllDoctors() {
      return db.prepare("SELECT * FROM doctors ORDER BY sort_order ASC, id ASC").all().map(mapDoctorRow);
    },

    async updateDoctor(id, body) {
      const cur = db.prepare("SELECT * FROM doctors WHERE id = ?").get(id);
      if (!cur) return null;
      db.prepare(`
        UPDATE doctors SET name = ?, qualification = ?, specialty = ?, gender = ?,
        bio = ?, photo_url = ?, consultation_days = ?, slot_start = ?, slot_end = ?,
        slot_duration_minutes = ?, updated_at = ? WHERE id = ?
      `).run(
        typeof body.name === "string" ? body.name.trim() : cur.name,
        typeof body.qualification === "string" ? body.qualification.trim() : cur.qualification,
        typeof body.specialty === "string" ? body.specialty.trim() : cur.specialty,
        typeof body.gender === "string" ? body.gender.trim() : cur.gender,
        typeof body.bio === "string" ? body.bio.trim() : cur.bio,
        typeof body.photo_url === "string" ? body.photo_url.trim() : cur.photo_url,
        Array.isArray(body.consultation_days) ? JSON.stringify(body.consultation_days.map(Number)) : cur.consultation_days,
        typeof body.slot_start === "string" ? body.slot_start : cur.slot_start,
        typeof body.slot_end === "string" ? body.slot_end : cur.slot_end,
        typeof body.slot_duration_minutes === "number" ? body.slot_duration_minutes : cur.slot_duration_minutes,
        new Date().toISOString(),
        id
      );
      return mapDoctorRow(db.prepare("SELECT * FROM doctors WHERE id = ?").get(id));
    },

    async getAllServices() {
      return db.prepare("SELECT * FROM diagnostic_services ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r }));
    },

    async updateService(id, body) {
      const cur = db.prepare("SELECT * FROM diagnostic_services WHERE id = ?").get(id);
      if (!cur) return null;
      db.prepare(`
        UPDATE diagnostic_services SET short_description = ?, description = ?, image_url = ?, updated_at = ? WHERE id = ?
      `).run(
        typeof body.short_description === "string" ? body.short_description.trim() : cur.short_description,
        typeof body.description === "string" ? body.description.trim() : cur.description,
        typeof body.image_url === "string" ? body.image_url.trim() : cur.image_url,
        new Date().toISOString(),
        id
      );
      return { ...db.prepare("SELECT * FROM diagnostic_services WHERE id = ?").get(id) };
    },

    async updateSettings(body) {
      const cur = db.prepare("SELECT * FROM clinic_settings WHERE id = 1").get();
      const wa = typeof body.whatsapp_number === "string" ? body.whatsapp_number.replace(/\D/g, "") : cur.whatsapp_number;
      db.prepare(`
        UPDATE clinic_settings SET
          clinic_name = ?, tagline = ?, address = ?, phone = ?, whatsapp_number = ?,
          email = ?, opening_hours = ?, map_embed_url = ?, directions_url = ?,
          logo_url = ?, hero_image_url = ?, diagnostics_image_url = ?,
          manual_approval = ?, updated_at = ?
        WHERE id = 1
      `).run(
        typeof body.clinic_name === "string" ? body.clinic_name.trim() : cur.clinic_name,
        typeof body.tagline === "string" ? body.tagline.trim() : cur.tagline,
        typeof body.address === "string" ? body.address.trim() : cur.address,
        typeof body.phone === "string" ? body.phone.trim() : cur.phone,
        wa,
        typeof body.email === "string" ? body.email.trim() : cur.email,
        typeof body.opening_hours === "string" ? body.opening_hours.trim() : cur.opening_hours,
        typeof body.map_embed_url === "string" ? body.map_embed_url.trim() : cur.map_embed_url,
        typeof body.directions_url === "string" ? body.directions_url.trim() : cur.directions_url,
        typeof body.logo_url === "string" ? body.logo_url.trim() : cur.logo_url,
        typeof body.hero_image_url === "string" ? body.hero_image_url.trim() : cur.hero_image_url,
        typeof body.diagnostics_image_url === "string" ? body.diagnostics_image_url.trim() : cur.diagnostics_image_url,
        typeof body.manual_approval === "number" ? (body.manual_approval ? 1 : 0) : cur.manual_approval,
        new Date().toISOString()
      );
      return { ...db.prepare("SELECT * FROM clinic_settings WHERE id = 1").get() };
    },
  };
}

function getDbAdapter(dataDir) {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createSupabaseAdapter(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return createSqliteAdapter(dataDir);
}

module.exports = { getDbAdapter };
