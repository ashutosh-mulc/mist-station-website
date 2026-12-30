import { createTracker, machineIdFrom } from "./analytics.js";
import { initEnquiryForm } from "./enquiry-form.js";
import { initMachine } from "./machine.js";
import { createTurnstileWidget } from "./turnstile.js";

const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

const machineId = machineIdFrom(window.location.search);
const tracker = createTracker({ machineId });
tracker.trackEntry();

for (const el of document.querySelectorAll("[data-track]")) {
  el.addEventListener("click", () => tracker.track("cta_click", el.dataset.track));
}

const machine = document.getElementById("machine");
if (machine) initMachine({ root: machine, tracker });

const form = document.getElementById("enquiry");
const submitButton = document.getElementById("submit-btn");
const status = document.getElementById("form-status");
const container = document.getElementById("turnstile");

if (form && submitButton && status && container) {
  const widget = createTurnstileWidget({ container });
  initEnquiryForm({ form, submitButton, status, widget, tracker, machineId });
  widget.render();
}
