const TEXT_FIELDS = ["name", "company", "email", "phone", "location", "message"];

const MESSAGES = {
  missing: "Please enter your name and work email.",
  widgetUnavailable: "Verification could not load. Please refresh the page and try again.",
  widgetIncomplete: "Please complete the verification check, then send again.",
  failed: "Could not submit your enquiry right now. Please try again.",
  network: "Network error while sending your enquiry. Please try again.",
  success: "Thank you — your enquiry has been received. Our team will reach out soon.",
};

export function readEnquiry(formData, machineId) {
  const value = (name) => String(formData.get(name) || "").trim();
  return {
    ...Object.fromEntries(TEXT_FIELDS.map((name) => [name, value(name)])),
    type: value("type") || "Other",
    source: machineId ? `qr:${machineId}` : "website",
  };
}

export function initEnquiryForm({ form, submitButton, status, widget, tracker, machineId, win = window }) {
  function showStatus(message, kind) {
    // textContent, never innerHTML: server messages are shown as plain text
    status.textContent = message;
    status.className = `form-status is-${kind}`;
    status.hidden = false;
  }

  async function send(payload) {
    const response = await win.fetch("/api/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    return { ok: response.ok, error: result.error };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitButton.disabled) return;
    status.hidden = true;

    const payload = readEnquiry(new win.FormData(form), machineId);
    if (!payload.name || !payload.email) return showStatus(MESSAGES.missing, "error");
    if (!widget.isReady()) return showStatus(MESSAGES.widgetUnavailable, "error");
    payload.turnstileToken = widget.token();
    if (!payload.turnstileToken) return showStatus(MESSAGES.widgetIncomplete, "error");

    const originalLabel = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Sending...";

    try {
      const result = await send(payload);
      if (!result.ok) return showStatus(result.error || MESSAGES.failed, "error");
      form.reset();
      tracker.track("enquiry_submitted", payload.type);
      showStatus(MESSAGES.success, "success");
    } catch {
      showStatus(MESSAGES.network, "error");
    } finally {
      widget.reset(); // tokens are single-use
      submitButton.disabled = false;
      submitButton.textContent = originalLabel;
    }
  });
}
