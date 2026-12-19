(async function () {
  const app = window.ClinicApp;
  const esc = app.escapeHtml;
  const { settings, doctors } = await app.loadClinicData();
  app.renderShell(settings, "/book");

  const params = new URLSearchParams(window.location.search);
  const preselected = Number(params.get("doctor"));
  const today = app.getTodayDateString();

  const state = {
    doctorId: doctors.some((d) => d.id === preselected) ? preselected : doctors[0]?.id || 0,
    appointmentDate: today,
    availableSlots: [],
    appointmentTime: "",
    patientName: "",
    patientPhone: "",
    patientEmail: "",
    visitReason: "New Consultation",
    notes: "",
    website: "",
    reviewMode: false,
    confirmed: null,
  };

  const container = document.getElementById("booking-container");

  async function loadSlots() {
    const slotsEl = document.getElementById("slots-area");
    if (!slotsEl) return;
    slotsEl.innerHTML = `<div class="alert alert-info">Loading available slots...</div>`;
    state.appointmentTime = "";
    try {
      const res = await fetch(
        `/api/slots?doctorId=${encodeURIComponent(state.doctorId)}&date=${encodeURIComponent(state.appointmentDate)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        slotsEl.innerHTML = `<div class="alert alert-error">${esc(data.error || "Unable to load slots.")}</div>`;
        return;
      }
      state.availableSlots = data.availableSlots || [];
      if (state.availableSlots.length === 0) {
        slotsEl.innerHTML = `<div class="alert alert-warn">${esc(data.message || "No slots available for this date.")}</div>`;
        return;
      }
      slotsEl.innerHTML = `<div class="slot-grid">${state.availableSlots
        .map(
          (s) =>
            `<button type="button" class="slot-btn ${s === state.appointmentTime ? "selected" : ""}" data-slot="${s}">${esc(app.formatTime12h(s))}</button>`
        )
        .join("")}</div>`;

      slotsEl.querySelectorAll(".slot-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.appointmentTime = btn.getAttribute("data-slot");
          slotsEl.querySelectorAll(".slot-btn").forEach((b) => b.classList.remove("selected"));
          btn.classList.add("selected");
        });
      });
    } catch {
      slotsEl.innerHTML = `<div class="alert alert-error">Network error loading slots. Please try again.</div>`;
    }
  }

  function render() {
    if (state.confirmed) {
      const { appointment, message } = state.confirmed;
      const badgeClass = appointment.status === "Pending" ? "badge-amber" : "badge-teal";
      const waMsg = `Hello, I have submitted an appointment request at your healthcare centre.\nReference: ${appointment.reference_code}\nDoctor: ${appointment.doctor_name}\nDate: ${app.formatDateReadable(appointment.appointment_date)}\nTime: ${app.formatTime12h(appointment.appointment_time)}\nCurrent Status: ${appointment.status}`;

      container.innerHTML = `
        <div class="card" style="max-width:680px;margin:0 auto;">
          <span class="badge ${badgeClass}">Status: ${esc(appointment.status)}</span>
          <h2 style="margin:0.75rem 0 0.35rem;font-size:1.6rem;">${esc(message)}</h2>
          <p style="margin:0 0 1.25rem;font-size:0.9rem;color:var(--text-muted);">
            Save your reference number for your visit or clinic enquiries.
          </p>
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.1rem;margin-bottom:1.25rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:0.75rem;margin-bottom:0.75rem;">
              <span style="font-size:0.76rem;font-weight:700;text-transform:uppercase;color:var(--text-muted);">Reference Number</span>
              <span class="font-mono" style="font-size:1.1rem;font-weight:700;color:var(--navy);">${esc(appointment.reference_code)}</span>
            </div>
            <div class="form-grid" style="font-size:0.88rem;">
              <div><strong>Doctor:</strong> ${esc(appointment.doctor_name)}</div>
              <div><strong>Specialty:</strong> ${esc(appointment.doctor_specialty)}</div>
              <div><strong>Date:</strong> ${esc(app.formatDateReadable(appointment.appointment_date))}</div>
              <div><strong>Time:</strong> ${esc(app.formatTime12h(appointment.appointment_time))}</div>
              <div><strong>Patient:</strong> ${esc(appointment.patient_name)}</div>
              <div><strong>Phone:</strong> ${esc(appointment.patient_phone)}</div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:0.65rem;">
            ${app.renderWhatsAppButton({
              number: settings.whatsapp_number,
              message: waMsg,
              label: "Send Appointment Enquiry via WhatsApp",
              className: "btn btn-teal",
            })}
            <p style="margin:0;text-align:center;font-size:0.76rem;color:var(--text-muted);">
              Clicking opens WhatsApp with your appointment reference prefilled so you can send the message directly.
            </p>
            <button type="button" id="book-another-btn" class="btn btn-outline">Book Another Appointment</button>
          </div>
        </div>
      `;
      document.getElementById("book-another-btn").addEventListener("click", () => {
        state.confirmed = null;
        state.reviewMode = false;
        state.appointmentTime = "";
        state.patientName = "";
        state.patientPhone = "";
        state.patientEmail = "";
        state.notes = "";
        render();
      });
      return;
    }

    const doc = doctors.find((d) => d.id === state.doctorId);

    if (state.reviewMode) {
      container.innerHTML = `
        <div class="card" style="max-width:700px;margin:0 auto;">
          <h2 style="margin:0 0 0.35rem;color:var(--navy);">Review Appointment Details</h2>
          <p style="margin:0 0 1.25rem;font-size:0.88rem;color:var(--text-muted);">Please verify your booking details before submitting.</p>
          <div id="submit-error"></div>
          <div class="form-grid" style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.1rem;font-size:0.9rem;margin-bottom:1.25rem;">
            <div><strong>Doctor:</strong> ${esc(doc?.name)}</div>
            <div><strong>Specialty:</strong> ${esc(doc?.specialty)}</div>
            <div><strong>Date:</strong> ${esc(app.formatDateReadable(state.appointmentDate))}</div>
            <div><strong>Time:</strong> ${esc(app.formatTime12h(state.appointmentTime))}</div>
            <div><strong>Patient Name:</strong> ${esc(state.patientName)}</div>
            <div><strong>Phone:</strong> ${esc(state.patientPhone)}</div>
            ${state.patientEmail ? `<div><strong>Email:</strong> ${esc(state.patientEmail)}</div>` : ""}
            <div><strong>Reason:</strong> ${esc(state.visitReason)}</div>
            ${state.notes ? `<div style="grid-column:1/-1;"><strong>Note:</strong> ${esc(state.notes)}</div>` : ""}
          </div>
          <div style="display:flex;gap:0.75rem;flex-wrap:wrap;">
            <button type="button" id="edit-btn" class="btn btn-outline">Edit Details</button>
            <button type="button" id="confirm-submit-btn" class="btn btn-primary" style="flex:1;">Submit Appointment Request</button>
          </div>
        </div>
      `;

      document.getElementById("edit-btn").addEventListener("click", () => {
        state.reviewMode = false;
        render();
      });

      document.getElementById("confirm-submit-btn").addEventListener("click", async () => {
        const btn = document.getElementById("confirm-submit-btn");
        const errBox = document.getElementById("submit-error");
        btn.disabled = true;
        btn.textContent = "Submitting...";
        errBox.innerHTML = "";

        try {
          const res = await fetch("/api/appointments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              doctorId: state.doctorId,
              appointmentDate: state.appointmentDate,
              appointmentTime: state.appointmentTime,
              patientName: state.patientName.trim(),
              patientPhone: state.patientPhone.trim(),
              patientEmail: state.patientEmail.trim(),
              visitReason: state.visitReason,
              notes: state.notes.trim(),
              website: state.website,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            errBox.innerHTML = `<div class="alert alert-error">${esc(data.error || "Booking failed.")}</div>`;
            btn.disabled = false;
            btn.textContent = "Submit Appointment Request";
            return;
          }
          state.confirmed = { appointment: data.appointment, message: data.message };
          render();
        } catch {
          errBox.innerHTML = `<div class="alert alert-error">Network error. Please try again.</div>`;
          btn.disabled = false;
          btn.textContent = "Submit Appointment Request";
        }
      });
      return;
    }

    container.innerHTML = `
      <form id="booking-form" class="card" style="max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:1.5rem;">
        <input type="text" id="hp-website" style="display:none;" tabindex="-1" autocomplete="off" />
        <div id="form-error"></div>

        <div>
          <strong style="display:block;margin-bottom:0.6rem;font-size:0.95rem;">1. Select Doctor</strong>
          <div class="grid-2">
            ${doctors
              .map(
                (d) => `
              <button type="button" class="card doc-choice" data-doc="${d.id}" style="text-align:left;cursor:pointer;${
                  d.id === state.doctorId ? "border-color:var(--navy);background:rgba(15,61,94,0.04);" : ""
                }">
                <strong style="display:block;color:var(--navy);">${esc(d.name)}</strong>
                <span style="font-size:0.8rem;color:var(--teal-dark);font-weight:600;">${esc(d.specialty)}${d.qualification ? ` • ${esc(d.qualification)}` : ""}</span>
                <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.35rem;">
                  ${esc(app.formatConsultationDays(d.consultation_days))} • ${esc(app.formatTime12h(d.slot_start))} – ${esc(app.formatTime12h(d.slot_end))}
                </div>
              </button>`
              )
              .join("")}
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="apt-date">2. Select Date *</label>
            <input id="apt-date" type="date" class="input" min="${today}" value="${esc(state.appointmentDate)}" required />
          </div>
          <div class="field">
            <label>3. Select Available Time *</label>
            <div id="slots-area"></div>
          </div>
        </div>

        <div class="form-grid" style="border-top:1px solid var(--border);padding-top:1.25rem;">
          <div class="field">
            <label for="p-name">4. Patient Full Name *</label>
            <input id="p-name" type="text" class="input" value="${esc(state.patientName)}" placeholder="Enter full name" required />
          </div>
          <div class="field">
            <label for="p-phone">5. Phone Number *</label>
            <input id="p-phone" type="tel" class="input" value="${esc(state.patientPhone)}" placeholder="+91 98765 43210" required />
          </div>
          <div class="field">
            <label for="p-email">6. Email Address (Optional)</label>
            <input id="p-email" type="email" class="input" value="${esc(state.patientEmail)}" placeholder="name@example.com" />
          </div>
          <div class="field">
            <label for="p-reason">7. Reason for Visit *</label>
            <select id="p-reason" class="select">
              ${[
                "New Consultation",
                "Follow-up Visit",
                "Cardiac Checkup / Consultation",
                "Gynaecology Consultation",
                "Diagnostic Test / Report Review",
                "Other",
              ]
                .map((r) => `<option value="${esc(r)}" ${state.visitReason === r ? "selected" : ""}>${esc(r)}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field" style="grid-column:1/-1;">
            <label for="p-notes">Optional Note (Do not include sensitive medical records)</label>
            <textarea id="p-notes" rows="2" maxlength="300" class="textarea" placeholder="Optional scheduling note">${esc(state.notes)}</textarea>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">Review Booking Details →</button>
        </div>
      </form>
    `;

    container.querySelectorAll(".doc-choice").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.doctorId = Number(btn.getAttribute("data-doc"));
        render();
      });
    });

    document.getElementById("apt-date").addEventListener("change", (e) => {
      state.appointmentDate = e.target.value;
      loadSlots();
    });

    document.getElementById("booking-form").addEventListener("submit", (e) => {
      e.preventDefault();
      state.patientName = document.getElementById("p-name").value;
      state.patientPhone = document.getElementById("p-phone").value;
      state.patientEmail = document.getElementById("p-email").value;
      state.visitReason = document.getElementById("p-reason").value;
      state.notes = document.getElementById("p-notes").value;
      state.website = document.getElementById("hp-website").value;

      const errBox = document.getElementById("form-error");
      if (!state.appointmentTime) {
        errBox.innerHTML = `<div class="alert alert-error">Please select an available appointment time slot.</div>`;
        return;
      }
      if (state.patientPhone.replace(/\D/g, "").length < 7) {
        errBox.innerHTML = `<div class="alert alert-error">Please enter a valid phone number (7–15 digits).</div>`;
        return;
      }
      state.reviewMode = true;
      render();
    });

    loadSlots();
  }

  render();

  const lookupForm = document.getElementById("status-lookup-form");
  if (lookupForm) {
    lookupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ref = document.getElementById("lookup-ref").value.trim();
      const phone = document.getElementById("lookup-phone").value.trim();
      const out = document.getElementById("status-lookup-result");
      out.innerHTML = `<div class="alert alert-info">Checking status...</div>`;
      try {
        const res = await fetch(
          `/api/appointments/status?ref=${encodeURIComponent(ref)}&phone=${encodeURIComponent(phone)}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok) {
          out.innerHTML = `<div class="alert alert-error">${esc(data.error || "Not found.")}</div>`;
          return;
        }
        const a = data.appointment;
        const badgeClass =
          a.status === "Confirmed"
            ? "badge-teal"
            : a.status === "Pending"
            ? "badge-amber"
            : a.status === "Rejected"
            ? "badge-red"
            : "badge-slate";
        out.innerHTML = `
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1rem;font-size:0.88rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.5rem;">
              <strong class="font-mono" style="color:var(--navy);">${esc(a.reference_code)}</strong>
              <span class="badge ${badgeClass}">Status: ${esc(a.status)}</span>
            </div>
            <div><strong>Patient:</strong> ${esc(a.patient_name)} • <strong>Doctor:</strong> ${esc(a.doctor_name)}</div>
            <div><strong>Date &amp; Time:</strong> ${esc(app.formatDateReadable(a.appointment_date))} at ${esc(app.formatTime12h(a.appointment_time))}</div>
          </div>
        `;
      } catch {
        out.innerHTML = `<div class="alert alert-error">Network error. Please try again.</div>`;
      }
    });
  }
})();
