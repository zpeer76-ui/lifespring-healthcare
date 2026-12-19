(async function () {
  const app = window.ClinicApp;
  const esc = app.escapeHtml;
  const root = document.getElementById("admin-root");

  function showToast(msg) {
    const el = document.getElementById("admin-toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    setTimeout(() => el.classList.add("hidden"), 3500);
  }

  async function checkAuth() {
    const res = await fetch("/api/admin/me", { cache: "no-store" });
    if (!res.ok) return null;
    return res.json();
  }

  function renderLogin() {
    root.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;">
        <div class="card" style="max-width:420px;width:100%;">
          <h1 style="margin:0;font-size:1.45rem;color:var(--navy);">Administrator Sign In</h1>
          <p style="margin:0.25rem 0 1.25rem;font-size:0.84rem;color:var(--text-muted);">Healthcare Centre Management Console</p>
          <div id="login-error"></div>
          <form id="login-form" style="display:flex;flex-direction:column;gap:0.9rem;">
            <div class="field">
              <label for="u">Username</label>
              <input id="u" class="input" value="admin" required />
            </div>
            <div class="field">
              <label for="p">Password</label>
              <input id="p" type="password" class="input" placeholder="Enter password" required />
            </div>
            <button type="submit" class="btn btn-primary">Sign In</button>
          </form>
          <div style="margin-top:1.25rem;padding:0.75rem;border-radius:10px;background:var(--surface);border:1px solid var(--border);font-size:0.76rem;color:var(--text-muted);">
            Default local login: <code>admin</code> / <code>Admin@1234</code> (change in Clinic Settings).
          </div>
          <div style="margin-top:1rem;text-align:center;">
            <a href="/" style="font-size:0.8rem;color:var(--text-muted);">← Return to Public Website</a>
          </div>
        </div>
      </div>
    `;

    document.getElementById("login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = document.getElementById("u").value;
      const password = document.getElementById("p").value;
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        document.getElementById("login-error").innerHTML = `<div class="alert alert-error">${esc(data.error || "Sign in failed.")}</div>`;
        return;
      }
      initDashboard(data.username);
    });
  }

  async function initDashboard(username) {
    const [aptsRes, docsRes, svcsRes, setRes] = await Promise.all([
      fetch("/api/admin/appointments", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/admin/doctors", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/admin/services", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/admin/settings", { cache: "no-store" }).then((r) => r.json()),
    ]);

    const state = {
      tab: "appointments",
      appointments: aptsRes.appointments || [],
      doctors: docsRes.doctors || [],
      services: svcsRes.services || [],
      settings: setRes.settings || {},
      filterStatus: "All",
      filterSearch: "",
      lastNotificationBanner: null,
    };

    function buildPatientWhatsAppUrl(apt) {
      let digits = String(apt.patient_phone || "").replace(/\D/g, "");
      if (digits.length === 10) digits = "91" + digits;
      if (digits.length < 7) return null;
      const clinicName = state.settings.clinic_name || "Life Spring Healthcare Centre";
      const dateTxt = app.formatDateReadable(apt.appointment_date);
      const timeTxt = app.formatTime12h(apt.appointment_time);
      let msg = "";
      if (apt.status === "Confirmed") {
        msg = `Hello ${apt.patient_name}, your appointment at ${clinicName} is CONFIRMED.\nReference: ${apt.reference_code}\nDoctor: ${apt.doctor_name}\nDate: ${dateTxt}\nTime: ${timeTxt}\nPlease arrive 10 minutes prior to your scheduled time.`;
      } else if (apt.status === "Rejected" || apt.status === "Cancelled") {
        msg = `Hello ${apt.patient_name}, your appointment request (${apt.reference_code}) with ${apt.doctor_name} on ${dateTxt} at ${timeTxt} has been marked ${apt.status}. Please contact ${clinicName} to reschedule.`;
      } else {
        msg = `Hello ${apt.patient_name}, regarding your appointment request (${apt.reference_code}) at ${clinicName} with ${apt.doctor_name} on ${dateTxt} at ${timeTxt} (Status: ${apt.status}).`;
      }
      return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
    }

    function renderDashboard() {
      const badgeMap = {
        Pending: "badge-amber",
        Confirmed: "badge-teal",
        Completed: "badge-blue",
        Cancelled: "badge-slate",
        Rejected: "badge-red",
      };

      const filteredApts = state.appointments.filter((a) => {
        if (state.filterStatus !== "All" && a.status !== state.filterStatus) return false;
        if (state.filterSearch.trim()) {
          const q = state.filterSearch.trim().toLowerCase();
          return (
            a.reference_code.toLowerCase().includes(q) ||
            a.patient_name.toLowerCase().includes(q) ||
            a.patient_phone.toLowerCase().includes(q)
          );
        }
        return true;
      });

      let tabBody = "";
      if (state.tab === "appointments") {
        const bannerHtml = state.lastNotificationBanner
          ? `<div class="alert alert-info" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;">
              <span>${esc(state.lastNotificationBanner.text)}</span>
              ${
                state.lastNotificationBanner.waUrl
                  ? `<a href="${state.lastNotificationBanner.waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-teal btn-sm">Send WhatsApp Confirmation Now</a>`
                  : ""
              }
            </div>`
          : "";

        tabBody = `
          ${bannerHtml}
          <div class="card" style="margin-bottom:1.25rem;display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;">
            <select id="f-status" class="select" style="width:auto;">
              ${["All", "Pending", "Confirmed", "Completed", "Cancelled", "Rejected"]
                .map((s) => `<option value="${s}" ${state.filterStatus === s ? "selected" : ""}>${s}</option>`)
                .join("")}
            </select>
            <input id="f-search" class="input" style="flex:1;min-width:200px;" placeholder="Search reference, patient name, or phone..." value="${esc(state.filterSearch)}" />
          </div>
          <div style="display:flex;flex-direction:column;gap:0.85rem;">
            ${
              filteredApts.length === 0
                ? `<div class="card" style="text-align:center;color:var(--text-muted);">No appointments match the current filter.</div>`
                : filteredApts
                    .map(
                      (a) => `
                  <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:1rem;">
                    <div>
                      <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
                        <span class="font-mono" style="font-size:0.8rem;font-weight:700;color:var(--navy);">${esc(a.reference_code)}</span>
                        <span class="badge ${badgeMap[a.status] || "badge-slate"}">${esc(a.status)}</span>
                        <span style="font-size:0.8rem;color:var(--text-muted);">${esc(app.formatDateReadable(a.appointment_date))} at <strong>${esc(app.formatTime12h(a.appointment_time))}</strong></span>
                      </div>
                      <div style="font-weight:700;margin:0.35rem 0;">${esc(a.patient_name)} <span style="font-weight:400;color:var(--text-muted);">• ${esc(a.patient_phone)}</span></div>
                      <div style="font-size:0.8rem;color:var(--text-muted);">Doctor: <strong>${esc(a.doctor_name)}</strong> • Reason: ${esc(a.visit_reason)}</div>
                    </div>
                    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                      ${
                        buildPatientWhatsAppUrl(a)
                          ? `<a href="${buildPatientWhatsAppUrl(a)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-teal btn-sm">WhatsApp Patient</a>`
                          : ""
                      }
                      ${a.status !== "Confirmed" ? `<button class="btn btn-teal btn-sm apt-action" data-id="${a.id}" data-status="Confirmed">Confirm</button>` : ""}
                      ${a.status !== "Completed" ? `<button class="btn btn-primary btn-sm apt-action" data-id="${a.id}" data-status="Completed">Complete</button>` : ""}
                      ${a.status !== "Rejected" ? `<button class="btn btn-outline btn-sm apt-action" data-id="${a.id}" data-status="Rejected">Reject</button>` : ""}
                      ${a.status !== "Cancelled" ? `<button class="btn btn-outline btn-sm apt-action" data-id="${a.id}" data-status="Cancelled">Cancel</button>` : ""}
                    </div>
                  </div>`
                    )
                    .join("")
            }
          </div>
        `;
      } else if (state.tab === "doctors") {
        tabBody = state.doctors
          .map(
            (d) => `
          <form class="card doc-form" data-id="${d.id}" style="margin-bottom:1.25rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:0.75rem;margin-bottom:1rem;">
              <h2 style="margin:0;color:var(--navy);">${esc(d.name)}</h2>
              <button type="submit" class="btn btn-primary btn-sm">Save Doctor</button>
            </div>
            <div class="form-grid">
              <div class="field"><label>Name</label><input name="name" class="input" value="${esc(d.name)}" /></div>
              <div class="field"><label>Qualification</label><input name="qualification" class="input" value="${esc(d.qualification)}" /></div>
              <div class="field"><label>Specialty</label><input name="specialty" class="input" value="${esc(d.specialty)}" /></div>
              <div class="field"><label>Gender</label><input name="gender" class="input" value="${esc(d.gender)}" /></div>
              <div class="field"><label>Photo URL</label><input name="photo_url" class="input" value="${esc(d.photo_url)}" /></div>
              <div class="field"><label>Slot Hours (Start / End)</label>
                <div style="display:flex;gap:0.5rem;">
                  <input type="time" name="slot_start" class="input" value="${esc(d.slot_start)}" />
                  <input type="time" name="slot_end" class="input" value="${esc(d.slot_end)}" />
                </div>
              </div>
              <div class="field" style="grid-column:1/-1;"><label>Approved Biography</label><textarea name="bio" rows="3" class="textarea">${esc(d.bio)}</textarea></div>
            </div>
          </form>`
          )
          .join("");
      } else if (state.tab === "services") {
        tabBody = `<div class="grid-2">${state.services
          .map(
            (s) => `
          <form class="card svc-form" data-id="${s.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:0.75rem;margin-bottom:1rem;">
              <h2 style="margin:0;color:var(--navy);">${esc(s.name)}</h2>
              <button type="submit" class="btn btn-primary btn-sm">Save</button>
            </div>
            <div class="field" style="margin-bottom:0.75rem;"><label>Short Description</label><input name="short_description" class="input" value="${esc(s.short_description)}" /></div>
            <div class="field" style="margin-bottom:0.75rem;"><label>Full Description</label><textarea name="description" rows="3" class="textarea">${esc(s.description)}</textarea></div>
            <div class="field"><label>Image URL</label><input name="image_url" class="input" value="${esc(s.image_url)}" /></div>
          </form>`
          )
          .join("")}</div>`;
      } else if (state.tab === "settings") {
        const st = state.settings;
        tabBody = `
          <div class="grid-2">
            <form id="settings-form" class="card">
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:0.75rem;margin-bottom:1rem;">
                <h2 style="margin:0;color:var(--navy);">Clinic &amp; WhatsApp Settings</h2>
                <button type="submit" class="btn btn-primary btn-sm">Save Settings</button>
              </div>
              <div class="form-grid">
                <div class="field"><label>Clinic Name</label><input name="clinic_name" class="input" value="${esc(st.clinic_name)}" /></div>
                <div class="field"><label>Tagline</label><input name="tagline" class="input" value="${esc(st.tagline)}" /></div>
                <div class="field" style="grid-column:1/-1;"><label>Address</label><input name="address" class="input" value="${esc(st.address)}" /></div>
                <div class="field"><label>Phone</label><input name="phone" class="input" value="${esc(st.phone)}" /></div>
                <div class="field"><label>WhatsApp Number (digits only, e.g. 919876543210)</label><input name="whatsapp_number" class="input font-mono" value="${esc(st.whatsapp_number)}" /></div>
                <div class="field"><label>Opening Hours</label><input name="opening_hours" class="input" value="${esc(st.opening_hours)}" /></div>
                <div class="field"><label>Email</label><input name="email" class="input" value="${esc(st.email)}" /></div>
                <div class="field"><label>Map Embed URL</label><input name="map_embed_url" class="input" value="${esc(st.map_embed_url)}" /></div>
                <div class="field"><label>Directions URL</label><input name="directions_url" class="input" value="${esc(st.directions_url)}" /></div>
                <div class="field"><label>Logo URL</label><input name="logo_url" class="input" value="${esc(st.logo_url)}" /></div>
                <div class="field"><label>Hero Exterior Photo URL</label><input name="hero_image_url" class="input" value="${esc(st.hero_image_url)}" /></div>
                <div class="field" style="grid-column:1/-1;"><label><input type="checkbox" name="manual_approval" ${st.manual_approval === 1 ? "checked" : ""} /> Require manual clinic confirmation (new bookings start as Pending)</label></div>
              </div>
            </form>
            <form id="pw-form" class="card" style="height:fit-content;">
              <h2 style="margin:0 0 1rem;color:var(--navy);">Change Admin Password</h2>
              <div class="field" style="margin-bottom:0.75rem;"><label>Current Password</label><input type="password" name="currentPassword" class="input" required /></div>
              <div class="field" style="margin-bottom:1rem;"><label>New Password (min 8 chars)</label><input type="password" name="newPassword" minlength="8" class="input" required /></div>
              <button type="submit" class="btn btn-primary">Update Password</button>
            </form>
          </div>
        `;
      }

      root.innerHTML = `
        <header style="background:#fff;border-bottom:1px solid var(--border);">
          <div class="container" style="display:flex;justify-content:space-between;align-items:center;padding:1rem 1.25rem;flex-wrap:wrap;gap:0.75rem;">
            <div>
              <strong style="color:var(--navy);font-size:1.15rem;">Administrator Dashboard</strong>
              <div style="font-size:0.78rem;color:var(--text-muted);">Signed in as ${esc(username)}</div>
            </div>
            <div style="display:flex;gap:0.5rem;">
              <a href="/" target="_blank" class="btn btn-outline btn-sm">View Site</a>
              <button type="button" id="logout-btn" class="btn btn-outline btn-sm">Sign Out</button>
            </div>
          </div>
          <div class="container" style="display:flex;gap:0.5rem;overflow-x:auto;">
            ${[
              ["appointments", "Appointments"],
              ["doctors", "Doctors"],
              ["services", "Diagnostic Services"],
              ["settings", "Clinic Settings"],
            ]
              .map(
                ([id, label]) =>
                  `<button type="button" class="tab-btn" data-tab="${id}" style="padding:0.75rem 1rem;border:none;border-bottom:2px solid ${
                    state.tab === id ? "var(--navy)" : "transparent"
                  };background:none;font-weight:600;cursor:pointer;color:${
                    state.tab === id ? "var(--navy)" : "var(--text-muted)"
                  };">${label}</button>`
              )
              .join("")}
          </div>
        </header>
        <main class="container" style="padding-top:1.75rem;padding-bottom:3rem;">
          ${tabBody}
        </main>
      `;

      document.getElementById("logout-btn").addEventListener("click", async () => {
        await fetch("/api/admin/logout", { method: "POST" });
        renderLogin();
      });

      root.querySelectorAll(".tab-btn").forEach((b) => {
        b.addEventListener("click", () => {
          state.tab = b.getAttribute("data-tab");
          renderDashboard();
        });
      });

      if (state.tab === "appointments") {
        document.getElementById("f-status").addEventListener("change", (e) => {
          state.filterStatus = e.target.value;
          renderDashboard();
        });
        document.getElementById("f-search").addEventListener("input", (e) => {
          state.filterSearch = e.target.value;
          renderDashboard();
        });
        root.querySelectorAll(".apt-action").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = Number(btn.getAttribute("data-id"));
            const status = btn.getAttribute("data-status");
            const res = await fetch(`/api/admin/appointments/${id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status }),
            });
            const data = await res.json();
            if (!res.ok) return showToast(data.error || "Update failed");
            state.appointments = state.appointments.map((a) => (a.id === id ? data.appointment : a));
            const waUrl = buildPatientWhatsAppUrl(data.appointment);
            const autoParts = [];
            if (data.notifications?.emailSent) autoParts.push("Confirmation email sent");
            if (data.notifications?.webhookSent) autoParts.push("Webhook notified");
            state.lastNotificationBanner = {
              text: `Appointment ${data.appointment.reference_code} marked ${status}.${autoParts.length ? " (" + autoParts.join(", ") + ")" : " Click to send the confirmation message to the patient on WhatsApp:"}`,
              waUrl,
            };
            showToast(`Marked ${data.appointment.reference_code} as ${status}`);
            renderDashboard();
          });
        });
      }

      root.querySelectorAll(".doc-form").forEach((form) => {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const id = Number(form.getAttribute("data-id"));
          const fd = new FormData(form);
          const payload = Object.fromEntries(fd.entries());
          const res = await fetch(`/api/admin/doctors/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) return showToast(data.error || "Failed to save doctor");
          state.doctors = state.doctors.map((d) => (d.id === id ? data.doctor : d));
          showToast(`Saved ${data.doctor.name}`);
        });
      });

      root.querySelectorAll(".svc-form").forEach((form) => {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const id = Number(form.getAttribute("data-id"));
          const fd = new FormData(form);
          const res = await fetch(`/api/admin/services/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(fd.entries())),
          });
          const data = await res.json();
          if (!res.ok) return showToast(data.error || "Failed to save service");
          state.services = state.services.map((s) => (s.id === id ? data.service : s));
          showToast(`Saved ${data.service.name}`);
        });
      });

      const settingsForm = document.getElementById("settings-form");
      if (settingsForm) {
        settingsForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(settingsForm);
          const payload = Object.fromEntries(fd.entries());
          payload.manual_approval = settingsForm.querySelector("[name=manual_approval]").checked ? 1 : 0;
          const res = await fetch("/api/admin/settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) return showToast(data.error || "Failed to save settings");
          state.settings = data.settings;
          showToast("Clinic settings saved");
        });
      }

      const pwForm = document.getElementById("pw-form");
      if (pwForm) {
        pwForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(pwForm);
          const res = await fetch("/api/admin/password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(fd.entries())),
          });
          const data = await res.json();
          if (!res.ok) return showToast(data.error || "Failed to update password");
          pwForm.reset();
          showToast("Password updated");
        });
      }
    }

    renderDashboard();
  }

  const session = await checkAuth();
  if (session && session.authenticated) {
    initDashboard(session.username);
  } else {
    renderLogin();
  }
})();
