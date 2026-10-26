const countdown = document.querySelector("[data-time-url]");
if (countdown instanceof HTMLElement) {
  const home = countdown.getAttribute("data-home") || "/";
  const timeUrl = countdown.getAttribute("data-time-url");
  const nums = Object.fromEntries(
    [...countdown.querySelectorAll("[data-unit]")].map((el) => [el.getAttribute("data-unit"), el]),
  );
  const clock = countdown.querySelector(".countdown__clock");
  const error = countdown.querySelector("[data-countdown-error]");
  const daysRow = countdown.querySelector(".countdown__days");
  const daysLabel = countdown.querySelector(".countdown__days-label");
  const many = daysLabel?.textContent ?? "";
  const one = daysLabel?.getAttribute("data-one") ?? many;
  const pad = (n) => String(n).padStart(2, "0");
  const set = (unit, value) => {
    const el = nums[unit];
    if (el) el.textContent = value;
  };

  let launch = NaN;
  let baseline = 0;
  let perfStart = 0;
  let timer;
  const now = () => baseline + (performance.now() - perfStart);

  const tick = () => {
    const left = Math.max(0, Math.ceil((launch - now()) / 1000));
    const days = Math.floor(left / 86400);
    const underDay = days < 1;
    set("d", String(days));
    if (daysRow) daysRow.hidden = underDay;
    if (clock) clock.classList.toggle("is-under-day", underDay);
    if (daysLabel) daysLabel.textContent = days === 1 ? one : many;
    set("h", pad(Math.floor(left / 3600) % 24));
    set("m", pad(Math.floor(left / 60) % 60));
    set("s", pad(left % 60));
    if (left === 0) {
      location.replace(home);
      return;
    }
    timer = setTimeout(tick, 1000 - (now() % 1000));
  };

  const start = (launchMs, serverMs) => {
    launch = launchMs;
    baseline = Number.isFinite(serverMs) ? serverMs : Date.now();
    perfStart = performance.now();
    if (clock) clock.hidden = false;
    if (error) error.hidden = true;
    tick();
  };

  const unavailable = () => {
    if (clock) clock.hidden = true;
    if (error) error.hidden = false;
  };

  if (clock) clock.hidden = true;

  if (!timeUrl) {
    unavailable();
  } else {
    const url = new URL(timeUrl, location.href);
    url.searchParams.set("t", String(Date.now()));
    fetch(url, { cache: "no-store" })
      .then((response) => {
        if (response.headers.get("x-launch-open") === "1") {
          location.replace(home);
          return;
        }
        const launchHeader = response.headers.get("x-launch-at");
        const serverHeader = response.headers.get("x-server-time");
        const launchMs = launchHeader === null ? NaN : Number(launchHeader);
        const serverMs = serverHeader === null ? NaN : Number(serverHeader);
        if (!Number.isFinite(launchMs)) {
          unavailable();
          return;
        }
        start(launchMs, serverMs);
      })
      .catch(unavailable);
  }
}
