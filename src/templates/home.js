import { icons } from "../icons.js";
import { objectLead, orderedPersonas, personaCard } from "./fragments.js";
import { esc } from "./layout.js";
import { hubInteractives, interactiveCover } from "./interactive.js";
import { renderImage } from "./media.js";
import { localizeHref, pick, t } from "../i18n.js";

function renderHeroCtas(site) {
  if (!site.heroCtas?.length) return "";
  const rows = [];
  let row = [];
  for (const cta of site.heroCtas) {
    if (cta.newRow && row.length) {
      rows.push(row);
      row = [];
    }
    const variant = cta.video ? "hero-btn--primary" : "hero-btn--ghost";
    if (cta.video) {
      const url = `${site.basePath}${cta.video}`;
      const small = cta.videoSmall
        ? ` data-video-small="${esc(`${site.basePath}${cta.videoSmall}`)}"`
        : "";
      row.push(`<a class="hero-btn ${variant}" href="${esc(url)}" data-video="${esc(url)}"${small}>${icons.play}${esc(pick(cta.label))}</a>`);
    } else {
      row.push(`<a class="hero-btn ${variant}" href="${esc(localizeHref(cta.href))}">${esc(pick(cta.label))}</a>`);
    }
  }
  if (row.length) rows.push(row);
  const groups = rows
    .map((buttons) => `<div class="hero__actions-row">
        ${buttons.join("\n        ")}
      </div>`)
    .join("\n      ");
  return `\n    <div class="hero__actions">
      ${groups}
    </div>`;
}

function renderHero(site) {
  return `<section class="hero band band--dark">
  <video class="hero__video" muted loop playsinline preload="metadata" poster="${site.basePath}img/hero-poster.webp" aria-hidden="true" tabindex="-1">
    <source src="${site.basePath}video/hero-banner.mp4" type="video/mp4">
  </video>
  <div class="hero__scrim"></div>
  <div class="container hero__inner">
    <h1 class="hero__title">${esc(pick(site.exhibitionTitle).replace(/\band\b/, "&"))}:<br>
      <span class="hero__subtitle">${esc(pick(site.exhibitionSubtitle))}</span></h1>
    <p class="hero__intro">${esc(pick(site.description))}</p>${renderHeroCtas(site)}
  </div>
</section>`;
}

const HOME_3D_CARDS = 4;

function model3dCard(site, obj) {
  const model = (
    obj.model3d
  );
  const media = renderImage({
    site,
    image: { src: model.cardPoster ?? model.poster, alt: model.altText },
    className: "models3d__img",
    sizes: "min(18rem, 78vw)",
  });
  const lead = objectLead(obj);
  const title = `<span class="models3d__native"${lead.lang ? ` lang="${lead.lang}"` : ""}>${esc(lead.name)}</span>`;
  return `<li class="models3d__item">
  <a class="models3d__link" href="${esc(localizeHref(`/${obj.section}/${obj.id}/`))}">
    <span class="models3d__media">${media}
      <span class="models3d__badge" aria-hidden="true">${icons.cube}3D</span>
    </span>
    <span class="models3d__body">
      ${title}
    </span>
  </a>
</li>`;
}

function render3dGallery(site, objects) {
  const models = objects.filter((o) => o.model3d);
  if (!models.length) return "";
  const byId = new Map(models.map((o) => [o.id, o]));
  const curated = (site.home3dObjects ?? [])
    .map((id) => byId.get(id))
    .filter((o) => Boolean(o));
  const cards = curated.length
    ? curated.slice(0, HOME_3D_CARDS)
    : Array.from({ length: HOME_3D_CARDS }, (_, i) => models[i % models.length]);
  return `<div class="band home-3d">
  <div class="container">
    <section class="models3d" aria-labelledby="models3d-h">
      <h2 class="models3d__heading" id="models3d-h">${esc(t("home3dHeading"))}</h2>
      <p class="models3d__intro">${esc(t("home3dIntro"))}</p>
      <ul class="models3d__scroller">
${cards.map((obj) => model3dCard(site, obj)).join("\n")}
      </ul>
    </section>
  </div>
</div>`;
}

function interactiveCard(site, interactive, obj) {
  const src = interactiveCover(interactive) ?? "";
  const media = renderImage({
    site,
    image: { src, alt: "" },
    className: "models3d__img models3d__img--cover",
    sizes: "min(18rem, 78vw)",
  });
  const lead = obj
    ? objectLead(obj)
    : interactive.type === "ispy"
      ? { name: t("interactiveIspyTitle"), lang: undefined }
      : { name: t("interactiveMatchTitle"), lang: undefined };
  const badge = interactive.type === "match"
    ? `${icons.cards}${esc(t("cardGameBadge"))}`
    : interactive.type === "ispy"
      ? `${icons.eye}${esc(t("ispyBadge"))}`
      : `${icons.grid}${esc(t("puzzleBadge"))}`;
  return `<li class="models3d__item">
  <a class="models3d__link" href="${esc(localizeHref(`/interactive/${interactive.id}/`))}">
    <span class="models3d__media">${media}
      <span class="models3d__badge" aria-hidden="true">${badge}</span>
    </span>
    <span class="models3d__body">
      <span class="models3d__native"${lead.lang ? ` lang="${lead.lang}"` : ""}>${esc(interactive.cardTitle ?? lead.name)}</span>
    </span>
  </a>
</li>`;
}

function renderInteractives(site, interactives, objects) {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const cards = hubInteractives(interactives, byId)
    .filter((i) => i.type === "match" || i.type === "ispy" || (i.type === "puzzle" && byId.has(i.object ?? "")))
    .map((i) => interactiveCard(site, i, byId.get(i.object ?? "")));
  if (!cards.length) return "";
  return `<div class="band home-3d home-interactives">
  <div class="container">
    <section class="models3d" aria-labelledby="interactives-h">
      <h2 class="models3d__heading" id="interactives-h">${esc(t("homeInteractivesHeading"))}</h2>
      <p class="models3d__intro">${esc(t("homeInteractivesIntro"))}</p>
      <ul class="models3d__scroller">
${cards.join("\n")}
      </ul>
    </section>
  </div>
</div>`;
}

function renderPersonas(site, sections) {
  const personas = orderedPersonas(site, sections);
  if (!personas.length) return "";
  return `<div class="band home-personas">
  <div class="container">
    <section class="persona-section" aria-labelledby="personas-h">
      <h2 class="persona-section__heading" id="personas-h">${esc(t("exploreExhibition"))}</h2>
      <ul class="persona-list">
${personas.map((s) => personaCard(site, s)).join("\n")}
      </ul>
    </section>
  </div>
</div>`;
}

function renderTeaser(site, teaser) {
  const accent = teaser.accent ? ` teaser--${esc(teaser.accent)}` : "";
  const text = teaser.text
    ? `\n      <p class="teaser__text">${esc(pick(teaser.text))}</p>`
    : "";
  const media = teaser.image
    ? `\n    <span class="teaser__media">${renderImage({ site, image: teaser.image, className: "teaser__img", sizes: "(min-width: 90rem) 42.75rem, (min-width: 48rem) calc((100vw - 4.5rem) / 2), calc(100vw - 3rem)" })}</span>`
    : "";
  return `<article class="teaser${accent}">
    <div class="teaser__content">
      <h2 class="teaser__heading">${esc(pick(teaser.heading))}</h2>${text}
      <a class="teaser__more" href="${esc(localizeHref(teaser.href))}">${esc(t("readMore"))} ${icons.arrow}</a>
    </div>${media}
  </article>`;
}

function renderTeasers(site) {
  if (!site.homeTeasers?.length) return "";
  return `<div class="band band--light home-teasers">
  <div class="container">
    <div class="teaser-grid">
    ${site.homeTeasers.map((t) => renderTeaser(site, t)).join("\n    ")}
    </div>
  </div>
</div>`;
}

function renderQuote(site) {
  const q = site.homeQuote;
  if (!q) return "";
  const signature = icons["rizal-signature"]
    ? `<span class="pullquote__signature">${icons["rizal-signature"]}<img class="pullquote__signature-anim" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-anim-src="${esc(site.basePath)}img/rizal-signature.webp" alt="" aria-hidden="true" width="480" height="208" hidden></span>
      <span class="visually-hidden">${esc(q.attribution)}</span>`
    : esc(q.attribution);
  return `<div class="band home-quote">
  <div class="container">
    <p class="pullquote">${signature}</p>
  </div>
</div>`;
}

export function renderHome({ site, sections = [], objects = [], interactives = [] }) {
  return [
    renderHero(site),
    render3dGallery(site, objects),
    renderInteractives(site, interactives, objects),
    renderPersonas(site, sections),
    renderQuote(site),
    renderTeasers(site),
  ]
    .filter(Boolean)
    .join("\n");
}
