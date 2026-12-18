(async function () {
  const app = window.ClinicApp;
  const esc = app.escapeHtml;
  const { settings } = await app.loadClinicData();
  app.renderShell(settings, "/contact");

  const directionsHref =
    settings.directions_url ||
    (settings.address && !settings.address.toLowerCase().includes("placeholder")
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}`
      : "");

  document.getElementById("contact-grid").innerHTML = `
    <div class="card" style="display:flex;flex-direction:column;gap:1rem;">
      <div>
        <h2 style="margin:0;font-size:1.4rem;color:var(--navy);">${esc(settings.clinic_name)}</h2>
        <p style="margin:0.25rem 0 0;font-size:0.88rem;color:var(--text-muted);">${esc(settings.tagline)}</p>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:1rem;font-size:0.9rem;display:flex;flex-direction:column;gap:0.75rem;">
        <div><strong>Address:</strong><br/>${esc(settings.address)}</div>
        <div><strong>Phone:</strong> ${esc(settings.phone)}</div>
        ${settings.email ? `<div><strong>Email:</strong> ${esc(settings.email)}</div>` : ""}
        <div><strong>Opening Hours:</strong><br/>${esc(settings.opening_hours)}</div>
        <div style="background:var(--teal-soft);padding:0.75rem;border-radius:10px;">
          <strong style="color:var(--teal-dark);font-size:0.8rem;">WhatsApp Desk</strong><br/>
          <span>${esc(app.formatWhatsAppDisplay(settings.whatsapp_number))}</span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:0.65rem;">
        ${app.renderWhatsAppButton({
          number: settings.whatsapp_number,
          message: "Hello, I would like to get in touch with your healthcare centre.",
          label: "Chat on WhatsApp",
          className: "btn btn-teal",
        })}
        ${
          directionsHref
            ? `<a href="${esc(directionsHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Get Directions</a>`
            : `<div style="font-size:0.78rem;color:var(--text-muted);text-align:center;border:1px dashed #cbd5e1;padding:0.65rem;border-radius:10px;">Directions link not yet configured — set Address or Directions URL in Admin Settings.</div>`
        }
        <a href="/book" class="btn btn-primary">Book an Appointment</a>
      </div>
    </div>

    <div class="card" style="padding:0.5rem;min-height:380px;display:flex;">
      ${
        settings.map_embed_url && !settings.map_embed_url.includes("maps.app.goo.gl")
          ? `<iframe src="${esc(settings.map_embed_url)}" title="Clinic Map" style="width:100%;height:100%;min-height:360px;border:0;border-radius:12px;" loading="lazy"></iframe>`
          : `<div class="placeholder-box" style="width:100%;min-height:360px;">
              <strong>${directionsHref ? "Clinic Location Ready" : "Clinic Map Embed Placeholder"}</strong>
              <p style="font-size:0.82rem;margin:0.4rem 0 1rem;max-width:340px;">
                ${
                  directionsHref
                    ? "Open our clinic pin directly in Google Maps, or paste the Google Maps Embed URL (Share → Embed a map) in Admin Settings to display an inline map here."
                    : "Paste your Google Maps Embed URL (Share → Embed a map) in Admin → Clinic Settings."
                }
              </p>
              ${
                directionsHref
                  ? `<a href="${esc(directionsHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Open in Google Maps</a>`
                  : ""
              }
            </div>`
      }
    </div>
  `;
})();
