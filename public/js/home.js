(async function () {
  const app = window.ClinicApp;
  const esc = app.escapeHtml;
  try {
    const { settings, doctors, services, faqs } = await app.loadClinicData();
    app.renderShell(settings, "/");

    document.getElementById("hero-clinic-name").textContent = settings.clinic_name;
    document.getElementById("hero-hours").textContent = `Hours: ${settings.opening_hours}`;
    document.getElementById("hero-phone").textContent = `Phone: ${settings.phone}`;
    document.getElementById("hero-wa-wrap").innerHTML = app.renderWhatsAppButton({
      number: settings.whatsapp_number,
      message: "Hello, I would like to enquire about booking an appointment at your healthcare centre.",
      label: "Chat on WhatsApp",
    });

    const heroBox = document.getElementById("hero-image-box");
    if (settings.hero_image_url) {
      heroBox.style.padding = "0";
      heroBox.style.borderStyle = "solid";
      heroBox.style.overflow = "hidden";
      heroBox.style.aspectRatio = "4 / 3";
      heroBox.innerHTML = `<img src="${esc(settings.hero_image_url)}" alt="${esc(settings.clinic_name)}" style="width:100%;height:100%;object-fit:cover;border-radius:15px;display:block;" />`;
    }

    document.getElementById("home-doctors").innerHTML = doctors
      .map(
        (d) => `
      <article class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:1.25rem;">
        <div>
          ${
            d.photo_url
              ? `<img src="${esc(d.photo_url)}" alt="${esc(d.name)}" style="width:100%;height:240px;object-fit:cover;object-position:top;border-radius:12px;margin-bottom:1rem;border:1px solid var(--border);" />`
              : `<div class="placeholder-box" style="height:240px;margin-bottom:1rem;padding:1rem;"><strong>${esc(d.name)}</strong><p style="font-size:0.75rem;margin:0.25rem 0 0;">Photo placeholder (editable in Admin)</p></div>`
          }
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.75rem;">
            <span class="badge badge-teal">${esc(d.specialty)}</span>
            ${d.gender ? `<span class="badge badge-slate">${esc(d.gender)}</span>` : ""}
          </div>
          <h3 style="margin:0;font-size:1.3rem;">${esc(d.name)}</h3>
          ${d.qualification ? `<p style="margin:0.25rem 0 0;font-weight:600;color:var(--navy);font-size:0.9rem;">${esc(d.qualification)}</p>` : ""}
          <p style="margin:0.75rem 0;font-size:0.88rem;color:var(--text-muted);">${esc(d.bio)}</p>
          <p style="margin:0;font-size:0.78rem;color:var(--text-muted);">
            <strong>Schedule:</strong> ${esc(app.formatConsultationDays(d.consultation_days))} • ${esc(app.formatTime12h(d.slot_start))} – ${esc(app.formatTime12h(d.slot_end))}
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.6rem;padding-top:1rem;border-top:1px solid var(--border);">
          <a href="/book?doctor=${d.id}" class="btn btn-primary" style="flex:1;">Book Appointment</a>
          ${app.renderWhatsAppButton({
            number: settings.whatsapp_number,
            message: `Hello, I would like to enquire about an appointment with ${d.name}.`,
            label: "WhatsApp Enquiry",
            className: "btn btn-outline",
          })}
        </div>
      </article>`
      )
      .join("");

    document.getElementById("home-services").innerHTML = services
      .map(
        (s) => `
      <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:1rem;">
        <div>
          <h3 style="margin:0 0 0.5rem;font-size:1.1rem;">${esc(s.name)}</h3>
          <p style="margin:0;font-size:0.86rem;color:var(--text-muted);">${esc(s.short_description)}</p>
        </div>
        ${app.renderWhatsAppButton({
          number: settings.whatsapp_number,
          message: `Hello, I would like to enquire about ${s.name} at your healthcare centre.`,
          label: `Enquire: ${s.name}`,
          className: "btn btn-outline btn-sm",
        })}
      </div>`
      )
      .join("");

    document.getElementById("home-location-card").innerHTML = `
      <div style="display:flex;flex-direction:column;gap:0.85rem;font-size:0.9rem;">
        <div><strong>Address:</strong><br/>${esc(settings.address)}</div>
        <div><strong>Opening Hours:</strong><br/>${esc(settings.opening_hours)}</div>
        <div><strong>Phone:</strong> ${esc(settings.phone)}<br/><span style="font-size:0.78rem;color:var(--text-muted);">WhatsApp: ${esc(app.formatWhatsAppDisplay(settings.whatsapp_number))}</span></div>
        <div style="display:flex;gap:0.6rem;flex-wrap:wrap;padding-top:0.5rem;">
          <a href="/contact" class="btn btn-outline">Directions &amp; Map</a>
          ${app.renderWhatsAppButton({
            number: settings.whatsapp_number,
            message: "Hello, I would like to get in touch with your healthcare centre.",
            label: "Chat on WhatsApp",
            className: "btn btn-teal",
          })}
        </div>
      </div>
    `;

    document.getElementById("home-faqs").innerHTML = faqs
      .map(
        (f, idx) => `
      <div class="faq-item ${idx === 0 ? "open" : ""}">
        <button type="button" class="faq-q">${esc(f.question)} <span>▾</span></button>
        <div class="faq-a">${esc(f.answer)}</div>
      </div>`
      )
      .join("");

    document.querySelectorAll(".faq-q").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.parentElement.classList.toggle("open");
      });
    });
  } catch (err) {
    console.error(err);
  }
})();
