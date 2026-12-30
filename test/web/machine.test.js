import { beforeEach, describe, expect, it, vi } from "vitest";
import { initMachine } from "../../public/js/machine.js";
import { loadPage } from "./harness.js";

const $ = (selector) => document.querySelector(selector);
const change = (scent) => $(`input[name="scent"][value="${scent}"]`).click();
const nozzle = (scent) => $(`.nozzles [data-scent="${scent}"]`);
const marked = () => [...document.querySelectorAll("svg .is-selected")].map((el) => el.dataset.scent);

let tracker;
beforeEach(() => {
  loadPage();
  tracker = { track: vi.fn() };
  initMachine({ root: $("#machine"), tracker });
});

describe("machine model", () => {
  it("shows its controls once the script runs", () => {
    expect($(".machine-presses").hidden).toBe(false);
    expect($(".machine-controls").hidden).toBe(false);
    expect(marked()).toEqual(["1", "1", "1", "1"]); // bottle, button, nozzle, screen dot
  });

  it("has all five scents on every part of the machine", () => {
    const parts = [".shelf", ".screen-dots", ".buttons", ".nozzles", ".machine-presses", ".scents"];
    for (const part of parts) {
      const found = [...document.querySelectorAll(`${part} [data-scent], ${part} input`)];
      expect(found.map((el) => el.dataset.scent ?? el.value), part).toEqual(["1", "2", "3", "4", "5"]);
    }
    for (const scent of [1, 2, 3, 4, 5]) expect($(`#scent-${scent}`), `#scent-${scent}`).not.toBeNull();
  });

  it("shows the chosen scent on the screen and lights its bottle and button", () => {
    change("3");
    expect($(".screen-perfume use").getAttribute("href")).toBe("#scent-3");
    expect(marked()).toEqual(["3", "3", "3", "3"]);
    expect($(".mist").classList.contains("is-spraying")).toBe(false);
  });

  it("chooses a scent when its bottle is clicked", () => {
    $('.shelf-perfume[data-scent="2"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect($('input[name="scent"]:checked').value).toBe("2");
  });

  it("sprays from the nozzle under the silver button pressed", () => {
    $('.machine-presses [data-scent="4"]').click();
    expect($(".mist").getAttribute("transform")).toBe(nozzle("4").getAttribute("transform"));
    expect($(".mist").classList.contains("is-spraying")).toBe(true);
    expect($("#machine-status").textContent).toBe("Spraying scent 4");
    expect($('input[name="scent"]:checked').value).toBe("4");
  });

  it("sprays the chosen scent from the main button, bringing the nozzle into view", () => {
    nozzle("5").scrollIntoView = vi.fn();
    change("5");
    $("#spray-btn").click();
    expect($(".mist").getAttribute("transform")).toBe(nozzle("5").getAttribute("transform"));
    expect(nozzle("5").scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("records only the first spray of a visit", () => {
    $("#spray-btn").click();
    $("#spray-btn").click();
    $('.machine-presses [data-scent="2"]').click();
    expect(tracker.track.mock.calls).toEqual([["cta_click", "machine_spray"]]);
  });
});
