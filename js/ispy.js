// Eye Spy: Rizal's Cell — a hidden-object game over a photograph of the
// re-created cell at Fort Santiago. The default Photo mode moves an SVG
// viewBox; the optional Step inside mode lazily loads a WebGL depth-parallax
// view of the same scene. Both share the same coordinates, clues and timer.

import { bindDialogs, bindShare, clearShareStatus, Confetti, formatTime } from "./game.js";
import { MotionLook, requestMotionAccess } from "./ispy-motion.js";
import { sfx } from "./sfx.js";

const W = 1440;
const H = 960;
const MAXZ = 4;
const HINT_MS = 15000;
const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const SVG_NS = "http://www.w3.org/2000/svg";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const animate = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
const isMobileView = () =>
  window.matchMedia("(hover: none) and (pointer: coarse)").matches ||
  window.matchMedia("(max-width: 51.999rem)").matches;

class EyeSpy {
  constructor(root) {
    this.root = root;
    const $ = (sel) => root.querySelector(sel);
    const $$ = (sel) => [...root.querySelectorAll(sel)];
    this.msg = root.dataset;

    this.scene = $("[data-ispy-scene]");
    this.marks = $("[data-ispy-marks]");
    this.sceneWrap = $("[data-ispy-scene-wrap]");
    this.walkLayer = $("[data-ispy-walk]");
    this.walkCanvas = $("[data-ispy-walk-canvas]");
    this.walkMarks = $("[data-ispy-walk-marks]");
    this.walkTip = $("[data-ispy-walk-tip]");
    this.dotsLayer = $("[data-ispy-dots]");
    this.dotButtons = new Map();
    this.coach = $("[data-ispy-coach]");
    this.coachDismiss = $("[data-ispy-coach-dismiss]");
    this.modeButtons = $$("[data-ispy-mode]");
    this.modeStatus = $("[data-ispy-mode-status]");
    this.zoomLevel = $("[data-ispy-zoom-level]");
    this.startOverlay = $("[data-ispy-start]");
    this.startBtn = $("[data-ispy-start-btn]");
    this.cinema = $("[data-ispy-cine]");
    this.cineRoll = $("[data-ispy-cine-roll]");
    this.cineRollText = $("[data-ispy-cine-rolltext]");
    this.cineTitle = $("[data-ispy-cine-title]");
    this.cineHint = $("[data-ispy-cine-hint]");
    this.cineGo = $("[data-ispy-cine-go]");
    this.cineSkip = $("[data-ispy-cine-skip]");

    this.timeEl = $("[data-puzzle-time]");
    this.foundEl = $("[data-ispy-found]");
    this.hintsEl = $("[data-ispy-hints]");
    this.statusEl = $("[data-puzzle-status]");
    this.liveEl = $("[data-ispy-live]");

    this.showBtn = $("[data-ispy-show]");
    this.hintBtn = $("[data-ispy-hint]");
    this.hudShowBtn = $("[data-ispy-hud-show]");
    this.hudHintBtn = $("[data-ispy-hud-hint]");
    this.restartBtn = $("[data-ispy-restart]");
    this.soundBtn = $("[data-ispy-sound]");

    this.list = $("[data-ispy-list]");
    this.clueButtons = new Map($$("[data-ispy-clue]").map((btn) => [btn.dataset.id, btn]));
    this.items = $$("[data-ispy-clue]").map((btn) => ({
      id: btn.dataset.id ?? "",
      name: btn.dataset.name ?? "",
      lang: btn.dataset.lang ?? "",
      at: (btn.dataset.at ?? "0,0,0").split(",").map(Number),
      inside: btn.dataset.inside || null,
      contains: (btn.dataset.contains ?? "").split(",").filter(Boolean),
    }));
    this.byId = new Map(this.items.map((item) => [item.id, item]));

    this.templates = new Map($$("[data-ispy-card]").map((tpl) => [tpl.dataset.ispyCard, tpl]));
    this.cardDialog = $("[data-ispy-card-dialog]");
    this.cardCard = $(".ispy-card__card");
    this.cardStage = $("[data-ispy-card-stage]");
    this.cardBody = $("[data-ispy-card-body]");
    this.cardTitle = $("[data-ispy-card-title]");
    this.cardGot = $("[data-ispy-card-got]");
    this.insideBtn = $("[data-ispy-inside]");
    this.continueBtn = $("[data-ispy-continue]");

    this.resultDialog = $("[data-ispy-result]");
    this.resultTitle = $("[data-ispy-result-title]");
    this.resultText = $("[data-ispy-result-text]");
    this.dialogTime = $("[data-dialog-time]");
    this.dialogHints = $("[data-dialog-hints]");
    this.confetti = new Confetti($("[data-puzzle-confetti]"), this.resultDialog);

    this.stage = $(".ispy__stage");
    this.topbar = $("[data-ispy-topbar]");
    this.modesEl = $(".ispy__modes");
    this.exitGroup = $("[data-ispy-exit]");
    this.hudEl = $("[data-ispy-hud]");
    this.fullscreenBtn = $("[data-ispy-fullscreen-btn]");
    this.exitBtn = $("[data-ispy-exit-btn]");
    this.recenterBtn = $("[data-ispy-recenter]");
    this.drawer = $("[data-ispy-drawer]");
    this.drawerBody = $("[data-ispy-drawer-body]");
    this.drawerToggle = $("[data-ispy-drawer-toggle]");
    this.drawerCount = $("[data-ispy-drawer-count]");
    this.hudTime = $("[data-ispy-hud-time]");
    this.hudFound = $("[data-ispy-hud-found]");
    this.hudHints = $("[data-ispy-hud-hints]");
    this.controlsEl = $(".puzzle__controls");
    this.cluesEl = $(".ispy__clues");
    const placeholder = (el) => {
      const mark = document.createComment("ispy-placeholder");
      el?.parentNode?.insertBefore(mark, el);
      return mark;
    };
    this.controlsPlaceholder = placeholder(this.controlsEl);
    this.statusPlaceholder = placeholder(this.modeStatus);
    this.cluesPlaceholder = placeholder(this.cluesEl);

    this.sceneUrl = root.dataset.scene ?? "";
    this.depthUrl = root.dataset.depth ?? "";
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.mobile = isMobileView();

    this.found = new Set();
    this.revealed = new Set();
    this.started = false;
    this.playing = false;
    this.finished = false;
    this.accumulated = 0;
    this.runStart = null;
    this.penalty = 0;
    this.finalMs = 0;
    this.tick = null;
    this.streak = 0;
    this.vb = { x: 0, y: 0, w: W, h: H };
    this.ptrs = new Map();
    this.drag = null;
    this.pinch0 = null;
    this.moved = false;
    this.hint = null;
    this.cardItemId = null;
    this.cardFresh = false;
    this.cardInsideTarget = null;
    this.resultTimer = null;

    this.cineOpen = false;
    this.cineTitled = false;
    this.cineRAF = 0;
    this.cineRollY = 0;
    this.cineRollEnd = 0;
    this.cineRollLast = 0;
    this.cineDragY = null;
    this.pendingMobile = false;
    this.pendingMotion = null;

    this.mode = "flat";
    this.modeBusy = false;
    this.walk = null;
    this.walkPromise = null;
    this.walkUnavailable = false;
    this.walkPtys = new Map();
    this.walkDrag = null;
    this.walkMoved = false;
    this.walkRings = [];
    this.walkHintEl = null;
    this.walkTipTimer = null;
    this.modeStatusTimer = null;
    this.resizeObserver = null;

    this.immersive = false;
    this.immersiveKind = null;
    this.drawerOpen = false;
    this.motionLook = null;
    this.motionActive = false;
    this.motionDenied = false;
    this.allowMotion = false;
    this.motionBase = { x: 0, y: 0 };
    this.motionDrag = { x: 0, y: 0 };
    this.motionTimer = null;
    this.coachShown = false;

    this.root.classList.toggle("is-mobile", this.mobile);
    this.bind($, $$);
    this.syncModeButtons();
    this.updateStats();
    this.setVB({ x: 0, y: 0, w: W, h: H });
    this.refreshMarks();
    this.updateFullscreenControls();
    if (this.mobile) this.prepareMobileDefault();
  }

  bind($, $$) {
    this.startBtn?.addEventListener("click", () => this.beginFromPrompt());
    this.cineGo?.addEventListener("click", () => {
      sfx.tap();
      this.finishCinema();
    });
    this.cineSkip?.addEventListener("click", () => {
      sfx.tap();
      this.finishCinema();
    });
    this.cineRoll?.addEventListener("wheel", (e) => {
      if (!this.cineOpen) return;
      e.preventDefault();
      this.nudgeCinema(e.deltaY * (e.deltaMode === 1 ? 32 : 1));
    }, { passive: false });
    this.cineRoll?.addEventListener("pointerdown", (e) => {
      if (!this.cineOpen) return;
      this.cineDragY = e.clientY;
      try {
        this.cineRoll.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture is optional.
      }
    });
    this.cineRoll?.addEventListener("pointermove", (e) => {
      if (!this.cineOpen || this.cineDragY === null) return;
      this.nudgeCinema(this.cineDragY - e.clientY);
      this.cineDragY = e.clientY;
    });
    for (const type of ["pointerup", "pointercancel"]) {
      this.cineRoll?.addEventListener(type, () => {
        this.cineDragY = null;
      });
    }
    document.addEventListener("keydown", (e) => {
      if (!this.cineOpen) return;
      const target = e.target instanceof Element ? e.target : null;
      const onControl = Boolean(target?.closest("button, a, input, textarea, select"));
      if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !onControl)) {
        e.preventDefault();
        this.nudgeCinema(window.innerHeight * 0.2);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        this.nudgeCinema(-window.innerHeight * 0.2);
      }
    });
    for (const btn of this.modeButtons) {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        sfx.tap();
        this.setMode(btn.dataset.ispyMode ?? "flat");
      });
    }
    $("[data-ispy-zoom-in]")?.addEventListener("click", () => this.zoomStep(1.5));
    $("[data-ispy-zoom-out]")?.addEventListener("click", () => this.zoomStep(1 / 1.5));
    $("[data-ispy-zoom-reset]")?.addEventListener("click", () => this.resetView());
    this.showBtn?.addEventListener("click", () => this.showHintArea());
    this.hintBtn?.addEventListener("click", () => this.nameHint());
    this.hudShowBtn?.addEventListener("click", () => this.showHintArea());
    this.hudHintBtn?.addEventListener("click", () => this.nameHint());
    this.restartBtn?.addEventListener("click", () => this.restart());
    if (this.soundBtn) {
      this.soundBtn.setAttribute("aria-pressed", String(!sfx.muted));
      this.soundBtn.addEventListener("click", () => {
        sfx.setMuted(!sfx.muted);
        this.soundBtn.setAttribute("aria-pressed", String(!sfx.muted));
        if (!sfx.muted) sfx.tap();
      });
    }

    this.list?.addEventListener("click", (e) => {
      const btn = e.target instanceof Element ? e.target.closest("[data-ispy-clue]") : null;
      if (!(btn instanceof HTMLElement) || !btn.classList.contains("is-found")) return;
      if ((!this.playing && !this.finished) || this.cardDialog?.open) return;
      sfx.tap();
      this.openCard(btn.dataset.id ?? "", false, false);
    });

    // Flat Photo mode input.
    this.scene?.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    this.scene?.addEventListener("pointermove", (e) => this.onPointerMove(e));
    for (const type of ["pointerup", "pointercancel"]) {
      this.scene?.addEventListener(type, (e) => this.endPointer(e));
    }
    this.scene?.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    this.scene?.addEventListener("keydown", (e) => this.onSceneKey(e));

    // Step inside (WebGL) input.
    this.walkCanvas?.addEventListener("pointerdown", (e) => this.onWalkPointerDown(e));
    this.walkCanvas?.addEventListener("pointermove", (e) => this.onWalkPointerMove(e));
    for (const type of ["pointerup", "pointercancel"]) {
      this.walkCanvas?.addEventListener(type, (e) => this.endWalkPointer(e));
    }
    this.walkCanvas?.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    this.walkCanvas?.addEventListener("keydown", (e) => this.onWalkKey(e));

    this.cardDialog?.addEventListener("cancel", (e) => {
      e.preventDefault();
      this.closeCard();
    });
    this.cardDialog?.addEventListener("click", (e) => {
      if (e.target === this.cardDialog || (e.target instanceof Element && e.target.closest("[data-ispy-continue]"))) {
        this.closeCard();
      }
    });
    this.insideBtn?.addEventListener("click", () => this.lookInside());

    this.fullscreenBtn?.addEventListener("click", () => {
      sfx.tap();
      this.mobile = true;
      this.root.classList.add("is-mobile");
      this.allowMotion = true;
      this.requestImmersive();
      this.setupMotion(requestMotionAccess());
    });
    this.exitBtn?.addEventListener("click", () => {
      sfx.tap();
      this.exitImmersive();
    });
    this.recenterBtn?.addEventListener("click", () => {
      sfx.tap();
      this.recenterMotion();
    });
    this.coachDismiss?.addEventListener("click", () => {
      sfx.tap();
      this.hideGyroCoach({ focus: true });
    });
    this.drawerToggle?.addEventListener("click", () => {
      sfx.tap();
      this.toggleDrawer();
    });
    for (const btn of $$("[data-ispy-drawer-close]")) {
      btn.addEventListener("click", () => this.closeDrawer());
    }
    this.controlsEl?.addEventListener("click", (e) => {
      if (!this.drawerOpen || !(e.target instanceof Element)) return;
      if (e.target.closest("[data-ispy-show], [data-ispy-hint], [data-ispy-restart]")) {
        this.closeDrawer({ restoreFocus: false });
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.drawerOpen) {
        e.preventDefault();
        this.closeDrawer();
      }
    });
    document.addEventListener("fullscreenchange", () => {
      const native = this.stage && document.fullscreenElement === this.stage;
      if (native) this.applyImmersive(true, "native");
      else if (this.immersiveKind === "native") this.applyImmersive(false, "native");
    });

    bindDialogs([this.resultDialog]);
    this.resultDialog?.addEventListener("close", () => this.confetti.stop());
    $("[data-puzzle-again]")?.addEventListener("click", () => {
      sfx.shuffle();
      this.newGame();
    });
    bindShare(this.root, () => ({
      time: formatTime(Math.floor(this.elapsed() / 1000)),
      moves: this.hintCount(),
      solved: this.finished,
    }));

    if (this.sceneWrap) {
      if (typeof ResizeObserver === "function") {
        this.resizeObserver = new ResizeObserver(() => {
          if (this.mode !== "walk" || !this.walk || this.walkLayer?.hidden) {
            this.updateDots();
            return;
          }
          this.walk.resize();
          this.updateWalkMarks();
          this.updateDots();
        });
        this.resizeObserver.observe(this.sceneWrap);
      } else {
        window.addEventListener("resize", () => {
          if (this.mode !== "walk" || !this.walk || this.walkLayer?.hidden) {
            this.updateDots();
            return;
          }
          this.walk.resize();
          this.updateWalkMarks();
          this.updateDots();
        });
      }
    }

    // Browsers keep Web Audio suspended until the first gesture on the page;
    // resume it on the earliest one so the first cue starts without delay.
    const unlock = () => {
      sfx.unlock();
      for (const type of ["pointerdown", "keydown", "touchstart"]) {
        window.removeEventListener(type, unlock, true);
      }
    };
    for (const type of ["pointerdown", "keydown", "touchstart"]) {
      window.addEventListener(type, unlock, { capture: true, passive: true });
    }
  }

  // ---------- game flow ----------

  startGame() {
    if (this.playing) return;
    if (this.startOverlay) this.startOverlay.hidden = true;
    this.resetState();
    this.focusActiveSurface();
  }

  newGame() {
    window.clearTimeout(this.resultTimer);
    if (this.resultDialog?.open) this.resultDialog.close();
    if (this.cardDialog?.open) this.cardDialog.close();
    this.confetti.stop();
    if (this.startOverlay) this.startOverlay.hidden = true;
    this.resetState();
    this.focusActiveSurface();
  }

  restart() {
    if (!this.playing && !this.finished) return;
    sfx.shuffle();
    this.newGame();
  }

  resetState() {
    this.playing = true;
    this.finished = false;
    this.started = false;
    this.found.clear();
    this.revealed.clear();
    this.accumulated = 0;
    this.runStart = null;
    this.penalty = 0;
    this.finalMs = 0;
    this.streak = 0;
    this.hint = null;
    this.cardItemId = null;
    this.cardFresh = false;
    this.cardInsideTarget = null;
    this.stopTick();
    this.closeDrawer({ restoreFocus: false });
    this.hideGyroCoach();
    this.clearMarks();
    this.setVB({ x: 0, y: 0, w: W, h: H });
    if (this.walk) this.walk.resetView(true);
    if (this.motionLook) {
      this.motionLook.recenter();
      this.motionBase = { x: 0, y: 0 };
      this.motionDrag = { x: 0, y: 0 };
    }
    this.updateZoomLabel();
    this.root.classList.remove("is-solved");
    this.root.classList.add("is-playing");
    this.updateFullscreenControls();
    if (this.statusEl) {
      this.statusEl.hidden = true;
      this.statusEl.textContent = "";
    }
    if (this.liveEl) this.liveEl.textContent = "";
    if (this.insideBtn) this.insideBtn.hidden = true;
    clearShareStatus(this.root);
    this.renderList();
    this.updateStats();
    this.refreshMarks();
    if (this.mode === "walk") this.showWalkTip();
  }

  focusActiveSurface() {
    if (!this.playing) return;
    if (this.mode === "walk") this.walkCanvas?.focus({ preventScroll: true });
    else this.scene?.focus({ preventScroll: true });
  }

  // ---------- blank opening prompt + cinematic intro ----------

  beginFromPrompt() {
    if (this.cineOpen) return;
    sfx.tap();
    const mobile = this.mobile || isMobileView();
    this.mobile = mobile;
    this.root.classList.toggle("is-mobile", mobile);
    this.pendingMobile = mobile;
    this.pendingMotion = null;
    if (mobile) {
      // Fullscreen, orientation lock and motion permission all start in this gesture.
      this.allowMotion = true;
      this.requestImmersive();
      this.pendingMotion = requestMotionAccess();
    }
    if (this.startOverlay) this.startOverlay.hidden = true;
    this.openCinema();
  }

  openCinema() {
    this.cineOpen = true;
    this.cineTitled = false;
    this.cineDragY = null;
    this.root.classList.add("is-cinematic");
    document.documentElement.classList.add("ispy-cinema-open");
    if (!this.cinema) {
      this.finishCinema();
      return;
    }
    this.cinema.hidden = false;
    this.cinema.classList.remove("run", "is-titled");
    this.cineTitle?.classList.remove("in");
    if (this.cineTitle) this.cineTitle.inert = true;
    if (this.cineSkip) this.cineSkip.hidden = false;
    if (this.cineHint) this.cineHint.style.opacity = "1";
    const box = this.cineRoll?.clientHeight || Math.round(window.innerHeight * 0.82);
    this.cineRollY = box * 0.85;
    this.cineRollEnd = -(this.cineRollText?.offsetHeight || 0) + box * 0.35;
    this.cineRollLast = 0;
    this.clampCinemaRoll();
    this.paintCinemaRoll();
    void this.cinema.offsetWidth;
    this.cinema.classList.add("run");
    this.cinema.focus({ preventScroll: true });
    cancelAnimationFrame(this.cineRAF);
    this.cineRAF = requestAnimationFrame((ts) => this.tickCinema(ts));
  }

  tickCinema(ts) {
    if (!this.cineOpen) return;
    const dt = this.cineRollLast ? Math.min(0.1, (ts - this.cineRollLast) / 1000) : 0;
    this.cineRollLast = ts;
    if (this.cineDragY === null && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.cineRollY -= window.innerHeight * 0.035 * dt;
    }
    this.clampCinemaRoll();
    this.paintCinemaRoll();
    if (!this.cineTitled && this.cineRollY <= this.cineRollEnd + 2) this.revealCinemaTitle();
    if (this.cineOpen && !this.cineTitled) {
      this.cineRAF = requestAnimationFrame((next) => this.tickCinema(next));
    } else {
      this.cineRAF = 0;
    }
  }

  clampCinemaRoll() {
    const top = (this.cineRoll?.clientHeight || 0) * 0.85;
    this.cineRollY = Math.min(top, Math.max(this.cineRollEnd, this.cineRollY));
  }

  paintCinemaRoll() {
    if (this.cineRollText) {
      this.cineRollText.style.transform = `translate(-50%, ${this.cineRollY}px)`;
    }
  }

  nudgeCinema(px) {
    if (!this.cineOpen || this.cineTitled) return;
    this.cineRollY -= px;
    this.clampCinemaRoll();
    this.paintCinemaRoll();
    if (this.cineHint) this.cineHint.style.opacity = "0";
    if (this.cineRollY <= this.cineRollEnd + 2) {
      this.revealCinemaTitle();
      cancelAnimationFrame(this.cineRAF);
      this.cineRAF = 0;
    }
  }

  revealCinemaTitle() {
    if (this.cineTitled) return;
    this.cineTitled = true;
    this.cinema?.classList.add("is-titled");
    this.cineTitle?.classList.add("in");
    if (this.cineTitle) this.cineTitle.inert = false;
    if (this.cineHint) this.cineHint.style.opacity = "0";
    this.cineTitle?.focus({ preventScroll: true });
  }

  finishCinema() {
    if (!this.cineOpen) return;
    this.cineOpen = false;
    this.cineTitled = false;
    cancelAnimationFrame(this.cineRAF);
    this.cineRAF = 0;
    this.cineDragY = null;
    if (this.cinema) {
      this.cinema.hidden = true;
      this.cinema.classList.remove("run", "is-titled");
    }
    this.cineTitle?.classList.remove("in");
    this.root.classList.remove("is-cinematic");
    document.documentElement.classList.remove("ispy-cinema-open");
    const mobile = this.pendingMobile;
    const motionAccess = this.pendingMotion;
    this.pendingMobile = false;
    this.pendingMotion = null;
    this.startGame();
    if (mobile) {
      if (this.mode !== "walk" && !this.walkUnavailable) this.setMode("walk");
      if (motionAccess) this.setupMotion(motionAccess);
    }
  }

  // ---------- mobile default, fullscreen and drawer ----------

  prepareMobileDefault() {
    this.ensureWalk()
      .then(() => {
        if (this.walkUnavailable || this.mode !== "flat") return;
        this.mode = "walk";
        if (this.scene) this.scene.hidden = true;
        if (this.walkLayer) this.walkLayer.hidden = false;
        this.syncModeButtons();
        this.walk.resize();
        this.walk.render();
        this.refreshMarks();
        this.updateZoomLabel();
      })
      .catch(() => {
        this.walkUnavailable = true;
        this.walkPromise = null;
        const walkBtn = this.modeButtons.find((btn) => btn.dataset.ispyMode === "walk");
        if (walkBtn) walkBtn.disabled = true;
      });
  }

  restoreInPanel(el, mark) {
    if (el && mark?.parentNode) mark.parentNode.insertBefore(el, mark);
  }

  setDrawerContent(inDrawer) {
    if (inDrawer) {
      if (this.drawerBody) this.drawerBody.append(this.cluesEl, this.controlsEl, this.modeStatus);
    } else {
      this.restoreInPanel(this.controlsEl, this.controlsPlaceholder);
      this.restoreInPanel(this.modeStatus, this.statusPlaceholder);
      this.restoreInPanel(this.cluesEl, this.cluesPlaceholder);
    }
  }

  moveDialogs(inStage) {
    const target = inStage ? this.stage : this.root;
    if (!target) return;
    target.append(this.cardDialog, this.resultDialog);
  }

  setTopbarContent(inTopbar) {
    if (inTopbar) {
      if (this.topbar && this.modesEl && this.exitGroup) {
        this.topbar.append(this.modesEl, this.exitGroup);
      }
      return;
    }
    if (this.modesEl && this.sceneWrap) {
      this.sceneWrap.insertBefore(this.modesEl, this.sceneWrap.firstChild);
    }
    if (this.exitGroup && this.stage) {
      if (this.hudEl) this.stage.insertBefore(this.exitGroup, this.hudEl);
      else this.stage.append(this.exitGroup);
    }
  }

  requestImmersive() {
    if (this.immersive || !this.mobile) return;
    const fallback = () => this.applyImmersive(true, "pseudo");
    if (this.stage && typeof this.stage.requestFullscreen === "function") {
      let request = null;
      try {
        request = this.stage.requestFullscreen();
      } catch {
        request = null;
      }
      if (request && typeof request.then === "function") {
        request
          .then(() => {
            if (document.fullscreenElement === this.stage) this.applyImmersive(true, "native");
          })
          .catch(() => fallback());
        return;
      }
    }
    fallback();
  }

  lockPortrait() {
    try {
      const orientation = window.screen?.orientation;
      if (orientation && typeof orientation.lock === "function") {
        const result = orientation.lock("portrait");
        if (result && typeof result.catch === "function") result.catch(() => {});
      }
    } catch {
      // Orientation locking is not available on this browser.
    }
  }

  applyImmersive(active, kind) {
    if (active) {
      if (this.immersive) return;
      this.immersive = true;
      this.immersiveKind = kind;
      this.root.classList.add("is-immersive");
      document.documentElement.classList.add("ispy-immersive-open");
      this.moveDialogs(true);
      this.setTopbarContent(true);
      this.setDrawerContent(true);
      this.closeDrawer({ restoreFocus: false });
      this.updateFullscreenControls();
      this.maybeShowGyroCoach();
      if (kind === "native") this.lockPortrait();
      requestAnimationFrame(() => {
        if (this.mode === "walk" && this.walk) {
          this.walk.resize();
          this.updateWalkMarks();
        }
        this.updateDots();
      });
      return;
    }
    if (!this.immersive) return;
    const wasKind = this.immersiveKind;
    this.immersive = false;
    this.immersiveKind = null;
    this.closeDrawer({ restoreFocus: false });
    if (this.cardDialog?.open) this.closeCard();
    if (this.resultDialog?.open) this.resultDialog.close();
    this.allowMotion = false;
    this.disableMotion();
    this.setDrawerContent(false);
    this.setTopbarContent(false);
    this.moveDialogs(false);
    this.root.classList.remove("is-immersive");
    document.documentElement.classList.remove("ispy-immersive-open");
    this.updateFullscreenControls();
    if (wasKind === "native") {
      try {
        window.screen?.orientation?.unlock?.();
      } catch {
        // Orientation unlocking is not available on this browser.
      }
    }
    requestAnimationFrame(() => {
      if (this.mode === "walk" && this.walk) {
        this.walk.resize();
        this.updateWalkMarks();
      }
      this.updateDots();
    });
  }

  exitImmersive() {
    if (!this.immersive) return;
    if (this.immersiveKind === "native" && document.fullscreenElement === this.stage) {
      try {
        const result = typeof document.exitFullscreen === "function" ? document.exitFullscreen() : null;
        if (result && typeof result.catch === "function") {
          result.catch(() => this.applyImmersive(false, "native"));
        } else if (!result) {
          this.applyImmersive(false, "native");
        }
      } catch {
        this.applyImmersive(false, "native");
      }
      return;
    }
    this.applyImmersive(false, this.immersiveKind);
  }

  toggleDrawer() {
    if (this.drawerOpen) this.closeDrawer();
    else this.openDrawer();
  }

  openDrawer() {
    if (!this.immersive || this.drawerOpen) return;
    this.drawerOpen = true;
    if (this.drawer) this.drawer.hidden = false;
    this.drawerToggle?.setAttribute("aria-expanded", "true");
    this.root.classList.add("is-drawer-open");
    this.drawer?.querySelector("button[data-ispy-drawer-close]")?.focus({ preventScroll: true });
  }

  closeDrawer({ restoreFocus = true } = {}) {
    if (!this.drawerOpen) return;
    this.drawerOpen = false;
    if (this.drawer) this.drawer.hidden = true;
    this.drawerToggle?.setAttribute("aria-expanded", "false");
    this.root.classList.remove("is-drawer-open");
    if (restoreFocus) this.drawerToggle?.focus({ preventScroll: true });
  }

  // ---------- phone motion look ----------

  setupMotion(accessPromise) {
    if (!accessPromise) return;
    accessPromise.then((access) => {
      if (!access || !access.supported || !access.granted) {
        this.motionDenied = true;
        return;
      }
      if (!this.allowMotion) return;
      this.motionLook?.stop();
      this.motionLook = new MotionLook({
        onChange: ({ x, y }) => this.onMotionLook(x, y),
      });
      this.motionLook.start();
      window.clearTimeout(this.motionTimer);
      this.motionTimer = window.setTimeout(() => {
        if (!this.motionActive) {
          this.motionLook?.stop();
          this.motionLook = null;
          this.updateRecenterVisibility();
        }
      }, 1800);
    });
  }

  onMotionLook(x, y) {
    this.motionActive = true;
    this.motionBase.x = x;
    this.motionBase.y = y;
    this.updateRecenterVisibility();
    this.applyMotionLook();
    this.maybeShowGyroCoach();
  }

  maybeShowGyroCoach() {
    if (!this.immersive || !this.mobile || this.mode !== "walk" || !this.playing) return;
    if (this.coachShown || !this.motionActive || !this.coach) return;
    this.coachShown = true;
    this.coach.hidden = false;
    this.root.classList.add("is-coach-open");
    this.hideWalkTip();
    this.coachDismiss?.focus({ preventScroll: true });
  }

  hideGyroCoach({ focus = false } = {}) {
    if (!this.coach) return;
    const wasOpen = !this.coach.hidden;
    this.coach.hidden = true;
    this.root.classList.remove("is-coach-open");
    if (wasOpen && focus) this.focusActiveSurface();
  }

  applyMotionLook() {
    if (this.mode !== "walk" || !this.walk || this.cardDialog?.open || this.resultDialog?.open || this.drawerOpen) {
      return;
    }
    this.walk.setLookTarget(
      clamp(this.motionBase.x + this.motionDrag.x, -1, 1),
      clamp(this.motionBase.y + this.motionDrag.y, -1, 1),
    );
  }

  recenterMotion() {
    this.motionLook?.recenter();
    this.motionBase = { x: 0, y: 0 };
    this.motionDrag = { x: 0, y: 0 };
    if (this.mode === "walk" && this.walk) this.walk.setLookTarget(0, 0);
  }

  disableMotion() {
    window.clearTimeout(this.motionTimer);
    this.motionTimer = null;
    this.motionLook?.stop();
    this.motionLook = null;
    this.hideGyroCoach();
    this.motionActive = false;
    this.motionBase = { x: 0, y: 0 };
    this.motionDrag = { x: 0, y: 0 };
    this.updateRecenterVisibility();
    if (this.mode === "walk" && this.walk) this.walk.setLookTarget(0, 0);
  }

  updateRecenterVisibility() {
    if (!this.recenterBtn) return;
    this.recenterBtn.hidden = !(this.immersive && this.motionActive && this.mode === "walk");
  }

  updateFullscreenControls() {
    const mobile = this.mobile || this.root.classList.contains("is-mobile");
    if (this.fullscreenBtn) {
      this.fullscreenBtn.hidden = !(mobile && this.playing && !this.immersive);
    }
    if (this.exitBtn) this.exitBtn.hidden = !this.immersive;
    this.updateRecenterVisibility();
  }

  // ---------- timer ----------

  startClock() {
    if (this.started || this.finished) return;
    this.started = true;
    this.runStart = performance.now();
    this.stopTick();
    this.tick = window.setInterval(() => this.updateStats(), 250);
  }

  pauseClock() {
    if (this.runStart == null) return;
    this.accumulated += performance.now() - this.runStart;
    this.runStart = null;
    this.updateStats();
  }

  resumeClock() {
    if (!this.started || this.finished || this.runStart != null) return;
    this.runStart = performance.now();
    if (!this.tick) this.tick = window.setInterval(() => this.updateStats(), 250);
  }

  stopTick() {
    if (this.tick) window.clearInterval(this.tick);
    this.tick = null;
  }

  elapsed() {
    if (this.finished) return this.finalMs;
    return this.accumulated + this.penalty + (this.runStart != null ? performance.now() - this.runStart : 0);
  }

  hintCount() {
    return Math.round(this.penalty / HINT_MS);
  }

  updateStats() {
    const time = formatTime(Math.floor(this.elapsed() / 1000));
    const foundLabel = `${this.found.size}/${this.items.length}`;
    const hintsLabel = String(this.hintCount());
    if (this.timeEl) this.timeEl.textContent = time;
    if (this.foundEl) this.foundEl.textContent = foundLabel;
    if (this.hintsEl) this.hintsEl.textContent = hintsLabel;
    if (this.hudTime) this.hudTime.textContent = time;
    if (this.hudFound) this.hudFound.textContent = foundLabel;
    if (this.hudHints) this.hudHints.textContent = hintsLabel;
    if (this.drawerCount) this.drawerCount.textContent = foundLabel;
    const done = this.finished || this.found.size >= this.items.length;
    const showDisabled = done || !this.playing;
    const hintDisabled = done || !this.playing ||
      this.items.every((item) => this.found.has(item.id) || this.revealed.has(item.id));
    for (const btn of [this.showBtn, this.hudShowBtn]) {
      if (btn) btn.disabled = showDisabled;
    }
    for (const btn of [this.hintBtn, this.hudHintBtn]) {
      if (btn) btn.disabled = hintDisabled;
    }
    if (this.restartBtn) this.restartBtn.disabled = !this.playing && !this.finished;
  }

  // ---------- view modes ----------

  syncModeButtons() {
    this.root.dataset.mode = this.mode;
    for (const btn of this.modeButtons) {
      const active = btn.dataset.ispyMode === this.mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  setWalkBusy(busy) {
    this.modeBusy = busy;
    for (const btn of this.modeButtons) {
      if (btn.dataset.ispyMode === "walk") btn.setAttribute("aria-busy", String(busy));
    }
  }

  showModeStatus(text, isError = false) {
    if (!this.modeStatus) return;
    window.clearTimeout(this.modeStatusTimer);
    if (!text) {
      this.modeStatus.hidden = true;
      this.modeStatus.textContent = "";
      return;
    }
    this.modeStatus.textContent = text;
    this.modeStatus.classList.toggle("is-error", isError);
    this.modeStatus.hidden = false;
  }

  hideModeStatus() {
    this.showModeStatus("");
  }

  updateZoomLabel() {
    if (!this.zoomLevel || this.mode === "walk") return;
    this.zoomLevel.textContent = `${Math.round((W / this.vb.w) * 10) / 10}×`;
  }

  hideWalkTip() {
    this.walkTip?.classList.add("is-hidden");
    window.clearTimeout(this.walkTipTimer);
    this.walkTipTimer = null;
  }

  showWalkTip() {
    if (!this.walkTip) return;
    this.walkTip.classList.remove("is-hidden");
    window.clearTimeout(this.walkTipTimer);
    this.walkTipTimer = window.setTimeout(() => this.hideWalkTip(), 6500);
  }

  async ensureWalk() {
    if (this.walk) return this.walk;
    if (!this.walkPromise) {
      this.walkPromise = (async () => {
        const mod = await import("./ispy-walk.js");
        const walk = new mod.WalkScene({
          canvas: this.walkCanvas,
          photoUrl: this.sceneUrl,
          depthUrl: this.depthUrl,
          reducedMotion: this.reducedMotion,
          onFrame: () => {
            if (this.mode !== "walk") return;
            this.updateWalkMarks();
            this.updateDots();
          },
        });
        await walk.load();
        this.walkCanvas?.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          this.walkLost();
        });
        this.walk = walk;
        return walk;
      })();
    }
    try {
      return await this.walkPromise;
    } catch (err) {
      this.walkPromise = null;
      throw err;
    }
  }

  walkUnavailableVisuals() {
    this.walkUnavailable = true;
    const walkBtn = this.modeButtons.find((btn) => btn.dataset.ispyMode === "walk");
    if (walkBtn) walkBtn.disabled = true;
    this.showModeStatus(this.msg.msgWalkUnavailable ?? "", true);
    this.live(this.msg.msgWalkUnavailable ?? "");
  }

  walkLost() {
    if (this.walk) {
      try {
        this.walk.destroy();
      } catch {
        // Context already gone.
      }
    }
    this.walk = null;
    this.walkPromise = null;
    this.walkUnavailableVisuals();
    if (this.mode === "walk") this.setMode("flat", true);
  }

  async setMode(nextMode, force = false) {
    if (nextMode !== "walk" && nextMode !== "flat") return;
    if (!force && (nextMode === this.mode || this.modeBusy)) return;
    if (!force && !this.playing && !this.finished) return;

    if (nextMode === "walk") {
      if (this.walkUnavailable) return;
      this.setWalkBusy(true);
      this.showModeStatus(this.msg.msgWalkLoading ?? "", false);
      try {
        await this.ensureWalk();
      } catch {
        this.setWalkBusy(false);
        this.walkUnavailableVisuals();
        return;
      }
      this.setWalkBusy(false);
      this.hideModeStatus();
      this.mode = "walk";
      if (this.scene) this.scene.hidden = true;
      if (this.walkLayer) this.walkLayer.hidden = false;
      this.syncModeButtons();
      this.walk.resize();
      this.walk.render();
      this.refreshMarks();
      this.updateZoomLabel();
      this.showWalkTip();
      if (this.motionLook) {
        this.motionLook.recenter();
        this.motionBase = { x: 0, y: 0 };
        this.motionDrag = { x: 0, y: 0 };
      }
      this.updateRecenterVisibility();
      this.focusActiveSurface();
      this.maybeShowGyroCoach();
      return;
    }

    this.hideGyroCoach();
    this.mode = "flat";
    if (this.walkLayer) this.walkLayer.hidden = true;
    if (this.scene) this.scene.hidden = false;
    this.walkPtys.clear();
    this.walkDrag = null;
    this.walkMoved = false;
    this.walkLayer?.classList.remove("is-dragging");
    this.hideWalkTip();
    this.syncModeButtons();
    this.refreshMarks();
    this.updateZoomLabel();
    this.updateRecenterVisibility();
    if (!force) this.focusActiveSurface();
  }

  canExplore() {
    if (this.modeBusy) return false;
    if (this.startOverlay && !this.startOverlay.hidden) return false;
    if (this.cardDialog?.open || this.resultDialog?.open) return false;
    return this.playing || this.finished;
  }

  // ---------- flat Photo mode: zoom and pan ----------

  setVB(next) {
    const w = clamp(next.w, W / MAXZ, W);
    const h = (w * H) / W;
    const x = clamp(next.x, 0, W - w);
    const y = clamp(next.y, 0, H - h);
    this.vb = { x, y, w, h };
    this.scene?.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    if (this.mode === "flat") {
      this.updateZoomLabel();
      this.updateDots();
    }
  }

  zoomAt(factor, cx, cy) {
    const w = clamp(this.vb.w / factor, W / MAXZ, W);
    const k = w / this.vb.w;
    this.setVB({
      x: cx - (cx - this.vb.x) * k,
      y: cy - (cy - this.vb.y) * k,
      w,
    });
  }

  zoomStep(factor) {
    if (!this.canExplore() || this.mode !== "flat") return;
    sfx.tap();
    this.zoomAt(factor, this.vb.x + this.vb.w / 2, this.vb.y + this.vb.h / 2);
  }

  resetView() {
    if (!this.canExplore()) return;
    sfx.tap();
    if (this.mode === "walk" && this.walk) {
      this.walk.resetView();
      return;
    }
    this.setVB({ x: 0, y: 0, w: W });
  }

  svgPoint(e) {
    const p = this.scene.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(this.scene.getScreenCTM().inverse());
  }

  onPointerDown(e) {
    if (!this.canExplore()) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try {
      this.scene.setPointerCapture?.(e.pointerId);
    } catch {
      // Synthetic or already-released pointers cannot be captured; dragging still works.
    }
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.ptrs.size === 1) {
      this.moved = false;
      this.drag = { x: e.clientX, y: e.clientY, vb: { ...this.vb } };
    }
    if (this.ptrs.size === 2) {
      this.moved = true;
      const [p1, p2] = [...this.ptrs.values()];
      this.pinch0 = {
        d: Math.hypot(p1.x - p2.x, p1.y - p2.y),
        vb: { ...this.vb },
        mid: this.svgPoint({ clientX: (p1.x + p2.x) / 2, clientY: (p1.y + p2.y) / 2 }),
      };
    }
  }

  onPointerMove(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = this.scene.getBoundingClientRect();
    const scale = this.vb.w / rect.width;
    if (this.ptrs.size === 1 && this.drag) {
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      if (!this.moved && Math.hypot(dx, dy) > 8) this.moved = true;
      if (this.moved && this.drag.vb.w < W) {
        this.setVB({ x: this.drag.vb.x - dx * scale, y: this.drag.vb.y - dy * scale, w: this.drag.vb.w });
      }
    } else if (this.ptrs.size === 2 && this.pinch0) {
      const [p1, p2] = [...this.ptrs.values()];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (d <= 0) return;
      const w = (this.pinch0.vb.w * this.pinch0.d) / d;
      const m = this.pinch0.mid;
      this.setVB({
        x: m.x - (m.x - this.pinch0.vb.x) * (w / this.pinch0.vb.w),
        y: m.y - (m.y - this.pinch0.vb.y) * (w / this.pinch0.vb.w),
        w,
      });
    }
  }

  endPointer(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.delete(e.pointerId);
    if (this.ptrs.size === 0) {
      const tap = !this.moved && e.type === "pointerup";
      this.drag = null;
      this.pinch0 = null;
      if (tap) this.tapAt(e);
    } else if (this.ptrs.size === 1) {
      const [p] = [...this.ptrs.values()];
      this.drag = { x: p.x, y: p.y, vb: { ...this.vb } };
      this.pinch0 = null;
    }
  }

  onWheel(e) {
    if (!this.canExplore() || this.mode !== "flat") return;
    e.preventDefault();
    const p = this.svgPoint(e);
    this.zoomAt(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y);
  }

  onSceneKey(e) {
    if (!this.canExplore()) return;
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      this.zoomStep(1.25);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      this.zoomStep(0.8);
    } else if (e.key === "0") {
      e.preventDefault();
      sfx.tap();
      this.setVB({ x: 0, y: 0, w: W });
    } else if (e.key.startsWith("Arrow") && this.vb.w < W) {
      const step = this.vb.w * 0.12;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (!dx && !dy) return;
      e.preventDefault();
      this.setVB({ x: this.vb.x + dx, y: this.vb.y + dy, w: this.vb.w });
    }
  }

  // ---------- Step inside mode: drag to look around ----------

  onWalkPointerDown(e) {
    if (!this.canExplore() || !this.walk) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try {
      this.walkCanvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured; dragging still works.
    }
    this.walkPtys.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.walkPtys.size === 1) {
      this.walkMoved = false;
      this.walkDrag = {
        x: e.clientX,
        y: e.clientY,
        look: this.walk.getLookTarget(),
        motionDrag: { ...this.motionDrag },
      };
    }
    if (this.walkPtys.size === 2) this.walkMoved = true;
    this.walkLayer?.classList.add("is-dragging");
  }

  onWalkPointerMove(e) {
    if (!this.walkPtys.has(e.pointerId) || !this.walk) return;
    this.walkPtys.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = this.walkCanvas.getBoundingClientRect();
    if (this.walkPtys.size === 1 && this.walkDrag) {
      const dx = e.clientX - this.walkDrag.x;
      const dy = e.clientY - this.walkDrag.y;
      if (!this.walkMoved && Math.hypot(dx, dy) > 6) {
        this.walkMoved = true;
        this.hideWalkTip();
      }
      if (this.walkMoved) {
        const sx = rect.width * 0.45;
        const sy = rect.height * 0.45;
        if (this.motionActive) {
          const start = this.walkDrag.motionDrag ?? { x: 0, y: 0 };
          this.motionDrag = {
            x: clamp(start.x - dx / sx, -1, 1),
            y: clamp(start.y - dy / sy, -1, 1),
          };
          this.applyMotionLook();
        } else {
          this.walk.setLookTarget(this.walkDrag.look.x - dx / sx, this.walkDrag.look.y - dy / sy);
        }
      }
    }
  }

  endWalkPointer(e) {
    if (!this.walkPtys.has(e.pointerId)) return;
    this.walkPtys.delete(e.pointerId);
    if (this.walkPtys.size === 0) {
      this.walkLayer?.classList.remove("is-dragging");
      const tap = !this.walkMoved && e.type === "pointerup";
      this.walkDrag = null;
      if (tap) this.walkTapAt(e);
    } else if (this.walkPtys.size === 1) {
      const [p] = [...this.walkPtys.values()];
      this.walkDrag = { x: p.x, y: p.y, look: this.walk?.getLookTarget() ?? { x: 0, y: 0 } };
    }
  }

  onWalkKey(e) {
    if (!this.canExplore() || !this.walk) return;
    if (e.key === "0") {
      e.preventDefault();
      this.resetView();
      return;
    }
    const step = 0.2;
    const dir = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (!dir) return;
    e.preventDefault();
    const target = this.walk.getLookTarget();
    this.walk.setLookTarget(target.x + dir[0], target.y + dir[1]);
    this.hideWalkTip();
  }

  // ---------- marks in both views ----------

  addMark(cls, cx, cy, r) {
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("class", `ispy__mark ${cls}`);
    circle.setAttribute("cx", String(cx));
    circle.setAttribute("cy", String(cy));
    circle.setAttribute("r", String(r));
    this.marks?.appendChild(circle);
    return circle;
  }

  clearMarks() {
    this.marks?.replaceChildren();
    this.walkMarks?.replaceChildren();
    this.walkRings = [];
    this.walkHintEl = null;
  }

  radius(item) {
    if (item.id === "poem") return 24;
    if (item.id === "stove") return 38;
    return Math.max(item.at[2] * 0.6, 40);
  }

  refreshMarks(freshId) {
    if (this.mode === "walk" && this.walk && this.walkLayer && !this.walkLayer.hidden) {
      this.renderWalkMarks(freshId);
    } else {
      this.renderFlatMarks(freshId);
    }
    this.syncDots(freshId);
  }

  syncDots(freshId) {
    if (!this.dotsLayer) return;
    for (const [id, btn] of this.dotButtons) {
      if (!this.found.has(id)) {
        btn.remove();
        this.dotButtons.delete(id);
      }
    }
    for (const item of this.items) {
      if (!this.found.has(item.id) || this.dotButtons.has(item.id)) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ispy__dot";
      btn.dataset.ispyDot = item.id;
      btn.setAttribute("aria-label", `${item.name} — ${this.msg.msgOpenCard ?? ""}`.trim());
      if (item.id === freshId) btn.classList.add("is-new");
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if ((!this.playing && !this.finished) || this.cardDialog?.open) return;
        sfx.tap();
        this.openCard(item.id, false, false);
      });
      this.dotsLayer.appendChild(btn);
      this.dotButtons.set(item.id, btn);
    }
    this.updateDots();
  }

  updateDots() {
    if (!this.dotsLayer || !this.dotButtons.size) return;
    const wrapRect = this.sceneWrap?.getBoundingClientRect();
    if (!wrapRect) return;
    for (const item of this.items) {
      const btn = this.dotButtons.get(item.id);
      if (!btn) continue;
      let x = 0;
      let y = 0;
      let visible = false;
      if (this.mode === "walk" && this.walk) {
        const point = this.walk.projectScene(item.at[0], item.at[1]);
        if (point.visible) {
          x = point.x;
          y = point.y;
          visible = x >= -8 && y >= -8 && x <= wrapRect.width + 8 && y <= wrapRect.height + 8;
        }
      } else if (this.mode === "flat" && this.scene) {
        try {
          const point = this.scene.createSVGPoint();
          point.x = item.at[0];
          point.y = item.at[1];
          const matrix = this.scene.getScreenCTM();
          if (matrix) {
            const screen = point.matrixTransform(matrix);
            x = screen.x - wrapRect.left;
            y = screen.y - wrapRect.top;
            visible = x >= -8 && y >= -8 && x <= wrapRect.width + 8 && y <= wrapRect.height + 8;
          }
        } catch {
          visible = false;
        }
      }
      btn.style.display = visible ? "" : "none";
      if (visible) {
        btn.style.left = `${x.toFixed(1)}px`;
        btn.style.top = `${y.toFixed(1)}px`;
      }
    }
  }

  renderFlatMarks(freshId) {
    if (!this.marks) return;
    this.marks.replaceChildren();
    for (const item of this.items) {
      if (!this.found.has(item.id)) continue;
      this.addMark(`ispy__mark--ring${item.id === freshId ? " ispy__mark--new" : ""}`, item.at[0], item.at[1], this.radius(item));
    }
    if (this.hint) this.addMark("ispy__mark--hint", this.hint.x, this.hint.y, this.hint.r);
    if (freshId) {
      const ring = this.marks.querySelector(".ispy__mark--new");
      window.setTimeout(() => ring?.classList.remove("ispy__mark--new"), 520);
    }
  }

  renderWalkMarks(freshId) {
    if (!this.walkMarks) return;
    this.walkMarks.replaceChildren();
    this.walkRings = [];
    this.walkHintEl = null;
    for (const item of this.items) {
      if (!this.found.has(item.id)) continue;
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("class", `ispy__mark ispy__mark--ring${item.id === freshId ? " ispy__mark--new" : ""}`);
      this.walkMarks.appendChild(circle);
      this.walkRings.push({ el: circle, item });
    }
    if (this.hint) {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("class", "ispy__mark ispy__mark--hint");
      this.walkMarks.appendChild(circle);
      this.walkHintEl = circle;
    }
    this.updateWalkMarks();
    if (freshId) {
      const ring = this.walkMarks.querySelector(".ispy__mark--new");
      window.setTimeout(() => ring?.classList.remove("ispy__mark--new"), 520);
    }
  }

  updateWalkMarks() {
    if (this.mode !== "walk" || !this.walk) return;
    for (const { el, item } of this.walkRings) {
      const point = this.walk.projectScene(item.at[0], item.at[1]);
      const radius = this.walk.radiusPx(item.at[0], item.at[1], this.radius(item));
      if (!point.visible || !radius) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "";
      el.setAttribute("cx", point.x.toFixed(2));
      el.setAttribute("cy", point.y.toFixed(2));
      el.setAttribute("r", radius.toFixed(2));
    }
    if (this.walkHintEl && this.hint) {
      const point = this.walk.projectScene(this.hint.x, this.hint.y);
      const radius = this.walk.radiusPx(this.hint.x, this.hint.y, this.hint.r);
      if (!point.visible || !radius) {
        this.walkHintEl.style.display = "none";
      } else {
        this.walkHintEl.style.display = "";
        this.walkHintEl.setAttribute("cx", point.x.toFixed(2));
        this.walkHintEl.setAttribute("cy", point.y.toFixed(2));
        this.walkHintEl.setAttribute("r", radius.toFixed(2));
      }
    }
  }

  live(text) {
    if (this.liveEl) this.liveEl.textContent = text;
  }

  // ---------- finding objects ----------

  collectItem(item, { inside = false } = {}) {
    if (this.found.has(item.id)) return;
    this.found.add(item.id);
    this.hint = null;
    this.renderList();
    this.updateStats();
    sfx.match(this.streak);
    this.streak = Math.min(3, this.streak + 1);
    const template = inside ? this.msg.msgCardInside : this.msg.msgFound;
    this.live(
      (template ?? "")
        .replace("{name}", item.name)
        .replace("{found}", String(this.found.size))
        .replace("{total}", String(this.items.length)),
    );
    this.refreshMarks(item.id);
    this.openCard(item.id, true, inside);
  }

  tapAt(e) {
    if (!this.playing || this.finished) return;
    this.startClock();
    const p = this.svgPoint(e);
    let hit = null;
    let best = Infinity;
    for (const item of this.items) {
      if (this.found.has(item.id)) continue;
      const r = this.radius(item);
      const d = Math.hypot(p.x - item.at[0], p.y - item.at[1]);
      if (d <= r && d < best) {
        best = d;
        hit = item;
      }
    }
    if (!hit) {
      this.miss(p);
      return;
    }
    this.collectItem(hit);
  }

  miss(p) {
    this.streak = 0;
    sfx.miss();
    const radius = (26 * this.vb.w) / W;
    const mark = this.addMark("ispy__mark--miss", p.x, p.y, radius);
    window.setTimeout(() => mark.remove(), 650);
    this.live(this.msg.msgMiss ?? "");
  }

  walkTapAt(e) {
    if (!this.playing || this.finished || !this.walk) return;
    this.startClock();
    this.hideWalkTip();
    const rect = this.walkCanvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    let hit = null;
    let best = Infinity;
    for (const item of this.items) {
      if (this.found.has(item.id)) continue;
      const center = this.walk.projectScene(item.at[0], item.at[1]);
      if (!center.visible) continue;
      const r = this.walk.radiusPx(item.at[0], item.at[1], this.radius(item));
      if (!r) continue;
      const d = Math.hypot(px - center.x, py - center.y);
      if (d <= r && d < best) {
        best = d;
        hit = item;
      }
    }
    if (!hit) {
      this.walkMissAt(px, py);
      return;
    }
    this.collectItem(hit);
  }

  walkMissAt(px, py) {
    this.streak = 0;
    sfx.miss();
    if (this.walkMarks) {
      const mark = document.createElementNS(SVG_NS, "circle");
      mark.setAttribute("class", "ispy__mark ispy__mark--miss");
      mark.setAttribute("cx", px.toFixed(1));
      mark.setAttribute("cy", py.toFixed(1));
      mark.setAttribute("r", "24");
      this.walkMarks.appendChild(mark);
      window.setTimeout(() => mark.remove(), 650);
    }
    this.live(this.msg.msgMiss ?? "");
  }

  // ---------- hints ----------

  showHintArea() {
    if (!this.playing || this.finished) return;
    const left = this.items.filter((item) => !this.found.has(item.id));
    if (!left.length) return;
    this.startClock();
    this.penalty += HINT_MS;
    const picked = left[Math.floor(Math.random() * left.length)];
    const target = this.byId.get(picked.inside ?? picked.id) ?? picked;
    const cx = clamp(target.at[0] + (Math.random() - 0.5) * 80, 150, W - 150);
    const cy = clamp(target.at[1] + (Math.random() - 0.5) * 80, 150, H - 150);
    this.hint = { x: cx, y: cy, r: 150 };
    if (this.mode === "walk" && this.walk) {
      const look = this.walk.lookForScene(cx, cy);
      if (this.motionActive) {
        this.motionLook?.recenter();
        this.motionBase = { x: look.x, y: look.y };
        this.motionDrag = { x: 0, y: 0 };
        this.walk.setLookTarget(look.x, look.y);
      } else {
        this.walk.setLookTarget(look.x, look.y);
      }
      this.updateZoomLabel();
    } else {
      this.setVB({ x: 0, y: 0, w: W });
    }
    this.refreshMarks();
    sfx.hint();
    this.updateStats();
    this.live(this.msg.msgHintArea ?? "");
  }

  nameHint() {
    if (!this.playing || this.finished) return;
    const pool = this.items.filter((item) => !this.found.has(item.id) && !this.revealed.has(item.id));
    if (!pool.length) return;
    this.startClock();
    this.penalty += HINT_MS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    this.revealed.add(picked.id);
    this.renderList();
    this.updateStats();
    sfx.hint();
    this.live((this.msg.msgHintName ?? "").replace("{name}", picked.name));
  }

  // ---------- clue list ----------

  renderList() {
    for (const item of this.items) {
      const btn = this.clueButtons.get(item.id);
      if (!btn) continue;
      const found = this.found.has(item.id);
      const named = this.revealed.has(item.id) && !found;
      btn.disabled = !found;
      btn.classList.toggle("is-found", found);
      btn.classList.toggle("is-named", named);
      if (found) {
        btn.removeAttribute("aria-disabled");
        btn.setAttribute("aria-label", `${item.name} — ${this.msg.msgOpenCard ?? ""}`.trim());
      } else {
        btn.setAttribute("aria-disabled", "true");
        btn.removeAttribute("aria-label");
      }
    }
  }

  // ---------- object card ----------

  openCard(id, fresh, inside) {
    const item = this.byId.get(id);
    const tpl = this.templates.get(id);
    if (!item || !tpl) return;
    const content = tpl.content.cloneNode(true);
    const media = content.querySelector(".ispy-card__media");
    const body = content.querySelector(".ispy-card__content");
    if (this.cardCard) this.cardCard.classList.toggle("is-portrait", media?.dataset.orientation === "portrait");
    if (media) this.cardStage.replaceChildren(media);
    if (body) this.cardBody.replaceChildren(body);
    if (this.cardTitle) {
      this.cardTitle.textContent = item.name;
      if (item.lang) this.cardTitle.lang = item.lang;
      else this.cardTitle.removeAttribute("lang");
    }
    const containsLeft = item.contains.find((child) => !this.found.has(child));
    this.cardInsideTarget = this.playing && !this.finished && containsLeft ? containsLeft : null;
    if (this.insideBtn) this.insideBtn.hidden = !this.cardInsideTarget;
    if (this.cardGot) {
      const total = String(this.items.length);
      if (inside) {
        this.cardGot.textContent = (this.msg.msgCardInside ?? "")
          .replace("{found}", String(this.found.size))
          .replace("{total}", total);
      } else if (fresh) {
        this.cardGot.textContent = (this.msg.msgCardFound ?? "")
          .replace("{found}", String(this.found.size))
          .replace("{total}", total);
      } else {
        this.cardGot.textContent = "";
      }
    }
    if (this.continueBtn) {
      const allFound = this.found.size === this.items.length;
      this.continueBtn.textContent = fresh && allFound
        ? this.msg.msgSeeResult ?? ""
        : allFound
          ? this.msg.msgExplore ?? ""
          : this.msg.msgContinue ?? "";
      this.continueBtn.classList.toggle("puzzle-btn--primary", !this.cardInsideTarget);
    }
    if (this.insideBtn) this.insideBtn.classList.toggle("puzzle-btn--primary", Boolean(this.cardInsideTarget));
    this.cardItemId = id;
    this.cardFresh = fresh;
    this.pauseClock();
    if (this.cardDialog && typeof this.cardDialog.showModal === "function") {
      if (!this.cardDialog.open) this.cardDialog.showModal();
    } else {
      this.cardDialog?.setAttribute("open", "");
    }
    this.cardBody?.closest(".ispy-card__text")?.scrollTo(0, 0);
    sfx.revealOpen();
    if (animate()) {
      this.cardDialog?.querySelector(".ispy-card__card")?.animate(
        [{ transform: "scale(0.96)", opacity: 0.55 }, { transform: "none", opacity: 1 }],
        { duration: 280, easing: EASE_OUT },
      );
    }
    const target = this.cardInsideTarget ? this.insideBtn : this.continueBtn;
    window.setTimeout(() => target?.focus({ preventScroll: true }), 0);
  }

  lookInside() {
    const id = this.cardInsideTarget;
    if (!id || !this.playing || this.finished) return;
    const item = this.byId.get(id);
    if (!item || this.found.has(id)) return;
    this.collectItem(item, { inside: true });
  }

  closeCard() {
    if (!this.cardDialog?.open) return;
    this.cardItemId = null;
    this.cardInsideTarget = null;
    this.cardDialog.close();
    sfx.revealClose();
    this.resumeClock();
    if (this.playing && this.found.size === this.items.length) this.finish();
    else this.updateStats();
  }

  // ---------- end of game ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.playing = false;
    if (this.runStart != null) {
      this.accumulated += performance.now() - this.runStart;
      this.runStart = null;
    }
    this.stopTick();
    this.finalMs = this.accumulated + this.penalty;
    const time = formatTime(Math.floor(this.finalMs / 1000));
    const hints = this.hintCount();
    this.root.classList.add("is-solved");
    this.root.classList.remove("is-playing");
    this.updateFullscreenControls();
    if (this.statusEl) {
      this.statusEl.textContent = (this.msg.msgSolvedStatus ?? "")
        .replace("{time}", time)
        .replace("{hints}", String(hints));
      this.statusEl.hidden = false;
    }
    if (this.resultTitle) {
      this.resultTitle.textContent = (this.msg.msgSolvedTitle ?? "").replace("{time}", time);
    }
    if (this.resultText) {
      this.resultText.textContent = hints === 0
        ? this.msg.msgSolvedNoHints ?? ""
        : (this.msg.msgSolvedWithHints ?? "").replace("{count}", String(hints));
    }
    if (this.dialogTime) this.dialogTime.textContent = time;
    if (this.dialogHints) this.dialogHints.textContent = String(hints);
    this.updateStats();

    window.clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => {
      if (!this.finished) return;
      if (typeof this.resultDialog?.showModal === "function") {
        this.resultDialog.showModal();
        this.confetti.start();
      } else {
        this.resultDialog?.setAttribute("open", "");
      }
      sfx.win();
    }, 800);
  }
}

export function initIspy(root) {
  return new EyeSpy(root);
}
