// A model of the app: the panel appears when the pointer comes near the window's
// top edge, sits above the window if there is room and inside it otherwise.
const presets = [
  // place, name, filled part of the icon [x, y, width, height] in 36 × 24, layout it belongs to
  ["left", "Left Half", [4, 4, 13, 16], "wide"],
  ["right", "Right Half", [19, 4, 13, 16], "wide"],
  ["top", "Top Half", [4, 4, 28, 7], "tall"],
  ["bottom", "Bottom Half", [4, 13, 28, 7], "tall"],
  ["center", "Center", [11, 7, 14, 10], ""],
  ["large", "Large", [7, 5, 22, 14], ""],
  ["corner", "Bottom Right", [19, 13, 13, 7], "wide"],
  ["fill", "Fill", [4, 4, 28, 16], ""],
];
const APPROACH = 14; // how close the pointer has to come to the zone
const KEEP = 10; // how far it may stray while the panel is open

const [screen_, win, zone, panel, status_] = ["screen", "window", "zone", "panel", "status"].map((id) => document.getElementById(id));

for (const [place, name, [x, y, w, h], layout] of presets) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = layout;
  button.innerHTML = `<svg viewBox="0 0 36 24" aria-hidden="true"><rect x="1" y="1" width="34" height="22" rx="5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="currentColor"/></svg><span>${name}</span>`;
  button.addEventListener("click", (event) => {
    close();
    win.dataset.place = place;
    win.classList.remove("fresh");
    status_.textContent = `Window moved: ${name}`;
    if (event.detail === 0) zone.focus(); // pressed from the keyboard
  });
  panel.append(button);
}

const isOpen = () => win.classList.contains("open");

function open() {
  if (isOpen()) return;
  const area = screen_.getBoundingClientRect();
  const frame = win.getBoundingClientRect();
  const half = panel.offsetWidth / 2;
  const middle = frame.left + frame.width / 2;
  const shift = Math.max(area.left + 6 + half - middle, 0) + Math.min(area.right - 6 - half - middle, 0);
  panel.style.setProperty("--shift", `${shift}px`);
  win.classList.toggle("inside", frame.top - area.top < panel.offsetHeight + 12);
  win.classList.add("open");
  panel.inert = false;
  zone.setAttribute("aria-expanded", "true");
}

function close() {
  win.classList.remove("open");
  panel.inert = true;
  zone.setAttribute("aria-expanded", "false");
}

const near = (element, { clientX: x, clientY: y }, margin) => {
  const r = element.getBoundingClientRect();
  return x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin;
};

// While the window is moving it may pass under the pointer; that's not pointing at it.
let moving = false;
win.addEventListener("transitionrun", (event) => { if (event.target === win) moving = true; });
for (const type of ["transitionend", "transitioncancel"]) win.addEventListener(type, (event) => { if (event.target === win) moving = false; });

document.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch" || moving) return;
  if (!isOpen()) {
    if (near(zone, event, APPROACH)) open();
  } else if (!near(zone, event, APPROACH + KEEP) && !near(panel, event, KEEP) && !panel.contains(document.activeElement)) {
    close();
  }
});
document.addEventListener("pointerdown", (event) => { if (!win.contains(event.target)) close(); });
document.documentElement.addEventListener("pointerleave", (event) => { if (event.pointerType !== "touch" && !panel.contains(document.activeElement)) close(); });
zone.addEventListener("click", (event) => {
  open();
  if (event.detail === 0) [...panel.children].find((button) => button.offsetParent)?.focus();
});
win.addEventListener("keydown", (event) => { if (event.key === "Escape" && isOpen()) { close(); zone.focus(); } });
panel.addEventListener("focusout", (event) => { if (event.relatedTarget && !panel.contains(event.relatedTarget)) close(); });

new ResizeObserver(() => win.classList.toggle("short", win.clientHeight < 340)).observe(win);
win.classList.add("fresh");

// The update feed knows the current version and the exact file.
fetch("appcast.xml").then((response) => (response.ok ? response.text() : Promise.reject())).then((text) => {
  const item = new DOMParser().parseFromString(text, "text/xml").querySelector("item");
  const url = item?.querySelector("enclosure")?.getAttribute("url");
  if (!url?.startsWith("https://github.com/sergeishere/")) return;
  document.getElementById("download").href = url;
  document.getElementById("version").textContent = item.getElementsByTagName("sparkle:shortVersionString")[0]?.textContent ?? "";
}).catch(() => {});
