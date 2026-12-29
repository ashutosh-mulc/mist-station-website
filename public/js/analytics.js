/** Fire-and-forget page, QR and click tracking. Must never break the page. */
export function createTracker({ machineId, win = window }) {
  function track(eventType, label = "") {
    const payload = JSON.stringify({
      event_type: eventType,
      path: win.location.pathname,
      label,
      machine_id: machineId,
      referrer: win.document.referrer || "",
    });

    if (win.navigator.sendBeacon) {
      win.navigator.sendBeacon("/api/events", new win.Blob([payload], { type: "application/json" }));
      return;
    }
    win
      .fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      })
      .catch(() => {});
  }

  /** A page view, or one QR scan per browser session for ?machine= visits. */
  function trackEntry() {
    if (!machineId) {
      track("page_view");
      return;
    }
    const scanKey = `ms_qr_scanned:${machineId}`;
    try {
      if (win.sessionStorage.getItem(scanKey) === "1") return;
      win.sessionStorage.setItem(scanKey, "1");
    } catch {
      // Storage is unavailable; still record the scan
    }
    track("qr_scan", machineId);
  }

  return { track, trackEntry };
}

/** The ?machine=<id> parameter printed in vending machine QR codes. */
export function machineIdFrom(search) {
  return (new URLSearchParams(search).get("machine") || "").trim().slice(0, 64);
}
