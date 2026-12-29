/** Turnstile bot check widget. The site key is public and comes from the Worker. */
export function createTurnstileWidget({ container, win = window }) {
  let widgetId;

  return {
    async render() {
      try {
        const { turnstileSiteKey } = await (await win.fetch("/api/config")).json();
        if (!turnstileSiteKey || !win.turnstile) return;
        widgetId = win.turnstile.render(container, {
          sitekey: turnstileSiteKey,
          action: "enquiry",
          theme: "dark",
        });
      } catch {
        // isReady() stays false and the form tells the visitor
      }
    },
    isReady: () => widgetId !== undefined,
    token: () => (widgetId === undefined ? "" : win.turnstile.getResponse(widgetId) || ""),
    reset() {
      if (widgetId !== undefined) win.turnstile.reset(widgetId);
    },
  };
}
