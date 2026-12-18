(async function () {
  const app = window.ClinicApp;
  const esc = app.escapeHtml;
  const { settings, doctors } = await app.loadClinicData();
  app.renderShell(settings, "/doctors");

  document.getElementById("doctors-list").innerHTML = doctors
    .map(
      (d) => `
    <article class="card">
      <div class="grid-2" style="align-items:center;">
        <div class="placeholder-box" style="min-height:260px;">
          ${
            d.photo_url
              ? `<img src="${esc(d.photo_url)}" alt="${esc(d.name)}" style="max-height:300px;" />`
              : `<strong>${esc(d.name)}</strong><p style="font-size:0.78rem;margin:0.4rem 0 0;">Doctor photograph placeholder (editable in Admin)</p>`
          }
        </div>
        <div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.75rem;">
            <span class="badge badge-teal">${esc(d.specialty)}</span>
            ${d.gender ? `<span class="badge badge-slate">Gender: ${esc(d.gender)}</span>` : ""}
          </div>
          <h2 style="margin:0;font-size:1.75rem;">${esc(d.name)}</h2>
          ${
            d.qualification
              ? `<p style="margin:0.35rem 0 0;font-weight:700;color:var(--navy);">${esc(d.qualification)}</p>`
              : `<p style="margin:0.35rem 0 0;font-size:0.8rem;font-style:italic;color:var(--text-muted);">Qualification editable in Admin Dashboard</p>`
          }
          <p style="margin:1rem 0;font-size:0.92rem;color:var(--text-muted);">${esc(d.bio)}</p>
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:0.9rem 1rem;font-size:0.84rem;margin-bottom:1.25rem;">
            <strong>Consultation Schedule:</strong> ${esc(app.formatConsultationDays(d.consultation_days))} •
            ${esc(app.formatTime12h(d.slot_start))} – ${esc(app.formatTime12h(d.slot_end))} (${d.slot_duration_minutes} min slots)
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.75rem;">
            <a href="/book?doctor=${d.id}" class="btn btn-primary">Book Appointment with ${esc(d.name)}</a>
            ${app.renderWhatsAppButton({
              number: settings.whatsapp_number,
              message: `Hello, I would like to enquire about an appointment with ${d.name}.`,
              label: "Chat on WhatsApp",
            })}
          </div>
        </div>
      </div>
    </article>`
    )
    .join("");
})();
