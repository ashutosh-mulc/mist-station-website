const SVG_NS = "http://www.w3.org/2000/svg";
const DROPLETS = 34;

/** The working model of the machine: choose one of the scents, then press to spray. */
export function initMachine({ root, tracker }) {
  const scents = [...root.querySelectorAll('input[name="scent"]')];
  const screen = root.querySelector(".screen-perfume use");
  const status = root.querySelector("#machine-status");
  const mist = createMist(root.querySelector(".mist"));
  let sprayTracked = false;

  const selected = () => scents.find((input) => input.checked).value;

  function select(scent) {
    for (const input of scents) input.checked = input.value === scent;
    for (const el of root.querySelectorAll("svg [data-scent]")) {
      el.classList.toggle("is-selected", el.dataset.scent === scent);
    }
    screen.setAttribute("href", `#scent-${scent}`);
  }

  function spray(scent) {
    select(scent);
    const nozzle = root.querySelector(`.nozzles [data-scent="${scent}"]`);
    // On small screens the button can be far below the nozzles
    nozzle.scrollIntoView?.({ block: "nearest" });
    mist.releaseFrom(nozzle);
    status.textContent = `Spraying scent ${scent}`;
    if (sprayTracked) return;
    sprayTracked = true;
    tracker.track("cta_click", "machine_spray");
  }

  for (const input of scents) input.addEventListener("change", () => select(input.value));
  for (const perfume of root.querySelectorAll(".shelf-perfume")) {
    perfume.addEventListener("click", () => select(perfume.dataset.scent));
  }
  for (const button of root.querySelectorAll(".machine-presses button")) {
    button.addEventListener("click", () => spray(button.dataset.scent));
  }
  root.querySelector("#spray-btn").addEventListener("click", () => spray(selected()));

  // The controls do nothing without this script, so they stay hidden until now
  for (const el of root.querySelectorAll(".machine-presses, .machine-controls")) el.hidden = false;
  select(selected());
}

/** A burst of mist. machine.css animates it; each droplet gets its own path here. */
function createMist(group) {
  const circle = (className, radius) => {
    const el = group.ownerDocument.createElementNS(SVG_NS, "circle");
    el.setAttribute("class", className);
    el.setAttribute("r", String(radius));
    group.append(el);
    return el;
  };

  for (let i = 0; i < 3; i++) circle("puff", 60);
  for (let i = 0; i < DROPLETS; i++) {
    const angle = Math.random() * 2 * Math.PI;
    const distance = 60 + Math.random() * 150;
    const droplet = circle("droplet", 1.5 + Math.random() * 3);
    droplet.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    droplet.style.setProperty("--dy", `${Math.sin(angle) * distance * 0.8}px`);
    droplet.style.setProperty("--delay", `${Math.random() * 0.35}s`);
  }

  return {
    releaseFrom(nozzle) {
      group.setAttribute("transform", nozzle.getAttribute("transform"));
      group.classList.remove("is-spraying");
      group.getBoundingClientRect(); // lets a repeated press restart the animation
      group.classList.add("is-spraying");
    },
  };
}
