(() => {
  const yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // Capture optional ?machine=<id> parameter for future QR codes on vending machines
  const params = new URLSearchParams(window.location.search);
  const machineId = (params.get("machine") || "").trim().slice(0, 64);

  function trackEvent(eventType, label = "") {
    const payload = JSON.stringify({
      event_type: eventType,
      path: window.location.pathname,
      label,
      machine_id: machineId,
      referrer: document.referrer || "",
    });

    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon("/api/events", blob);
      return;
    }

    fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Non-blocking analytics
    });
  }

  // Log initial page view (or QR scan once per browser session if ?machine= is present)
  if (machineId) {
    const scanKey = `ms_qr_scanned:${machineId}`;
    let alreadyScanned = false;
    try {
      alreadyScanned = window.sessionStorage.getItem(scanKey) === "1";
      if (!alreadyScanned) {
        window.sessionStorage.setItem(scanKey, "1");
      }
    } catch {
      // sessionStorage unavailable; still record the scan
    }
    if (!alreadyScanned) {
      trackEvent("qr_scan", machineId);
    }
  } else {
    trackEvent("page_view", "");
  }

  // Track CTA clicks
  document.querySelectorAll("[data-track]").forEach((el) => {
    el.addEventListener("click", () => {
      trackEvent("cta_click", el.getAttribute("data-track") || "");
    });
  });

  // Partnership enquiry form
  const form = document.getElementById("enquiry");
  const submitBtn = document.getElementById("submit-btn");
  const statusEl = document.getElementById("form-status");

  if (!form || !submitBtn || !statusEl) return;

  // Turnstile bot check. The site key is public and comes from the Worker config.
  let widgetId;

  async function renderTurnstile() {
    try {
      const { turnstileSiteKey } = await (await fetch("/api/config")).json();
      if (!turnstileSiteKey || !window.turnstile) return;
      widgetId = window.turnstile.render("#turnstile", {
        sitekey: turnstileSiteKey,
        action: "enquiry",
        theme: "dark",
      });
    } catch {
      // The submit handler reports that verification is unavailable
    }
  }

  renderTurnstile();

  function showStatus(message, kind) {
    statusEl.textContent = message;
    statusEl.className = `form-status is-${kind}`;
    statusEl.hidden = false;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    statusEl.hidden = true;

    const data = new FormData(form);
    const payload = {
      name: String(data.get("name") || "").trim(),
      company: String(data.get("company") || "").trim(),
      email: String(data.get("email") || "").trim(),
      phone: String(data.get("phone") || "").trim(),
      type: String(data.get("type") || "Other").trim(),
      location: String(data.get("location") || "").trim(),
      message: String(data.get("message") || "").trim(),
      source: machineId ? `qr:${machineId}` : "website",
    };

    if (!payload.name || !payload.email) {
      showStatus("Please enter your name and work email.", "error");
      return;
    }

    if (widgetId === undefined) {
      showStatus("Verification could not load. Please refresh the page and try again.", "error");
      return;
    }
    payload.turnstileToken = window.turnstile.getResponse(widgetId) || "";
    if (!payload.turnstileToken) {
      showStatus("Please complete the verification check, then send again.", "error");
      return;
    }

    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending...";

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        showStatus(
          result.error || "Could not submit your enquiry right now. Please try again.",
          "error",
        );
        return;
      }

      form.reset();
      trackEvent("enquiry_submitted", payload.type);
      showStatus(
        "Thank you — your enquiry has been received. Our team will reach out soon.",
        "success",
      );
    } catch {
      showStatus("Network error while sending your enquiry. Please try again.", "error");
    } finally {
      // Tokens are single-use, so get a fresh one for any retry
      window.turnstile.reset(widgetId);
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
})();
