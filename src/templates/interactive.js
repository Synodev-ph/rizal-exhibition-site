import { esc, seoTitle } from "./layout.js";
import { imageAspect, imageUrl, renderImage } from "./media.js";
import { objectLead, renderMarkdown, renderPager } from "./fragments.js";
import { icons } from "../icons.js";
import { localizeHref, pick, t } from "../i18n.js";

// Interactives shown on the hub, in exhibition order.
export function hubInteractives(interactives, objectById) {
  const order = (i) => objectById.get(i.object ?? "")?.order ?? Infinity;
  return interactives.filter((i) => i.draft !== true).sort((a, b) => order(a) - order(b));
}

// Title of a game that is not built around a single object.
function gameTitle(i) {
  if (i.type === "match") return t("interactiveMatchTitle");
  if (i.type === "ispy") return t("interactiveIspyTitle");
  return undefined;
}

// Cover image of an interactive (home and hub cards, social image).
export function interactiveCover(i) {
  if (i.type === "match") return i.image ?? i.cards?.[0]?.image;
  return i.image;
}

function pagerNames(objectById) {
  const lead = (i) => objectLead((objectById.get(i.object ?? "")));
  return {
    hrefFor: (i) => `/interactive/${i.id}/`,
    nameFor: (i) => gameTitle(i) ?? lead(i).name,
    langFor: (i) => (gameTitle(i) ? undefined : lead(i).lang),
  };
}

function pager({ prev, next, objectById }) {
  return renderPager({ prev, next, ...pagerNames(objectById), ariaLabel: t("browseInteractives") });
}

function panelNav({ prev, next, objectById }) {
  if (!prev && !next) return "";
  const { hrefFor, nameFor, langFor } = pagerNames(objectById);
  const link = (item, dir, label) => {
    if (!item) return "";
    const lang = langFor(item);
    const name = `<span class="visually-hidden">: <span${lang ? ` lang="${esc(lang)}"` : ""}>${esc(nameFor(item))}</span></span>`;
    const text = `<span class="puzzle__control-label">${esc(label)}${name}</span>`;
    const icon = icons[dir === "prev" ? "arrow-left" : "arrow-right"];
    return `<a class="puzzle-btn puzzle__control puzzle__nav-link--${dir}" href="${esc(localizeHref(hrefFor(item)))}" rel="${dir}">${dir === "prev" ? icon + text : text + icon}</a>`;
  };
  return `<nav class="puzzle__nav" aria-label="${esc(t("browseInteractives"))}">
        ${link(prev, "prev", t("previous"))}
        ${link(next, "next", t("next"))}
      </nav>`;
}

const oneStop = (text) => text.replaceAll("..", ".");

export function interactiveTitle({ site, interactive, objectById }) {
  const name = gameTitle(interactive) ??
    objectLead((objectById.get(interactive.object ?? ""))).name;
  return seoTitle(name, pick(site.siteTitle));
}

export function interactiveDescription({ interactive, objectById }) {
  const seo = pick(interactive.seoDescription);
  if (seo) return seo;
  if (interactive.type === "match") return t("matchDescription");
  if (interactive.type === "ispy") return t("ispyDescription");
  const object = (objectById.get(interactive.object ?? ""));
  const lead = objectLead(object);
  return oneStop(object.title.en
    ? t("puzzleDescription", { title: lead.name, subtitle: object.title.en })
    : t("puzzleDescriptionEn", { title: lead.name }));
}

function breadcrumb(site, current, langAttr = "") {
  return `<nav class="breadcrumb" aria-label="${esc(t("breadcrumb"))}">
    <ol class="breadcrumb__list">
      <li><a href="${esc(localizeHref(site.basePath))}">${esc(t("home"))}</a></li>
      <li><a href="${esc(localizeHref("/interactive/"))}">${esc(t("interactives"))}</a></li>
      <li><span aria-current="page"${langAttr}>${esc(current)}</span></li>
    </ol>
  </nav>`;
}

function msgAttrs(msgs) {
  return Object.entries(msgs)
    .map(([k, v]) => `data-msg-${k}="${esc(v)}"`)
    .join("\n    ");
}

function solvedDialog(kicker, title, text) {
  return `<dialog class="puzzle-dialog" data-puzzle-dialog aria-labelledby="puzzle-solved-title">
    <canvas class="puzzle-dialog__confetti" data-puzzle-confetti aria-hidden="true"></canvas>
    <div class="puzzle-dialog__card">
      <p class="puzzle-dialog__kicker">${esc(kicker)}</p>
      <h2 class="puzzle-dialog__title" id="puzzle-solved-title">${esc(title)}</h2>
      <p class="puzzle-dialog__text">${text}</p>
      <dl class="puzzle__stats puzzle-dialog__stats">
          ${stats("puzzle").replaceAll("data-puzzle-", "data-dialog-")}
      </dl>
      <div class="puzzle__share puzzle-dialog__share">
        <span class="puzzle__share-label">${esc(t("puzzleShare"))}</span>
        <div class="puzzle__share-list">
          ${shareButtons("data-puzzle-share")}
        </div>
      </div>
      <p class="puzzle__note" data-dialog-share-status role="status" aria-live="polite"></p>
      <div class="puzzle-dialog__actions">
        <button class="puzzle-btn puzzle-btn--primary" type="button" data-puzzle-again>${esc(t("puzzlePlayAgain"))}</button>
        <button class="puzzle-btn" type="button" data-dialog-close>${esc(t("close"))}</button>
      </div>
    </div>
  </dialog>`;
}

function infoDialog(instructionsKey) {
  return `<dialog class="puzzle-dialog puzzle-dialog--info" data-puzzle-info-dialog aria-labelledby="puzzle-info-title">
    <div class="puzzle-dialog__card">
      <h2 class="puzzle-dialog__title" id="puzzle-info-title">${esc(t("puzzleHowTo"))}</h2>
      <p class="puzzle-dialog__text">${esc(t(instructionsKey))}</p>
      <div class="puzzle-dialog__actions">
        <button class="puzzle-btn" type="button" data-dialog-close>${esc(t("close"))}</button>
      </div>
    </div>
  </dialog>`;
}

function shareBlock() {
  return `<div class="puzzle__share">
        <span class="puzzle__share-label">${esc(t("puzzleShare"))}</span>
        <div class="puzzle__share-list">
          ${shareButtons("data-puzzle-share")}
        </div>
      </div>
      <p class="puzzle__note" data-puzzle-share-status role="status" aria-live="polite"></p>`;
}

function control(key, icon, attrs, extra = "") {
  return `<button class="puzzle-btn puzzle__control${extra}" type="button" ${attrs}>${icons[icon]}<span class="puzzle__control-label">${esc(t(key))}</span></button>`;
}

function soundControl(attr = "data-match-sound") {
  return `<button class="puzzle-btn puzzle__control puzzle__control--sound" type="button" ${attr} aria-pressed="true"><span class="puzzle__control-icon puzzle__control-icon--on">${icons["sound-on"]}</span><span class="puzzle__control-icon puzzle__control-icon--off">${icons["sound-off"]}</span><span class="puzzle__control-label">${esc(t("matchSound"))}</span></button>`;
}

function shareButtons(attr) {
  return [
    ["facebook", "Facebook"],
    ["x", "X"],
    ["instagram", "Instagram"],
  ]
    .map(
      ([id, name]) =>
        `<button class="puzzle__share-btn" type="button" ${attr}="${id}" aria-label="${esc(t("puzzleShareTo", { platform: name }))}">${icons[id]}</button>`,
    )
    .join("\n          ");
}

function stats(prefix) {
  return `<div class="${prefix}__stat"><dt>${esc(t("puzzleTime"))}</dt><dd data-puzzle-time>0:00</dd></div>
          <div class="${prefix}__stat"><dt>${esc(t("puzzleMoves"))}</dt><dd data-puzzle-moves>0</dd></div>`;
}

function renderPuzzle(p) {
  const { site, interactive, objectById } = p;
  const object = (objectById.get(interactive.object ?? ""));
  const lead = objectLead(object);
  const title = lead.name;
  const langAttr = lead.lang ? ` lang="${lead.lang}"` : "";
  const shareName = title;
  const sizes = interactive.sizes ?? [3, 4, 5];
  const image = object.images.find((img) => img.src === interactive.image) ?? {
    src: interactive.image ?? "",
    alt: "",
  };
  const peek = renderImage({
    site,
    image: { ...image, alt: "" },
    className: "puzzle__peek-img",
    sizes: "(min-width: 60rem) 60vw, 100vw",
  });

  const msgs = {
    tile: t("puzzleTile"),
    error: t("puzzleLoadError"),
    solved: t("puzzleSolvedStatus"),
    "show-numbers": t("puzzleShowNumbers"),
    "hide-numbers": t("puzzleHideNumbers"),
    "share-title": t("puzzleShareTitle", { title: shareName }),
    "share-text": t("puzzleShareText", { title: shareName }),
    "share-copied": t("puzzleShareCopied"),
  };
  return `<section class="puzzle band band--light" data-puzzle${interactive.draft ? " data-pagefind-ignore" : ""}
    data-image="${esc(imageUrl(site, image.src))}"
    data-sizes="${sizes.join(",")}"
    ${msgAttrs(msgs)}>
  <div class="container">
  ${breadcrumb(site, title, langAttr)}
  <div class="puzzle__layout">
    <div class="puzzle__heading">
      <h1 class="puzzle__title"${langAttr}>${esc(title)}</h1>${lead.lang && object.title.en ? `\n      <p class="puzzle__subtitle">${esc(object.title.en)}</p>` : ""}
      <a class="puzzle-btn puzzle__artwork" href="${esc(localizeHref(`/${object.section}/${object.id}/`))}">${icons["arrow-left"]}<span>${esc(t("puzzleViewArtwork"))}</span></a>
    </div>
    <div class="puzzle__stage">
      <div class="puzzle__frame">
        <div class="puzzle__board" data-puzzle-board role="group" aria-label="${esc(t("puzzleBoard", { title }))}">
          <p class="puzzle__loading">${esc(t("puzzleLoading"))}</p>
        </div>
        <div class="puzzle__peek" aria-hidden="true">${peek}</div>
      </div>
    </div>
    <div class="puzzle__panel">
      <dl class="puzzle__stats">
          ${stats("puzzle")}
          <div class="puzzle__stat"><dt>${esc(t("puzzleTiles"))}</dt><dd data-puzzle-tiles>${sizes[0]}×${sizes[0]}</dd></div>
      </dl>
      <p class="puzzle__instructions">${esc(t("puzzleInstructions"))}</p>
      <div class="puzzle__controls">
        ${control("puzzlePeek", "eye", "data-puzzle-peek-btn")}
        ${control("puzzleShowNumbers", "hash", 'data-puzzle-numbers aria-pressed="false"')}
        ${control("puzzleSize", "grid", "data-puzzle-size")}
        ${control("puzzleShuffle", "shuffle", "data-puzzle-shuffle")}
        ${control("puzzleHowTo", "info", "data-puzzle-info", " puzzle__control--info")}
      </div>
      ${panelNav(p)}
      ${shareBlock()}
      <p class="puzzle__status" data-puzzle-status role="status" aria-live="polite" hidden></p>
    </div>
  </div>
  ${pager(p)}
  </div>
  ${solvedDialog(t("puzzleSolvedKicker"), t("puzzleSolvedTitle"), esc(oneStop(t("puzzleSolvedText", { title: shareName }))))}
  ${infoDialog("puzzleInstructions")}
</section>`;
}

// Cards whose objects are published, with their objects resolved.
function matchCards({ interactive, objectById }) {
  return (interactive.cards ?? []).flatMap((card) => {
    const object = objectById.get(card.object);
    if (!object) return [];
    const image = object.images.find((img) => img.src === card.image) ?? { src: card.image, alt: card.alt ?? "" };
    return [{ object, image }];
  });
}

function findImage(objectById, src) {
  for (const object of objectById.values()) {
    const image = object.images.find((img) => img.src === src);
    if (image) return image;
  }
  return { src, alt: "" };
}

// How to play, with a mini board and a mini reveal card drawn from the first card.
function matchHowTo(site, image, mark) {
  const img = image ? renderImage({ site, image: { ...image, alt: "" }, sizes: "8rem" }) : "";
  const cells = Array.from({ length: 8 }, (_, i) =>
    i === 1 || i === 6
      ? `<span class="match-howto__cell match-howto__cell--face">${img}</span>`
      : `<span class="match-howto__cell">${mark}</span>`,
  ).join("");
  return `<dialog class="puzzle-dialog puzzle-dialog--info" data-puzzle-info-dialog aria-labelledby="puzzle-info-title">
    <div class="puzzle-dialog__card match-howto__card">
      <h2 class="puzzle-dialog__title" id="puzzle-info-title">${esc(t("puzzleHowTo"))}</h2>
      <p class="puzzle-dialog__text">${esc(t("matchInstructions"))}</p>
      <ol class="match-howto__steps">
        <li class="match-howto__step">
          <div class="match-howto__figure match-howto__figure--board" aria-hidden="true">${cells}</div>
          <p>${esc(t("matchHowToFind"))}</p>
        </li>
        <li class="match-howto__step">
          <div class="match-howto__figure match-howto__figure--reveal" aria-hidden="true">
            <span class="match-howto__stage">${img}</span>
            <span class="match-howto__panel"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></span>
          </div>
          <p>${esc(t("matchHowToRead"))}</p>
        </li>
      </ol>
      <div class="puzzle-dialog__actions">
        <button class="puzzle-btn" type="button" data-dialog-close>${esc(t("close"))}</button>
      </div>
    </div>
  </dialog>`;
}

const withoutReferences = (description) => description.split(/^##\s/m)[0];

function renderMatch(p) {
  const { site, interactive, sectionById } = p;
  const cards = matchCards(p);
  const sizes = (interactive.sizes ?? [cards.length]).filter((n) => n <= cards.length);
  const title = t("interactiveMatchTitle");
  const sections = [...new Set(cards.map((c) => c.object.section))]
    .map((id) => sectionById.get(id))
    .filter((s) => s !== undefined)
    .map((s) => pick(s.title));

  const faces = cards
    .map(({ object, image }) => {
      const lead = objectLead(object);
      const media = renderImage({
        site,
        image: { ...image, alt: "" },
        className: "match-card__img",
        loading: "eager",
        sizes: "(min-width: 60rem) 12rem, 25vw",
      });
      return `<span class="match-card__front" data-key="${esc(object.id)}" data-title="${esc(lead.name)}"${lead.lang ? ` data-lang="${lead.lang}"` : ""}>${media}</span>`;
    })
    .join("\n    ");

  const reveals = cards
    .map(({ object, image }) => {
      const lead = objectLead(object);
      const media = renderImage({ site, image, className: "match-reveal__img", sizes: "(min-width: 60rem) 30rem, 90vw" });
      const en = lead.lang && object.title.en ? `<p class="match-reveal__subtitle">${esc(object.title.en)}</p>` : "";
      return `<template data-match-item="${esc(object.id)}" data-title="${esc(lead.name)}"${lead.lang ? ` data-lang="${lead.lang}"` : ""}>
    <div class="match-reveal__media">${media}</div>
    <div class="match-reveal__body">
      ${en}
      ${renderMarkdown(withoutReferences(pick(object.description)))}
      <a class="puzzle-btn match-reveal__link" href="${esc(localizeHref(`/${object.section}/${object.id}/`))}" target="_blank" rel="noopener"><span>${esc(t("matchViewObject"))}<span class="visually-hidden"> (${esc(t("opensNewTab"))})</span></span>${icons["arrow-right"]}</a>
    </div>
  </template>`;
    })
    .join("\n  ");
  const mark = icons["museum-mark"].replace(/ class="[^"]*"/, "");
  const clump = Array.from(
    { length: 6 },
    () => `<span class="match-clump__card"><span class="match-card__inner"><span class="match-card__back">${mark}</span></span></span>`,
  ).join("");
  const first = cards[0] ? objectLead(cards[0].object) : { name: title, lang: undefined };

  const msgs = {
    card: t("matchCard"),
    found: t("matchFound"),
    solved: t("matchSolvedStatus"),
    slot: t("matchTraySlot"),
    hint: t("matchHintStatus"),
    and: t("listAnd"),
    "share-title": t("matchShareTitle"),
    "share-text": t("matchShareText"),
    "share-copied": t("puzzleShareCopied"),
  };
  return `<section class="puzzle match band band--light" data-match${interactive.draft ? " data-pagefind-ignore" : ""}
    data-sizes="${sizes.join(",")}"
    ${msgAttrs(msgs)}>
  <div class="container">
  ${breadcrumb(site, title)}
  <div class="puzzle__layout">
    <div class="puzzle__heading">
      <h1 class="puzzle__title">${esc(title)}</h1>
      <p class="puzzle__subtitle">${esc(sections.join(" & "))}</p>
    </div>
    <div class="puzzle__stage">
      <div class="puzzle__frame match__frame">
        <div class="match__board" data-match-board role="group" aria-label="${esc(t("matchBoard"))}"></div>
        <div class="match-start" data-match-start-screen>
          <div class="match-clump" aria-hidden="true">${clump}</div>
          <button class="puzzle-btn puzzle-btn--primary match-start__btn" type="button" data-match-start>${esc(t("matchStart"))}</button>
        </div>
      </div>
      <div role="group" aria-label="${esc(t("matchTray"))}">
        <ol class="match-tray" data-match-tray></ol>
      </div>
    </div>
    <div class="puzzle__panel">
      <dl class="puzzle__stats">
          ${stats("puzzle")}
          <div class="puzzle__stat"><dt>${esc(t("matchPairs"))}</dt><dd data-match-pairs>0/${sizes[0]}</dd></div>
      </dl>
      <div class="puzzle__controls">
        ${control("puzzleHowTo", "info", "data-puzzle-info")}
        ${control("puzzleSize", "grid", "data-puzzle-size")}
        ${control("puzzleShuffle", "shuffle", "data-puzzle-shuffle")}
        ${control("matchHint", "bulb", "data-match-hint")}
        ${soundControl()}
      </div>
      ${panelNav(p)}
      ${shareBlock()}
      <p class="visually-hidden" data-match-found role="status" aria-live="polite"></p>
      <p class="puzzle__status" data-puzzle-status role="status" aria-live="polite" hidden></p>
    </div>
  </div>
  ${pager(p)}
  </div>
  <template data-match-back>${mark}</template>
  <template data-match-faces>
    ${faces}
  </template>
  ${reveals}
  <dialog class="puzzle-dialog match-reveal" data-match-reveal aria-labelledby="match-reveal-title">
    <div class="match-reveal__card">
      <div class="match-reveal__stage" data-match-reveal-media></div>
      <div class="match-reveal__text">
        <h2 class="puzzle-dialog__title match-reveal__title" id="match-reveal-title" data-match-reveal-title${first.lang ? ` lang="${first.lang}"` : ""}>${esc(first.name)}</h2>
        <div data-match-reveal-body></div>
        <div class="match-reveal__actions">
          <button class="puzzle-btn puzzle-btn--primary" type="button" data-match-continue>${esc(t("matchContinue"))}</button>
        </div>
      </div>
    </div>
  </dialog>
  ${solvedDialog(t("puzzleSolvedKicker"), t("matchSolvedTitle"), esc(t("matchSolvedText")))}
  ${matchHowTo(site, cards[0]?.image, mark)}
</section>`;
}

function ispyResolveItems({ interactive, objectById }) {
  const raw = interactive.items ?? [];
  const contains = new Map();
  for (const entry of raw) {
    if (!entry.inside) continue;
    const list = contains.get(entry.inside) ?? [];
    list.push(entry.id);
    contains.set(entry.inside, list);
  }
  return raw.flatMap((item) => {
    let name;
    let lang;
    let term;
    let image;
    let descriptionHtml;
    let href;
    let linkLabel;
    let where;
    if (item.object) {
      const object = objectById.get(item.object);
      if (!object) return [];
      const lead = objectLead(object);
      name = lead.name;
      lang = lead.lang;
      term = pick(item.term) || pick(object.objectType);
      image = object.images.find((img) => img.src === item.image) ?? object.images[0];
      descriptionHtml = renderMarkdown(withoutReferences(pick(object.description)));
      href = `/${object.section}/${object.id}/`;
      linkLabel = t("matchViewObject");
      where = item.where ? pick(item.where) : "";
    } else {
      name = pick(item.title);
      term = item.term ? pick(item.term) : "";
      image = { src: item.image, alt: item.imageAlt ?? "" };
      descriptionHtml = renderMarkdown(pick(item.description));
      href = item.href ?? null;
      linkLabel = t("ispyReadEssay");
      where = item.where ? pick(item.where) : "";
    }
    return [{
      ...item,
      key: item.id,
      name,
      lang,
      term,
      image,
      portrait: imageAspect(image.src) < 1,
      descriptionHtml,
      href,
      linkLabel,
      where,
      contains: contains.get(item.id) ?? [],
    }];
  });
}

function renderIspy(p) {
  const { site, interactive } = p;
  const title = gameTitle(interactive);
  const items = ispyResolveItems(p);
  const sceneUrl = imageUrl(site, interactive.image);
  const depthUrl = `${site.basePath}img/eye-spy/cell-depth-v3.png`;
  const count = items.length;
  const introLines = Array.from({ length: 8 }, (_, i) => `<p>${esc(t(`ispyIntroNarr${i}`))}</p>`).join("");

  const msgs = {
    "card-found": t("ispyCardFound"),
    "card-inside": t("ispyHiddenInside"),
    continue: t("ispyContinue"),
    explore: t("ispyExplore"),
    "see-result": t("ispySeeResult"),
    "open-card": t("ispyOpenCard"),
    found: t("ispyFoundStatus"),
    miss: t("ispyMissStatus"),
    "hint-name": t("ispyHintNameStatus"),
    "hint-area": t("ispyHintAreaStatus"),
    "solved-title": t("ispySolvedTitle"),
    "solved-no-hints": t("ispySolvedNoHints"),
    "solved-with-hints": t("ispySolvedWithHints"),
    "solved-status": t("ispySolvedStatus"),
    "walk-loading": t("ispyWalkLoading"),
    "walk-unavailable": t("ispyWalkUnavailable"),
    "share-title": t("ispyShareTitle"),
    "share-text": t("ispyShareText"),
    "share-copied": t("puzzleShareCopied"),
  };

  const clues = items
    .map((item) => `<li class="ispy__clue-item">
        <button class="ispy__clue" type="button" data-ispy-clue data-id="${esc(item.key)}" data-name="${esc(item.name)}"${item.lang ? ` data-lang="${esc(item.lang)}"` : ""} data-at="${esc(item.at.join(","))}"${item.inside ? ` data-inside="${esc(item.inside)}"` : ""}${item.contains.length ? ` data-contains="${esc(item.contains.join(","))}"` : ""} aria-disabled="true" disabled>
          <span class="ispy__clue-art" aria-hidden="true">${renderImage({ site, image: { src: `eye-spy/silhouettes/${item.key}.png`, alt: "" }, className: "ispy__clue-img ispy__clue-img--silhouette", sizes: "3rem" })}${renderImage({ site, image: { src: `eye-spy/clue-color/${item.key}.png`, alt: "" }, className: "ispy__clue-img ispy__clue-img--color", sizes: "3rem" })}</span>
          <span class="ispy__clue-text"><span class="ispy__clue-name">${esc(item.name)}</span><span class="ispy__clue-riddle">${esc(pick(item.clue))}</span></span>
        </button>
      </li>`)
    .join("\n      ");

  const cards = items
    .map((item) => `<template data-ispy-card="${esc(item.key)}">
    <div class="ispy-card__media" data-orientation="${item.portrait ? "portrait" : "landscape"}">${renderImage({ site, image: item.image, className: "ispy-card__img", sizes: "(min-width: 60rem) 28rem, 90vw" })}</div>
    <div class="ispy-card__content">
      ${item.term ? `<p class="ispy-card__term">${esc(item.term)}</p>` : ""}
      ${item.descriptionHtml}
      ${item.where ? `<p class="ispy-card__where"><strong>${esc(t("ispyWhere"))}</strong> ${esc(item.where)}</p>` : ""}
      ${item.href ? `<a class="puzzle-btn ispy-card__link" href="${esc(localizeHref(item.href))}" target="_blank" rel="noopener"><span>${esc(item.linkLabel)}<span class="visually-hidden"> (${esc(t("opensNewTab"))})</span></span>${icons["arrow-right"]}</a>` : ""}
    </div>
  </template>`)
    .join("\n  ");

  return `<section class="puzzle ispy band band--light" data-ispy data-mode="flat" data-scene="${esc(sceneUrl)}" data-depth="${esc(depthUrl)}"${interactive.draft ? " data-pagefind-ignore" : ""}
  ${msgAttrs(msgs)}>
  <div class="container">
  ${breadcrumb(site, title)}
  <div class="puzzle__layout">
    <div class="puzzle__heading">
      <h1 class="puzzle__title">${esc(title)}</h1>
      <p class="puzzle__subtitle">${esc(t("ispySubtitle"))}</p>
    </div>
    <div class="puzzle__stage ispy__stage">
      <div class="ispy__topbar" data-ispy-topbar></div>
      <div class="puzzle__frame ispy__frame">
        <div class="ispy__scene-wrap" data-ispy-scene-wrap>
          <div class="ispy__modes" role="group" aria-label="${esc(t("ispyModeLabel"))}">
            <button class="ispy__mode-btn is-active" type="button" data-ispy-mode="flat" aria-pressed="true">${icons.eye}<span>${esc(t("ispyModeFlat"))}</span></button>
            <button class="ispy__mode-btn" type="button" data-ispy-mode="walk" aria-pressed="false">${icons.cube}<span>${esc(t("ispyModeWalk"))}</span></button>
          </div>
          <svg class="ispy__scene" data-ispy-scene viewBox="0 0 1440 960" role="img" aria-label="${esc(t("ispySceneAlt"))}" tabindex="0">
            <image href="${esc(sceneUrl)}" x="0" y="0" width="1440" height="960" preserveAspectRatio="xMidYMid slice"></image>
            <g data-ispy-marks></g>
          </svg>
          <div class="ispy__walk" data-ispy-walk hidden>
            <canvas class="ispy__walk-canvas" data-ispy-walk-canvas tabindex="0" role="img" aria-label="${esc(t("ispyWalkCanvasAlt"))}"></canvas>
            <svg class="ispy__walk-marks" data-ispy-walk-marks aria-hidden="true"></svg>
            <p class="ispy__walk-tip is-hidden" data-ispy-walk-tip>${esc(t("ispyWalkTip"))}</p>
          </div>
          <div class="ispy__dots" data-ispy-dots></div>
          <div class="ispy__coach" data-ispy-coach hidden>
            <div class="ispy__coach-card" role="dialog" aria-modal="false" aria-labelledby="ispy-coach-title">
              <div class="ispy__coach-art" aria-hidden="true">
                <svg viewBox="0 0 132 92" fill="none">
                  <path class="ispy__coach-arc" d="M44 72c-13-10-18-25-12-41"/>
                  <path class="ispy__coach-arrow" d="M26 33l6-3 2 7"/>
                  <path class="ispy__coach-arc" d="M88 72c13-10 18-25 12-41"/>
                  <path class="ispy__coach-arrow" d="M106 33l-6-3-2 7"/>
                  <g class="ispy__coach-phone">
                    <rect class="ispy__coach-phone-body" x="51" y="18" width="30" height="56" rx="6"/>
                    <rect class="ispy__coach-phone-screen" x="55" y="23" width="22" height="43" rx="2.5"/>
                    <circle class="ispy__coach-phone-dot" cx="66" cy="45" r="4.5"/>
                    <circle class="ispy__coach-phone-home" cx="66" cy="69" r="1.5"/>
                  </g>
                </svg>
              </div>
              <h2 class="ispy__coach-title" id="ispy-coach-title">${esc(t("ispyCoachTitle"))}</h2>
              <button class="puzzle-btn puzzle-btn--primary ispy__coach-btn" type="button" data-ispy-coach-dismiss>${esc(t("ispyCoachDismiss"))}</button>
            </div>
          </div>
          <div class="ispy__zoom" role="group" aria-label="${esc(t("ispyZoom"))}">
            <button class="ispy__zoom-btn" type="button" data-ispy-zoom-in aria-label="${esc(t("ispyZoomIn"))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
            <span class="ispy__zoom-level" data-ispy-zoom-level>1×</span>
            <button class="ispy__zoom-btn" type="button" data-ispy-zoom-out aria-label="${esc(t("ispyZoomOut"))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button>
            <button class="ispy__zoom-btn" type="button" data-ispy-zoom-reset aria-label="${esc(t("ispyZoomReset"))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
          </div>
          <div class="ispy__start" data-ispy-start>
            <button class="puzzle-btn puzzle-btn--primary ispy__start-btn" type="button" data-ispy-start-btn>${esc(t("ispyStart"))}</button>
          </div>
        </div>
      </div>
      <div class="ispy__exit" data-ispy-exit>
        <button class="ispy__hud-btn" type="button" data-ispy-fullscreen-btn aria-label="${esc(t("ispyEnterFullscreen"))}" title="${esc(t("ispyEnterFullscreen"))}" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
        <button class="ispy__hud-btn" type="button" data-ispy-recenter aria-label="${esc(t("ispyRecenter"))}" title="${esc(t("ispyRecenter"))}" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg></button>
        <button class="ispy__hud-btn" type="button" data-ispy-exit-btn aria-label="${esc(t("ispyExitFullscreen"))}" title="${esc(t("ispyExitFullscreen"))}">${icons.close}</button>
      </div>
      <div class="ispy__hud" data-ispy-hud>
        <div class="ispy__hud-actions">
          <button class="puzzle-btn ispy__hud-action" type="button" data-ispy-hud-show>${icons.eye}<span>${esc(t("ispyShowMe"))}</span></button>
          <button class="puzzle-btn ispy__hud-action" type="button" data-ispy-hud-hint>${icons.bulb}<span>${esc(t("ispyHint"))}</span></button>
        </div>
        <div class="ispy__hud-row">
          <dl class="ispy__hud-stats">
            <div><dt>${esc(t("puzzleTime"))}</dt><dd data-ispy-hud-time>0:00</dd></div>
            <div><dt>${esc(t("ispyFound"))}</dt><dd data-ispy-hud-found>0/${count}</dd></div>
            <div><dt>${esc(t("ispyHints"))}</dt><dd data-ispy-hud-hints>0</dd></div>
          </dl>
          <button class="puzzle-btn puzzle-btn--primary ispy__hud-clues" type="button" data-ispy-drawer-toggle aria-expanded="false" aria-controls="ispy-drawer">
            <span>${esc(t("ispyObjectsToFind"))} <span class="ispy__hud-count" data-ispy-drawer-count>0/${count}</span></span>
          </button>
        </div>
      </div>
      <div class="ispy__drawer" id="ispy-drawer" data-ispy-drawer hidden>
        <div class="ispy__drawer-backdrop" data-ispy-drawer-close></div>
        <div class="ispy__drawer-sheet" role="dialog" aria-modal="true" aria-labelledby="ispy-drawer-title">
          <div class="ispy__drawer-head">
            <h2 class="ispy__drawer-title" id="ispy-drawer-title">${esc(t("ispyObjectsToFind"))}</h2>
            <button class="ispy__hud-btn" type="button" data-ispy-drawer-close aria-label="${esc(t("close"))}">${icons.close}</button>
          </div>
          <div class="ispy__drawer-body" data-ispy-drawer-body></div>
        </div>
      </div>
      <div class="ispy-cine" data-ispy-cine hidden role="dialog" aria-modal="true" aria-label="${esc(t("ispyIntroLabel"))}" tabindex="-1">
        <div class="ispy-cine__bg" aria-hidden="true">
          <div class="ispy-cine__cam">
            <img src="${esc(sceneUrl)}" alt="">
            <div class="ispy-cine__glow"></div>
            <div class="ispy-cine__flame"><i class="f1"></i><i class="f2"></i><i class="f3"></i></div>
          </div>
        </div>
        <div class="ispy-cine__vig" aria-hidden="true"></div>
        <div class="ispy-cine__bars" aria-hidden="true"></div>
        <div class="ispy-cine__roll" data-ispy-cine-roll aria-live="polite">
          <div class="ispy-cine__rolltext" data-ispy-cine-rolltext>${introLines}</div>
        </div>
        <div class="ispy-cine__title" data-ispy-cine-title tabindex="-1" inert>
          <p class="ispy-cine__kicker">${esc(t("ispyIntroKicker"))}</p>
          <h2 class="ispy-cine__heading">${esc(t("ispyIntroTitle"))}</h2>
          <button class="puzzle-btn puzzle-btn--primary ispy-cine__go" type="button" data-ispy-cine-go>${esc(t("ispyIntroEnter"))}</button>
        </div>
        <button class="ispy-cine__skip" type="button" data-ispy-cine-skip>${esc(t("ispyIntroSkip"))}</button>
      </div>
    </div>
    <div class="puzzle__panel">
      <dl class="puzzle__stats">
        <div class="puzzle__stat"><dt>${esc(t("puzzleTime"))}</dt><dd data-puzzle-time>0:00</dd></div>
        <div class="puzzle__stat"><dt>${esc(t("ispyFound"))}</dt><dd data-ispy-found>0/${count}</dd></div>
        <div class="puzzle__stat"><dt>${esc(t("ispyHints"))}</dt><dd data-ispy-hints>0</dd></div>
      </dl>
      <p class="puzzle__instructions">${esc(t("ispyInstructions"))}</p>
      <div class="puzzle__controls">
        ${control("ispyShowMe", "eye", "data-ispy-show")}
        ${control("ispyHint", "bulb", "data-ispy-hint")}
        ${control("ispyRestart", "shuffle", "data-ispy-restart")}
        ${soundControl("data-ispy-sound")}
      </div>
      <p class="ispy__mode-status" data-ispy-mode-status role="status" hidden></p>
      <div class="ispy__clues">
        <h2 class="ispy__clues-title">${esc(t("ispyObjectsToFind"))}</h2>
        <ol class="ispy__list" data-ispy-list>
      ${clues}
        </ol>
      </div>
      ${panelNav(p)}
      ${shareBlock()}
      <p class="puzzle__status" data-puzzle-status role="status" aria-live="polite" hidden></p>
      <p class="visually-hidden" data-ispy-live role="status" aria-live="polite"></p>
    </div>
  </div>
  ${pager(p)}
  </div>
  ${cards}
  <dialog class="puzzle-dialog ispy-card" data-ispy-card-dialog aria-labelledby="ispy-card-title">
    <div class="ispy-card__card">
      <div class="ispy-card__stage" data-ispy-card-stage></div>
      <div class="ispy-card__text">
        <p class="ispy-card__got" data-ispy-card-got></p>
        <h2 class="puzzle-dialog__title ispy-card__title" id="ispy-card-title" data-ispy-card-title></h2>
        <div data-ispy-card-body></div>
        <div class="ispy-card__actions">
          <button class="puzzle-btn puzzle-btn--primary" type="button" data-ispy-inside hidden>${esc(t("ispyInside"))}</button>
          <button class="puzzle-btn puzzle-btn--primary" type="button" data-ispy-continue>${esc(t("ispyContinue"))}</button>
        </div>
      </div>
    </div>
  </dialog>
  <dialog class="puzzle-dialog ispy-result" data-ispy-result aria-labelledby="puzzle-solved-title">
    <canvas class="puzzle-dialog__confetti" data-puzzle-confetti aria-hidden="true"></canvas>
    <div class="puzzle-dialog__card ispy-result__card">
      <p class="puzzle-dialog__kicker">${esc(t("ispySolvedKicker"))}</p>
      <h2 class="puzzle-dialog__title" id="puzzle-solved-title" data-ispy-result-title></h2>
      <p class="puzzle-dialog__text" data-ispy-result-text></p>
      <dl class="puzzle__stats puzzle-dialog__stats">
        <div class="puzzle__stat"><dt>${esc(t("puzzleTime"))}</dt><dd data-dialog-time>0:00</dd></div>
        <div class="puzzle__stat"><dt>${esc(t("ispyHints"))}</dt><dd data-dialog-hints>0</dd></div>
      </dl>
      <div class="puzzle__share puzzle-dialog__share">
        <span class="puzzle__share-label">${esc(t("puzzleShare"))}</span>
        <div class="puzzle__share-list">
          ${shareButtons("data-puzzle-share")}
        </div>
      </div>
      <p class="puzzle__note" data-dialog-share-status role="status" aria-live="polite"></p>
      <div class="puzzle-dialog__actions">
        <button class="puzzle-btn puzzle-btn--primary" type="button" data-puzzle-again>${esc(t("puzzlePlayAgain"))}</button>
        <button class="puzzle-btn" type="button" data-dialog-close>${esc(t("close"))}</button>
      </div>
    </div>
  </dialog>
</section>`;
}

export function renderInteractive(p) {
  switch (p.interactive.type) {
    case "puzzle":
      return renderPuzzle(p);
    case "match":
      return renderMatch(p);
    case "ispy":
      return renderIspy(p);
    default:
      throw new Error(`Unknown interactive type "${p.interactive.type}"`);
  }
}

const TYPE_TEXT = {
  puzzle: { label: "interactiveTypePuzzle", title: "interactivePuzzleTitle", text: "interactivePuzzleText" },
  match: { label: "interactiveTypeMatch", title: "interactiveMatchTitle", text: "interactiveMatchText" },
  ispy: { label: "interactiveTypeIspy", title: "interactiveIspyTitle", text: "interactiveIspyText" },
};

export function interactiveHubTitle(site) {
  return seoTitle(t("interactives"), pick(site.siteTitle));
}

export function interactiveHubDescription() {
  return t("interactivesMetaDescription");
}

function hubCardContent(p) {
  const { site, interactive, objectById } = p;
  const text = TYPE_TEXT[interactive.type];
  if (interactive.type === "match" || interactive.type === "ispy") {
    const cover = interactiveCover(interactive) ?? "";
    const image = interactive.type === "match" ? findImage(objectById, cover) : { src: cover, alt: "" };
    const media = renderImage({
      site,
      image: { ...image, alt: "" },
      className: "interactive-card__img",
      sizes: "(min-width: 60rem) 30vw, (min-width: 40rem) 45vw, 100vw",
    });
    return { media, subtitle: esc(t(text.text)) };
  }
  const object = (objectById.get(interactive.object ?? ""));
  const lead = objectLead(object);
  const langAttr = lead.lang ? ` lang="${lead.lang}"` : "";
  const [before, after = ""] = t(text.text).split("{title}");
  const tail = lead.name.endsWith(".") && after.startsWith(".") ? after.slice(1) : after;
  const image = object.images.find((img) => img.src === interactive.image) ?? { src: interactive.image ?? "", alt: "" };
  const media = renderImage({
    site,
    image: { ...image, alt: "" },
    className: "interactive-card__img",
    sizes: "(min-width: 60rem) 30vw, (min-width: 40rem) 45vw, 100vw",
  });
  return { media, subtitle: `${esc(before)}<i${langAttr}>${esc(lead.name)}</i>${esc(tail)}` };
}

function hubCard(p) {
  const { interactive } = p;
  const text = TYPE_TEXT[interactive.type];
  const { media, subtitle } = hubCardContent(p);
  return `<li class="interactive-card">
      <a class="interactive-card__link" href="${esc(localizeHref(`/interactive/${interactive.id}/`))}">
        <span class="interactive-card__frame">${media}</span>
        <span class="interactive-card__body">
          <span class="interactive-card__type">${esc(t(text.label))}</span>
          <span class="interactive-card__title">${esc(t(text.title))}</span>
          <span class="interactive-card__subtitle">${subtitle}</span>
          <span class="puzzle-btn interactive-card__cta" aria-hidden="true">${esc(t("interactivePlay"))}</span>
        </span>
      </a>
    </li>`;
}

export function renderInteractiveHub({ site, interactives, objectById, sectionById }) {
  const cards = hubInteractives(interactives, objectById)
    .sort((a, b) => Number(b.type === "match") - Number(a.type === "match"))
    .map((interactive) => hubCard({ site, interactive, objectById, sectionById }));
  return `<section class="interactive-hub band band--light">
  <div class="container">
  <nav class="breadcrumb" aria-label="${esc(t("breadcrumb"))}">
    <ol class="breadcrumb__list">
      <li><a href="${esc(localizeHref(site.basePath))}">${esc(t("home"))}</a></li>
      <li><span aria-current="page">${esc(t("interactives"))}</span></li>
    </ol>
  </nav>
  <h1 class="interactive-hub__title">${esc(t("interactives"))}</h1>
  <p class="interactive-hub__intro">${esc(t("interactivesIntro"))}</p>
  <ul class="interactive-hub__grid">
    ${cards.join("\n    ")}
  </ul>
  </div>
</section>`;
}
