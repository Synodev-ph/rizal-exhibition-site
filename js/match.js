// Memory game: flip two cards at a time to find identical pairs, drawn at
// random from the full list. A found pair opens a reveal card with the
// object's description, then goes to the tray under the board.

import { bindDialogs, bindShare, clearShareStatus, Confetti, formatTime } from "./game.js";

const FLIP_BACK_MS = 900;
const HINT_MS = 2000;
const REVEAL_DELAY_MS = 700;
const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const animate = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

let audio = null;
let flick = null;

function flipSound() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    if (!flick) {
      const length = Math.ceil(audio.sampleRate * 0.06);
      flick = audio.createBuffer(1, length, audio.sampleRate);
      const data = flick.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    const source = audio.createBufferSource();
    source.buffer = flick;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1600;
    filter.Q.value = 0.9;
    const gain = audio.createGain();
    gain.gain.value = 0.13;
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start();
  } catch {
    // No Web Audio: play silently.
  }
}

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function unionRect(els) {
  const rects = els.map((el) => el.getBoundingClientRect());
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  return { left, top, width: right - left, height: bottom - top };
}

// Transform that places a box with rect `to` over rect `from`, centred and
// scaled to fit.
function fitTransform(from, to) {
  const scale = Math.min(from.width / to.width, from.height / to.height);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${scale})`;
}

class MatchGame {
  constructor(root) {
    this.root = root;
    const $ = (sel) => root.querySelector(sel);
    const $$ = (sel) => [...root.querySelectorAll(sel)];
    this.board = $("[data-match-board]");
    this.statusEl = $("[data-puzzle-status]");
    this.foundEl = $("[data-match-found]");
    this.timeEls = $$("[data-puzzle-time]");
    this.movesEls = $$("[data-puzzle-moves]");
    this.pairsEl = $("[data-match-pairs]");
    this.dialog = $("[data-puzzle-dialog]");
    this.dialogTime = $("[data-dialog-time]");
    this.dialogMoves = $("[data-dialog-moves]");
    this.infoDialog = $("[data-puzzle-info-dialog]");
    this.confetti = new Confetti($("[data-puzzle-confetti]"), this.dialog);
    this.back = $("[data-match-back]")?.content;
    this.faces = [...($("[data-match-faces]")?.content.children ?? [])];

    this.tray = $("[data-match-tray]");
    this.reveal = $("[data-match-reveal]");
    this.revealStage = $("[data-match-reveal-media]");
    this.revealText = this.reveal?.querySelector(".match-reveal__text");
    this.revealTitle = $("[data-match-reveal-title]");
    this.revealBody = $("[data-match-reveal-body]");
    this.items = new Map($$("[data-match-item]").map((tpl) => [tpl.dataset.matchItem, tpl]));

    this.msg = root.dataset;
    this.sizes = (root.dataset.sizes ?? "6").split(",").map(Number);
    this.sizeIndex = 0;
    this.pairs = this.sizes[0];
    this.cards = [];
    this.open = [];
    this.found = 0;
    this.moves = 0;
    this.seconds = 0;
    this.timer = null;
    this.flipBack = null;
    this.solved = false;
    this.busy = false;
    this.game = 0;

    this.bind($$);
    this.newGame();
  }

  bind($$) {
    for (const btn of $$("[data-puzzle-shuffle]")) {
      btn.addEventListener("click", () => this.newGame());
    }
    for (const btn of $$("[data-puzzle-size]")) {
      btn.addEventListener("click", () => {
        this.sizeIndex = (this.sizeIndex + 1) % this.sizes.length;
        this.pairs = this.sizes[this.sizeIndex];
        this.newGame();
      });
    }
    for (const btn of $$("[data-puzzle-info]")) {
      btn.addEventListener("click", () => this.infoDialog?.showModal?.());
    }
    for (const btn of $$("[data-match-hint]")) {
      btn.addEventListener("click", () => this.hint());
    }
    bindDialogs([this.dialog, this.infoDialog]);
    this.dialog?.addEventListener("close", () => this.confetti.stop());
    this.root.querySelector("[data-puzzle-again]")?.addEventListener("click", () => this.newGame());
    bindShare(this.root, () => ({ time: formatTime(this.seconds), moves: this.moves, solved: this.solved }));
    this.board.addEventListener("keydown", (e) => this.onKey(e));

    this.reveal?.addEventListener("cancel", (e) => {
      e.preventDefault();
      this.closeReveal();
    });
    this.reveal?.addEventListener("click", (e) => {
      if (e.target === this.reveal || (e.target instanceof Element && e.target.closest("[data-match-continue]"))) {
        this.closeReveal();
      }
    });
  }

  onKey(e) {
    const pos = this.cards.indexOf(document.activeElement);
    if (pos < 0) return;
    const cols = Number(getComputedStyle(this.board).getPropertyValue("--cols-now")) || this.cols;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (!step) return;
    e.preventDefault();
    this.cards[pos + step]?.focus();
  }

  newGame() {
    this.game += 1;
    this.clearHint();
    if (this.dialog?.open) this.dialog.close();
    if (this.reveal?.open) this.reveal.close();
    this.reveal?.classList.remove("is-leaving");
    window.clearTimeout(this.flipBack);
    this.flipBack = null;
    this.stopTimer();
    this.open = [];
    this.found = 0;
    this.moves = 0;
    this.seconds = 0;
    this.solved = false;
    this.busy = false;
    this.root.classList.remove("is-solved");
    this.statusEl.hidden = true;
    this.foundEl.textContent = "";
    clearShareStatus(this.root);

    const picks = shuffled(this.faces).slice(0, this.pairs);
    const faces = shuffled([...picks, ...picks]);

    const total = faces.length;
    this.cols = total <= 8 ? Math.ceil(total / 2) : total <= 16 ? 4 : 6;
    const rows = Math.ceil(total / this.cols);
    this.board.style.setProperty("--cols", String(this.cols));
    this.board.style.setProperty("--cols-sm", String(Math.min(this.cols, 4)));
    this.root.style.setProperty("--match-ar", String((this.cols * 3) / (rows * 4)));

    this.cards = faces.map((face, i) => this.makeCard(face, i));
    this.board.replaceChildren(...this.cards);
    this.resetTray();
    this.deal();
    this.updateStats();
  }

  makeCard(face, i) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "match-card";
    button.dataset.key = face.getAttribute("data-key") ?? "";
    button.dataset.index = String(i + 1);
    button.setAttribute("aria-label", this.cardLabel(i + 1));
    const inner = document.createElement("span");
    inner.className = "match-card__inner";
    const back = document.createElement("span");
    back.className = "match-card__back";
    if (this.back) back.append(this.back.cloneNode(true));
    const front = (face.cloneNode(true));
    inner.append(back, front);
    button.append(inner);
    button.addEventListener("click", () => this.flip(button));
    return button;
  }

  cardLabel(n) {
    return (this.msg.msgCard ?? "").replace("{n}", String(n));
  }

  // Cards fly in from below the board, one after another.
  deal() {
    if (!animate()) return;
    const board = this.board.getBoundingClientRect();
    const x = board.left + board.width / 2;
    const y = board.bottom + board.height * 0.2;
    this.cards.forEach((card, i) => {
      const r = card.getBoundingClientRect();
      const tilt = (Math.random() * 24 - 12).toFixed(1);
      card.animate(
        [
          { transform: `translate(${x - r.left - r.width / 2}px, ${y - r.top - r.height / 2}px) rotate(${tilt}deg) scale(0.85)`, opacity: 0 },
          { opacity: 1, offset: 0.25 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 520, delay: i * 55, easing: EASE_OUT, fill: "backwards" },
      );
    });
  }

  // Highlights the face-down cards of one unfound pair: the partner of the
  // open card if there is one, otherwise a random pair.
  hint() {
    if (this.solved || this.busy) return;
    if (this.flipBack) this.hideOpen();
    const left = this.cards.filter((c) => !c.classList.contains("is-matched"));
    const key = this.open[0]?.dataset.key ?? shuffled([...new Set(left.map((c) => c.dataset.key))])[0];
    if (key === undefined) return;
    const targets = left.filter((c) => c.dataset.key === key && !c.classList.contains("is-open"));
    this.clearHint();
    for (const c of targets) {
      void c.offsetWidth;
      c.classList.add("is-hint");
    }
    this.foundEl.textContent = (this.msg.msgHint ?? "").replace(
      "{cards}",
      targets.map((c) => c.dataset.index).join(` ${this.msg.msgAnd ?? "and"} `),
    );
    this.hintTimer = window.setTimeout(() => this.clearHint(), HINT_MS);
  }

  clearHint() {
    window.clearTimeout(this.hintTimer);
    for (const c of this.cards) c.classList.remove("is-hint");
  }

  flip(card) {
    if (this.solved || this.busy || card.classList.contains("is-open")) return;
    card.classList.remove("is-hint");
    if (this.flipBack) this.hideOpen();
    if (!this.timer) {
      this.timer = window.setInterval(() => {
        this.seconds += 1;
        this.updateStats();
      }, 1000);
    }

    const face = card.querySelector(".match-card__front");
    flipSound();
    card.classList.add("is-open");
    card.setAttribute("aria-label", face?.getAttribute("data-title") ?? "");
    this.open.push(card);
    if (this.open.length < 2) return;

    const key = card.dataset.key ?? "";
    this.moves += 1;
    if (this.open[0].dataset.key === key) {
      const matched = this.open;
      for (const c of matched) {
        c.classList.add("is-matched");
        c.setAttribute("aria-disabled", "true");
      }
      this.open = [];
      this.found += 1;
      this.announce(face?.getAttribute("data-title") ?? "", face?.getAttribute("data-lang"));
      this.busy = true;
      if (this.found === this.pairs) this.stopTimer();
      const game = this.game;
      window.setTimeout(() => {
        if (game === this.game) this.showReveal(key, matched);
      }, animate() ? REVEAL_DELAY_MS : 0);
    } else {
      this.flipBack = window.setTimeout(() => this.hideOpen(), FLIP_BACK_MS);
    }
    this.updateStats();
  }

  hideOpen() {
    window.clearTimeout(this.flipBack);
    this.flipBack = null;
    if (this.open.length) flipSound();
    for (const c of this.open) {
      c.classList.remove("is-open");
      c.setAttribute("aria-label", this.cardLabel(Number(c.dataset.index)));
    }
    this.open = [];
  }

  announce(title, lang) {
    const [before, after = ""] = (this.msg.msgFound ?? "").split("{title}");
    const name = document.createElement("i");
    name.textContent = title;
    if (lang) name.lang = lang;
    this.foundEl.replaceChildren(before, name, after);
  }

  resetTray() {
    if (!this.tray) return;
    this.tray.replaceChildren(
      ...Array.from({ length: this.pairs }, (_, i) => {
        const slot = document.createElement("li");
        slot.className = "match-tray__slot";
        slot.setAttribute("aria-label", (this.msg.msgSlot ?? "").replace("{n}", String(i + 1)));
        return slot;
      }),
    );
  }

  // Opens the reveal card for a pair, growing it out of the matched cards or
  // the tray slot it was opened from.
  showReveal(key, cards, from) {
    const tpl = this.items.get(key);
    if (!this.reveal || !tpl || typeof this.reveal.showModal !== "function") {
      this.afterReveal(cards);
      return;
    }
    const content = (tpl.content.cloneNode(true));
    this.revealStage.replaceChildren(...content.querySelectorAll(".match-reveal__media"));
    this.revealBody.replaceChildren(...content.querySelectorAll(".match-reveal__body"));
    this.revealTitle.textContent = tpl.dataset.title ?? "";
    if (tpl.dataset.lang) this.revealTitle.lang = tpl.dataset.lang;
    else this.revealTitle.removeAttribute("lang");
    this.revealKey = key;
    this.revealCards = cards;
    this.revealFrom = from;

    const source = cards ? unionRect(cards) : from?.getBoundingClientRect();
    for (const c of cards ?? []) {
      c.classList.add("is-taken");
      c.tabIndex = -1;
    }
    this.reveal.classList.remove("is-leaving");
    this.reveal.showModal();
    this.revealText?.scrollTo(0, 0);
    this.reveal.querySelector(".match-reveal__card")?.scrollTo(0, 0);
    if (!animate() || !source) return;
    const target = this.revealStage.getBoundingClientRect();
    this.revealStage.animate(
      [{ transform: fitTransform(source, target), opacity: 0.6 }, { transform: "none", opacity: 1 }],
      { duration: 550, easing: EASE_OUT },
    );
    this.revealText?.animate(
      [{ transform: "translateY(1rem)", opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 350, delay: 250, easing: EASE_OUT, fill: "backwards" },
    );
  }

  // Shrinks the reveal card into its tray slot, then closes it.
  async closeReveal() {
    if (!this.reveal?.open || this.reveal.classList.contains("is-leaving")) return;
    const game = this.game;
    const cards = this.revealCards;
    const slot = cards ? this.fillSlot(this.revealKey) : this.revealFrom;
    if (animate() && slot) {
      this.reveal.classList.add("is-leaving");
      const target = slot.getBoundingClientRect();
      const stage = this.revealStage.getBoundingClientRect();
      this.revealText?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
      await this.revealStage
        .animate(
          [{ transform: "none", opacity: 1 }, { transform: fitTransform(target, stage), opacity: 0.4 }],
          { duration: 450, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" },
        )
        .finished.catch(() => {});
      if (game !== this.game) return;
    }
    this.reveal.close();
    this.reveal.classList.remove("is-leaving");
    for (const a of [...this.revealStage.getAnimations(), ...(this.revealText?.getAnimations() ?? [])]) a.cancel();
    if (slot) {
      slot.classList.remove("is-pending");
      if (animate()) slot.animate([{ scale: 0.8 }, { scale: 1.08 }, { scale: 1 }], { duration: 300, easing: EASE_OUT });
    }
    this.afterReveal(cards);
  }

  afterReveal(cards) {
    this.busy = false;
    if (!cards) return;
    if (this.found === this.pairs) this.finish();
    else this.cards.find((c) => !c.classList.contains("is-matched"))?.focus({ preventScroll: true });
  }

  // Puts the found pair into the next empty tray slot (hidden until the
  // reveal card has shrunk into it).
  fillSlot(key) {
    const slot = this.tray?.querySelector(".match-tray__slot:not(.is-filled)");
    if (!(slot instanceof HTMLElement)) return undefined;
    const tpl = this.items.get(key);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "match-tray__item";
    button.setAttribute("aria-label", tpl?.dataset.title ?? "");
    const media = tpl?.content.querySelector(".match-reveal__media");
    if (media) button.append(...[...media.children].map((el) => el.cloneNode(true)));
    button.addEventListener("click", () => {
      if (this.busy) return;
      this.busy = true;
      this.showReveal(key, null, button);
    });
    slot.removeAttribute("aria-label");
    slot.classList.add("is-filled", "is-pending");
    slot.replaceChildren(button);
    return slot;
  }

  updateStats() {
    for (const el of this.timeEls) el.textContent = formatTime(this.seconds);
    for (const el of this.movesEls) el.textContent = String(this.moves);
    if (this.pairsEl) this.pairsEl.textContent = `${this.found}/${this.pairs}`;
  }

  stopTimer() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
  }

  finish() {
    this.solved = true;
    this.stopTimer();
    this.root.classList.add("is-solved");
    const time = formatTime(this.seconds);
    this.foundEl.textContent = "";
    this.statusEl.textContent = (this.msg.msgSolved ?? "")
      .replace("{moves}", String(this.moves))
      .replace("{time}", time);
    this.statusEl.hidden = false;
    if (this.dialogTime) this.dialogTime.textContent = time;
    if (this.dialogMoves) this.dialogMoves.textContent = String(this.moves);
    window.setTimeout(() => {
      if (!this.solved || typeof this.dialog?.showModal !== "function") return;
      this.dialog.showModal();
      this.confetti.start();
    }, 800);
  }
}

export function initMatch(root) {
  return new MatchGame(root);
}
