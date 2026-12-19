const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { getDbAdapter } = require("./db-adapter");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const SECRET_FILE = path.join(DATA_DIR, ".session_secret");
const COOKIE_NAME = "clinic_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function getSessionSecret() {
  if (process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16) {
    return process.env.ADMIN_SESSION_SECRET;
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, "utf8").trim();
  }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

const SESSION_SECRET = getSessionSecret();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || "").split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const raw = req.headers.cookie || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function getAdminSession(req) {
  const cookies = parseCookies(req);
  return verifyToken(cookies[COOKIE_NAME]);
}

const rateStore = new Map();
function checkRateLimit(key, maxReq, windowMs) {
  const now = Date.now();
  const entry = rateStore.get(key);
  if (!entry || entry.resetAt <= now) {
    rateStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  if (entry.count >= maxReq) {
    return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true, retryAfter: 0 };
}

const dbAdapter = getDbAdapter(DATA_DIR);
let adminSeeded = false;
async function ensureAdmin() {
  if (adminSeeded) return;
  const defaultPw = process.env.ADMIN_DEFAULT_PASSWORD || "Admin@1234";
  await dbAdapter.ensureAdminSeeded(hashPassword(defaultPw));
  adminSeeded = true;
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function getTodayDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function isValidDateString(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function generateTimeSlots(start, end, duration) {
  const [sh, sm] = String(start).split(":").map(Number);
  const [eh, em] = String(end).split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN) || duration < 5) return [];
  const slots = [];
  for (let t = sh * 60 + sm; t + duration <= eh * 60 + em; t += duration) {
    slots.push(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
  }
  return slots;
}

function isPastSlotToday(dateStr, timeStr) {
  const today = getTodayDateString();
  if (dateStr < today) return true;
  if (dateStr > today) return false;
  const now = new Date();
  const [hh, mm] = timeStr.split(":").map(Number);
  return hh * 60 + mm <= now.getHours() * 60 + now.getMinutes() + 15;
}

async function sendStatusNotification(appointment, settings) {
  const result = { emailSent: false, webhookSent: false };
  const clinicName = settings.clinic_name || "Life Spring Healthcare Centre";

  if (process.env.RESEND_API_KEY && appointment.patient_email) {
    try {
      const fromEmail = process.env.RESEND_FROM_EMAIL || "appointments@resend.dev";
      const subject = `Appointment ${appointment.status}: ${appointment.reference_code} — ${clinicName}`;
      const bodyText = [
        `Hello ${appointment.patient_name},`,
        "",
        `Your appointment request at ${clinicName} has been updated to: ${appointment.status}.`,
        `Reference Number: ${appointment.reference_code}`,
        `Doctor: ${appointment.doctor_name}`,
        `Date: ${appointment.appointment_date}`,
        `Time: ${appointment.appointment_time}`,
        appointment.status === "Confirmed"
          ? "\nPlease arrive 10 minutes prior to your scheduled consultation time."
          : "",
        "",
        `Clinic Phone: ${settings.phone || ""}`,
      ].join("\n");

      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `${clinicName} <${fromEmail}>`,
          to: [appointment.patient_email],
          subject,
          text: bodyText,
        }),
      });
      if (r.ok) result.emailSent = true;
    } catch (err) {
      console.error("Resend email error:", err);
    }
  }

  if (process.env.NOTIFICATION_WEBHOOK_URL) {
    try {
      const r = await fetch(process.env.NOTIFICATION_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "appointment_status_changed",
          appointment,
          clinic: {
            name: clinicName,
            phone: settings.phone,
            whatsapp_number: settings.whatsapp_number,
          },
        }),
      });
      if (r.ok) result.webhookSent = true;
    } catch (err) {
      console.error("Webhook notification error:", err);
    }
  }

  return result;
}

const DAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

const CLEAN_ROUTES = {
  "/": "index.html",
  "/doctors": "doctors.html",
  "/services": "services.html",
  "/book": "book.html",
  "/contact": "contact.html",
  "/admin": "admin.html",
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;
  const method = req.method || "GET";

  try {
    if (pathname === "/health" && method === "GET") {
      return sendJson(res, 200, { ok: true, mode: dbAdapter.mode });
    }

    if (pathname === "/api/clinic" && method === "GET") {
      const data = await dbAdapter.getClinicData();
      return sendJson(res, 200, data);
    }

    if (pathname === "/api/slots" && method === "GET") {
      const doctorId = Number(url.searchParams.get("doctorId"));
      const date = url.searchParams.get("date") || "";
      if (!doctorId || Number.isNaN(doctorId)) {
        return sendJson(res, 400, { error: "Please select a valid doctor." });
      }
      if (!isValidDateString(date)) {
        return sendJson(res, 400, { error: "Please select a valid date." });
      }
      if (date < getTodayDateString()) {
        return sendJson(res, 200, {
          availableSlots: [],
          message: "Past dates cannot be booked. Please select today or a future date.",
        });
      }
      const doctor = await dbAdapter.getDoctorById(doctorId);
      if (!doctor || doctor.is_active !== 1) {
        return sendJson(res, 404, { error: "Selected doctor is not currently available." });
      }
      const [y, m, d] = date.split("-").map(Number);
      const dow = new Date(y, m - 1, d).getDay();
      if (!doctor.consultation_days.includes(dow)) {
        return sendJson(res, 200, {
          availableSlots: [],
          message: `${doctor.name} does not hold consultations on ${DAY_FULL[dow]}s. Please choose another day.`,
        });
      }
      const allSlots = generateTimeSlots(doctor.slot_start, doctor.slot_end, doctor.slot_duration_minutes);
      const booked = new Set(await dbAdapter.getBookedSlots(doctorId, date));
      const availableSlots = allSlots.filter((s) => !booked.has(s) && !isPastSlotToday(date, s));
      return sendJson(res, 200, {
        availableSlots,
        message: availableSlots.length === 0 ? "No remaining slots are available for this date." : undefined,
      });
    }

    if (pathname === "/api/appointments/status" && method === "GET") {
      const ref = String(url.searchParams.get("ref") || "").trim();
      const phone = String(url.searchParams.get("phone") || "").replace(/\D/g, "");
      if (!ref || phone.length < 4) {
        return sendJson(res, 400, { error: "Please enter both your Reference Number and Phone Number." });
      }
      const apt = await dbAdapter.getAppointmentByRef(ref);
      const aptPhoneDigits = apt ? String(apt.patient_phone || "").replace(/\D/g, "") : "";
      if (!apt || !aptPhoneDigits.endsWith(phone.slice(-6))) {
        return sendJson(res, 404, { error: "No matching appointment found. Check your Reference Number and Phone Number." });
      }
      return sendJson(res, 200, {
        appointment: {
          reference_code: apt.reference_code,
          status: apt.status,
          doctor_name: apt.doctor_name,
          doctor_specialty: apt.doctor_specialty,
          appointment_date: apt.appointment_date,
          appointment_time: apt.appointment_time,
          patient_name: apt.patient_name,
        },
      });
    }

    if (pathname === "/api/appointments" && method === "POST") {
      const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
      const rate = checkRateLimit(`book:${ip}`, 10, 60 * 1000);
      if (!rate.allowed) {
        return sendJson(res, 429, { error: `Too many requests. Please wait ${rate.retryAfter}s.` });
      }
      const body = await readJsonBody(req);
      if (typeof body.website === "string" && body.website.trim().length > 0) {
        return sendJson(res, 400, { error: "Submission rejected." });
      }
      const doctorId = Number(body.doctorId);
      const appointmentDate = String(body.appointmentDate || "").trim();
      const appointmentTime = String(body.appointmentTime || "").trim();
      const patientName = String(body.patientName || "").trim();
      const patientPhone = String(body.patientPhone || "").trim();
      const patientEmail = String(body.patientEmail || "").trim();
      const visitReason = String(body.visitReason || "").trim();
      const notes = String(body.notes || "").trim().slice(0, 500);

      if (!doctorId || Number.isNaN(doctorId)) return sendJson(res, 400, { error: "Please select a doctor." });
      if (!isValidDateString(appointmentDate) || appointmentDate < getTodayDateString()) {
        return sendJson(res, 400, { error: "Please choose today or a valid future date." });
      }
      if (!/^\d{2}:\d{2}$/.test(appointmentTime)) {
        return sendJson(res, 400, { error: "Please select a valid appointment time." });
      }
      if (patientName.length < 2 || patientName.length > 100) {
        return sendJson(res, 400, { error: "Please enter the patient's full name." });
      }
      const phoneDigits = patientPhone.replace(/\D/g, "");
      if (phoneDigits.length < 7 || phoneDigits.length > 15) {
        return sendJson(res, 400, { error: "Please enter a valid phone number (7–15 digits)." });
      }
      if (patientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patientEmail)) {
        return sendJson(res, 400, { error: "Please enter a valid email address or leave it blank." });
      }
      if (!visitReason) return sendJson(res, 400, { error: "Please select a reason for the visit." });

      const doctor = await dbAdapter.getDoctorById(doctorId);
      if (!doctor || doctor.is_active !== 1) return sendJson(res, 404, { error: "Selected doctor is not available." });
      const [y, m, d] = appointmentDate.split("-").map(Number);
      if (!doctor.consultation_days.includes(new Date(y, m - 1, d).getDay())) {
        return sendJson(res, 400, { error: `${doctor.name} is not available on the selected day.` });
      }
      const validSlots = generateTimeSlots(doctor.slot_start, doctor.slot_end, doctor.slot_duration_minutes);
      if (!validSlots.includes(appointmentTime)) {
        return sendJson(res, 400, { error: "Selected time slot is outside consultation hours." });
      }
      if (isPastSlotToday(appointmentDate, appointmentTime)) {
        return sendJson(res, 400, { error: "This time slot has already passed." });
      }

      const settings = await dbAdapter.getSettings();
      const status = settings.manual_approval === 1 ? "Pending" : "Confirmed";
      const referenceCode = `APT-${appointmentDate.replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

      try {
        const appointment = await dbAdapter.createAppointment({
          reference_code: referenceCode,
          doctor_id: doctorId,
          appointment_date: appointmentDate,
          appointment_time: appointmentTime,
          patient_name: patientName,
          patient_phone: patientPhone,
          patient_email: patientEmail,
          visit_reason: visitReason,
          notes,
          status,
        });

        return sendJson(res, 201, {
          appointment,
          message:
            status === "Pending"
              ? "Appointment request submitted — awaiting confirmation."
              : "Your appointment is confirmed.",
        });
      } catch (err) {
        if (err.code === "DOUBLE_BOOKING") {
          return sendJson(res, 409, {
            error: "This appointment slot was just booked by another patient. Please select a different time.",
          });
        }
        throw err;
      }
    }

    // Admin Auth
    if (pathname === "/api/admin/login" && method === "POST") {
      await ensureAdmin();
      const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
      const rate = checkRateLimit(`login:${ip}`, 10, 5 * 60 * 1000);
      if (!rate.allowed) return sendJson(res, 429, { error: `Too many login attempts. Wait ${rate.retryAfter}s.` });
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      const user = await dbAdapter.getAdminByUsername(username);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { error: "Invalid username or password." });
      }
      const token = signToken({ userId: user.id, username: user.username, exp: Date.now() + SESSION_TTL_MS });
      return sendJson(
        res,
        200,
        { authenticated: true, username: user.username },
        {
          "Set-Cookie": `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        }
      );
    }

    if (pathname === "/api/admin/logout" && method === "POST") {
      return sendJson(
        res,
        200,
        { authenticated: false },
        { "Set-Cookie": `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0` }
      );
    }

    if (pathname === "/api/admin/me" && method === "GET") {
      const session = getAdminSession(req);
      if (!session) return sendJson(res, 401, { authenticated: false });
      return sendJson(res, 200, { authenticated: true, username: session.username });
    }

    if (pathname.startsWith("/api/admin/")) {
      const session = getAdminSession(req);
      if (!session) return sendJson(res, 401, { error: "Unauthorized" });

      if (pathname === "/api/admin/password" && method === "POST") {
        const body = await readJsonBody(req);
        const currentPassword = String(body.currentPassword || "");
        const newPassword = String(body.newPassword || "");
        if (newPassword.length < 8) return sendJson(res, 400, { error: "New password must be at least 8 characters." });
        const user = await dbAdapter.getAdminByUsername(session.username);
        if (!user || !verifyPassword(currentPassword, user.password_hash)) {
          return sendJson(res, 400, { error: "Current password is incorrect." });
        }
        await dbAdapter.updateAdminPassword(user.id, hashPassword(newPassword));
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === "/api/admin/appointments" && method === "GET") {
        const appointments = await dbAdapter.getAppointments({
          status: url.searchParams.get("status"),
          doctorId: url.searchParams.get("doctorId"),
          date: url.searchParams.get("date"),
          search: url.searchParams.get("search"),
        });
        return sendJson(res, 200, { appointments });
      }

      const aptMatch = pathname.match(/^\/api\/admin\/appointments\/(\d+)$/);
      if (aptMatch && method === "PATCH") {
        const id = Number(aptMatch[1]);
        const body = await readJsonBody(req);
        const allowed = ["Pending", "Confirmed", "Completed", "Cancelled", "Rejected"];
        if (!allowed.includes(body.status)) return sendJson(res, 400, { error: "Invalid status." });
        try {
          const updated = await dbAdapter.updateAppointmentStatus(id, body.status);
          if (!updated) return sendJson(res, 404, { error: "Appointment not found." });
          const settings = await dbAdapter.getSettings();
          const notifications = await sendStatusNotification(updated, settings);
          return sendJson(res, 200, { appointment: updated, notifications });
        } catch (err) {
          if (err.code === "DOUBLE_BOOKING") {
            return sendJson(res, 409, { error: "Another active booking already occupies this slot." });
          }
          throw err;
        }
      }

      if (pathname === "/api/admin/doctors" && method === "GET") {
        return sendJson(res, 200, { doctors: await dbAdapter.getAllDoctors() });
      }

      const docMatch = pathname.match(/^\/api\/admin\/doctors\/(\d+)$/);
      if (docMatch && method === "PATCH") {
        const id = Number(docMatch[1]);
        const body = await readJsonBody(req);
        const updated = await dbAdapter.updateDoctor(id, body);
        if (!updated) return sendJson(res, 404, { error: "Doctor not found." });
        return sendJson(res, 200, { doctor: updated });
      }

      if (pathname === "/api/admin/services" && method === "GET") {
        return sendJson(res, 200, { services: await dbAdapter.getAllServices() });
      }

      const svcMatch = pathname.match(/^\/api\/admin\/services\/(\d+)$/);
      if (svcMatch && method === "PATCH") {
        const id = Number(svcMatch[1]);
        const body = await readJsonBody(req);
        const updated = await dbAdapter.updateService(id, body);
        if (!updated) return sendJson(res, 404, { error: "Service not found." });
        return sendJson(res, 200, { service: updated });
      }

      if (pathname === "/api/admin/settings" && method === "GET") {
        return sendJson(res, 200, { settings: await dbAdapter.getSettings() });
      }

      if (pathname === "/api/admin/settings" && method === "PATCH") {
        const body = await readJsonBody(req);
        return sendJson(res, 200, { settings: await dbAdapter.updateSettings(body) });
      }
    }

    // Static file serving
    const mapped = CLEAN_ROUTES[pathname] || pathname.replace(/^\/+/, "");
    const safePath = path.normalize(path.join(PUBLIC_DIR, mapped));
    if (!safePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }

    if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      return fs.createReadStream(safePath).pipe(res);
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    console.error("Server error:", err);
    sendJson(res, 500, { error: "Internal server error." });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Life Spring Healthcare Centre (${dbAdapter.mode}) running on 0.0.0.0:${PORT}`);
});
