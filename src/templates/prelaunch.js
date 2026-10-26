import { icons } from "../icons.js";
import {
  LOCALES,
  getLocale,
  hrefForLocale,
  pick,
  t,
} from "../i18n.js";
import { esc } from "./layout.js";

const LOGO_ORDER = [
  "national-museum",
  "bagong-pilipinas",
  "embassy-berlin",
  "loren-legarda",
  "nhcp",
  "ethnologisches-museum",
];

function rankLogo(logo) {
  const index = LOGO_ORDER.findIndex((name) => logo.includes(name));
  return index === -1 ? LOGO_ORDER.length : index;
}

function renderLogos(site) {
  return [...(site.partners ?? [])]
    .sort((a, b) => rankLogo(a.logo) - rankLogo(b.logo))
    .map((partner) => {
      const file = partner.logo.split("/").pop();
      return `<li><img src="${esc(`${site.basePath}prelaunch/logos/${file}`)}" alt="${esc(partner.name)}" decoding="async"></li>`;
    })
    .join("\n          ");
}

function renderLangLinks() {
  if (LOCALES.length < 2) return "";
  const current = getLocale();
  const items = LOCALES.filter((locale) => locale.id !== current)
    .map((locale) => {
      const href = hrefForLocale("/prelaunch/", locale.id);
      return `<li><a href="${esc(href)}" hreflang="${esc(locale.hreflang)}" lang="${esc(locale.hreflang)}">${esc(locale.label)}</a></li>`;
    })
    .join("");
  if (!items) return "";
  return `<nav class="prelaunch-langs" aria-label="${esc(t("language"))}"><ul>${items}</ul></nav>`;
}

function renderPoster(poster) {
  const srcset = (variants) =>
    variants.map((variant) => `${esc(variant.url)} ${variant.w}w`).join(", ");
  const fallback = poster.fallback;
  return `<picture>
    <source type="image/avif" srcset="${srcset(poster.avif)}" sizes="100vw">
    <source type="image/webp" srcset="${srcset(poster.webp)}" sizes="100vw">
    <img class="countdown__bg" src="${esc(fallback.url)}" alt="" width="${fallback.w}" height="${fallback.h}" loading="eager" decoding="async" fetchpriority="high">
  </picture>`;
}

export function renderPrelaunch({ site, assets, poster }) {
  const locale = getLocale();
  const homeHref = hrefForLocale(site.basePath, locale);
  const timeUrl = `${site.basePath}prelaunch/time`;
  const units = [["h", "launchHours"], ["m", "launchMinutes"], ["s", "launchSeconds"]]
    .map(([unit, key]) => `<div class="countdown__unit"><span class="countdown__num" data-unit="${unit}">00</span><span class="countdown__name">${esc(t(key))}</span></div>`)
    .join("\n          ");

  return `<!DOCTYPE html>
<html lang="${esc(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="${esc(assets.favicon)}" type="image/x-icon">
  <meta name="theme-color" content="#5a1210">
  <meta name="robots" content="noindex, nofollow">
  <title>${esc(t("launchTitle"))} — ${esc(pick(site.siteTitle))}</title>
  <meta name="description" content="${esc(t("launchSubtitle"))}">
  <link rel="stylesheet" href="${esc(assets.css)}">
  <script type="module" src="${esc(assets.prelaunchJs)}" defer></script>
  <noscript><style>.countdown__clock{display:none}</style></noscript>
</head>
<body class="prelaunch-page">
  <main class="countdown" id="main" data-pagefind-ignore
    data-home="${esc(homeHref)}"
    data-time-url="${esc(timeUrl)}">
    ${renderPoster(poster)}
    <div class="countdown__scrim"></div>
    <div class="countdown__inner">
      <div class="countdown__clock" role="timer" hidden>
        <p class="countdown__days">
          <span class="countdown__days-num" data-unit="d">0</span>
          <span class="countdown__days-label" data-one="${esc(t("launchDayToGo"))}">${esc(t("launchDaysToGo"))}</span>
        </p>
        <div class="countdown__units">
          ${units}
        </div>
      </div>
      <p class="countdown__error" data-countdown-error role="status" hidden>${esc(t("launchCountdownUnavailable"))}</p>
      <noscript>
        <p class="countdown__noscript">${esc(t("launchNoScript"))}</p>
      </noscript>
      <div class="countdown__main">
        <h1 class="countdown__title">${esc(t("launchTitle"))}</h1>
        <p class="countdown__subtitle">${esc(t("launchSubtitle"))}</p>
        <p class="countdown__soon">${esc(t("launchSoonAt"))}</p>
        <p class="countdown__url">${esc(t("launchUrl"))}</p>
      </div>
      <div class="countdown__strip">
        <ul class="countdown__logos">
          ${renderLogos(site)}
        </ul>
        <p class="countdown__hashtag">${esc(t("launchHashtag"))}</p>
        <div class="countdown__social">
          <p><span class="countdown__icons" aria-hidden="true">${icons.facebook}${icons.youtube}</span>${esc(t("launchSocialName"))}</p>
          <p><span class="countdown__icons" aria-hidden="true">${icons.instagram}${icons.x}</span>${esc(t("launchSocialHandle"))}</p>
        </div>
      </div>
      ${renderLangLinks()}
    </div>
  </main>
</body>
</html>
`;
}
