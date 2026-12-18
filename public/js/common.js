const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

window.ClinicApp = {
  escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  getTodayDateString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  },

  formatTime12h(time24) {
    const [hhStr, mmStr] = String(time24 || "").split(":");
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return time24;
    const period = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
  },

  formatDateReadable(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) return dateStr;
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  },

  formatConsultationDays(days) {
    if (!Array.isArray(days) || days.length === 0) return "By prior scheduling";
    const sorted = [...new Set(days)].sort((a, b) => a - b);
    if (sorted.join(",") === "1,2,3,4,5,6") return "Mon – Sat";
    if (sorted.join(",") === "1,2,3,4,5") return "Mon – Fri";
    if (sorted.length === 7) return "Every day";
    return sorted.map((d) => DAY_SHORT[d] || "").filter(Boolean).join(", ");
  },

  sanitizeWhatsApp(raw) {
    return String(raw || "").replace(/\D/g, "");
  },

  buildWhatsAppUrl(rawNumber, message) {
    const digits = this.sanitizeWhatsApp(rawNumber);
    if (digits.length < 7) return null;
    return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  },

  formatWhatsAppDisplay(rawNumber) {
    const digits = this.sanitizeWhatsApp(rawNumber);
    return digits.length >= 7
      ? `+${digits}`
      : "WhatsApp number not yet configured (set in Admin Settings)";
  },

  renderWhatsAppButton({ number, message, label = "Chat on WhatsApp", className = "btn btn-outline-teal" }) {
    const url = this.buildWhatsAppUrl(number, message);
    if (url) {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="${className}">${this.escapeHtml(label)}</a>`;
    }
    return `<button type="button" class="${className}" onclick="alert('WhatsApp number is not yet configured. Set it in Admin Settings (/admin) to enable direct wa.me links.')">${this.escapeHtml(label)}</button>`;
  },

  async loadClinicData() {
    if (window.__clinicCache) return window.__clinicCache;
    const res = await fetch("/api/clinic", { cache: "no-store" });
    if (!res.ok) throw new Error("Failed to load clinic data.");
    window.__clinicCache = await res.json();
    return window.__clinicCache;
  },

  renderShell(settings, activePath) {
    const esc = this.escapeHtml;
    const navItems = [
      { href: "/", label: "Home" },
      { href: "/doctors", label: "Doctors" },
      { href: "/services", label: "Diagnostic Services" },
      { href: "/book", label: "Book Appointment" },
      { href: "/contact", label: "Contact & Location" },
    ];

    const logoHtml = settings.logo_url
      ? `<img src="${esc(settings.logo_url)}" alt="${esc(settings.clinic_name)}" style="height:40px;max-width:160px;object-fit:contain;" />`
      : `<div class="brand-wrap">
          <div class="brand-icon">+</div>
          <div>
            <span class="brand-title">${esc(settings.clinic_name)}</span>
            <span class="brand-sub">Specialist Medical &amp; Diagnostic Centre</span>
          </div>
        </div>`;

    const headerEl = document.getElementById("site-header");
    if (headerEl) {
      headerEl.className = "site-header";
      headerEl.innerHTML = `
        <div class="container nav-inner">
          <a href="/">${logoHtml}</a>
          <nav class="nav-links">
            ${navItems
              .map(
                (n) =>
                  `<a href="${n.href}" class="nav-link ${activePath === n.href ? "active" : ""}">${n.label}</a>`
              )
              .join("")}
          </nav>
          <div class="nav-actions">
            <a href="/admin" class="nav-link" style="font-size:0.78rem;">Admin</a>
            <a href="/book" class="btn btn-primary btn-sm">Book Appointment</a>
          </div>
          <button type="button" class="mobile-toggle" id="mobile-menu-btn" aria-label="Menu">☰</button>
        </div>
        <div class="mobile-drawer" id="mobile-drawer">
          ${navItems
            .map(
              (n) =>
                `<a href="${n.href}" class="nav-link ${activePath === n.href ? "active" : ""}">${n.label}</a>`
            )
            .join("")}
          <a href="/admin" class="nav-link">Administrator Dashboard</a>
          <a href="/book" class="btn btn-primary" style="margin-top:0.5rem;">Book an Appointment</a>
        </div>
      `;

      const btn = document.getElementById("mobile-menu-btn");
      const drawer = document.getElementById("mobile-drawer");
      if (btn && drawer) {
        btn.addEventListener("click", () => drawer.classList.toggle("open"));
      }
    }

    const footerEl = document.getElementById("site-footer");
    if (footerEl) {
      footerEl.className = "site-footer";
      footerEl.innerHTML = `
        <div class="container">
          <div class="footer-grid">
            <div>
              <strong style="color:var(--navy);font-size:1rem;">${esc(settings.clinic_name)}</strong>
              <p style="margin:0.5rem 0 1rem;">${esc(settings.tagline)}</p>
              ${this.renderWhatsAppButton({
                number: settings.whatsapp_number,
                message: "Hello, I would like to get in touch with your healthcare centre.",
                label: "Chat on WhatsApp",
              })}
            </div>
            <div>
              <strong style="color:var(--text);font-size:0.78rem;text-transform:uppercase;">Navigation</strong>
              <div style="display:flex;flex-direction:column;gap:0.45rem;margin-top:0.75rem;">
                <a href="/">Home</a>
                <a href="/doctors">Our Specialists</a>
                <a href="/services">Diagnostic Services</a>
                <a href="/book">Book Appointment</a>
                <a href="/contact">Contact &amp; Location</a>
              </div>
            </div>
            <div>
              <strong style="color:var(--text);font-size:0.78rem;text-transform:uppercase;">Clinical Care</strong>
              <div style="display:flex;flex-direction:column;gap:0.45rem;margin-top:0.75rem;">
                <span>Dr. Kaiser Habib — Cardiology (DM Cardiology)</span>
                <span>Dr. Shani Aalam — Gynaecology</span>
                <span>ECG • ECHO • Blood Tests • Holter Monitoring</span>
              </div>
            </div>
            <div>
              <strong style="color:var(--text);font-size:0.78rem;text-transform:uppercase;">Clinic Details</strong>
              <div style="display:flex;flex-direction:column;gap:0.45rem;margin-top:0.75rem;">
                <span>${esc(settings.address)}</span>
                <span>Phone: ${esc(settings.phone)}</span>
                <span>Hours: ${esc(settings.opening_hours)}</span>
                <span style="font-size:0.76rem;">WhatsApp: ${esc(this.formatWhatsAppDisplay(settings.whatsapp_number))}</span>
              </div>
            </div>
          </div>
          <div class="footer-bottom">
            <span>© ${new Date().getFullYear()} ${esc(settings.clinic_name)}. All rights reserved.</span>
            <span>For medical emergencies, please visit your nearest emergency department immediately.</span>
          </div>
        </div>
      `;
    }

    // Floating WhatsApp button
    const floatContainer = document.getElementById("floating-whatsapp");
    if (floatContainer) {
      const waUrl = this.buildWhatsAppUrl(
        settings.whatsapp_number,
        "Hello, I would like to enquire about booking an appointment at your healthcare centre."
      );
      floatContainer.innerHTML = waUrl
        ? `<a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="floating-wa">WhatsApp Enquiry</a>`
        : `<button type="button" class="floating-wa" onclick="alert('WhatsApp number is not yet configured. Set it in Admin Settings (/admin) to enable direct wa.me chat.')">WhatsApp Enquiry</button>`;
    }
  },
};
