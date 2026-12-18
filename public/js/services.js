(async function () {
  const app = window.ClinicApp;
  const esc = app.escapeHtml;
  const { settings, services } = await app.loadClinicData();
  app.renderShell(settings, "/services");

  const banner = document.getElementById("diagnostics-banner");
  banner.innerHTML = settings.diagnostics_image_url
    ? `<img src="${esc(settings.diagnostics_image_url)}" alt="Diagnostic Services" style="max-height:320px;" />`
    : `<strong>Diagnostic Services Facility Placeholder</strong><p style="font-size:0.8rem;margin:0.35rem 0 0;">Replaceable in Admin → Clinic Settings</p>`;

  document.getElementById("services-grid").innerHTML = services
    .map(
      (s) => `
    <article class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:1.25rem;">
      <div>
        <span class="badge badge-slate">Diagnostic Service</span>
        <h2 style="margin:0.75rem 0 0.4rem;font-size:1.5rem;">${esc(s.name)}</h2>
        <p style="margin:0 0 0.6rem;font-weight:600;color:var(--navy);font-size:0.9rem;">${esc(s.short_description)}</p>
        <p style="margin:0;font-size:0.88rem;color:var(--text-muted);">${esc(s.description)}</p>
        ${s.image_url ? `<img src="${esc(s.image_url)}" alt="${esc(s.name)}" style="width:100%;height:180px;object-fit:cover;border-radius:12px;margin-top:1rem;" />` : ""}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.65rem;padding-top:1rem;border-top:1px solid var(--border);">
        ${app.renderWhatsAppButton({
          number: settings.whatsapp_number,
          message: `Hello, I would like to enquire about ${s.name} at your healthcare centre.`,
          label: `Enquire about ${s.name}`,
          className: "btn btn-teal",
        })}
        <a href="/book" class="btn btn-outline">Book Consultation</a>
      </div>
    </article>`
    )
    .join("");
})();
