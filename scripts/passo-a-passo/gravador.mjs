// Gravador do passo a passo: grava a tela pelo screencast do Chrome (quadros em JPEG com a hora
// de cada um), desenha um cursor de mouse (ou o toque, no celular) e guarda as legendas com a hora.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Cursor desenhado na página: o screencast não mostra o ponteiro de verdade. */
function cursorScript(touch) {
  const install = () => {
    if (document.getElementById("__pp-cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__pp-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; will-change: transform; }
      #__pp-cursor svg { display: block; filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
      .__pp-tap { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px;
        border-radius: 999px; background: rgba(240,180,41,.45); border: 2px solid rgba(240,180,41,.95);
        animation: __pp-tap .55s ease-out forwards; }
      @keyframes __pp-tap { from { transform: scale(.4); opacity: 1 } to { transform: scale(1.5); opacity: 0 } }
      html { scroll-behavior: auto !important; }
      nextjs-portal { display: none !important; }
    `;
    document.documentElement.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "__pp-cursor";
    if (!window.__ppTouch) {
      cursor.innerHTML =
        '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 11.5-6.6.9 3.9 7.3-2.9 1.5-3.9-7.4L4 20z" fill="#111827" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    }
    const last = JSON.parse(sessionStorage.getItem("__pp-pos") || "null") || { x: innerWidth / 2, y: innerHeight / 2 };
    cursor.style.transform = `translate(${last.x - 4}px, ${last.y - 2}px)`;
    document.documentElement.appendChild(cursor);
    addEventListener("mousemove", (event) => {
      cursor.style.transform = `translate(${event.clientX - 4}px, ${event.clientY - 2}px)`;
      sessionStorage.setItem("__pp-pos", JSON.stringify({ x: event.clientX, y: event.clientY }));
    }, true);
    addEventListener("mousedown", (event) => {
      const tap = document.createElement("div");
      tap.className = "__pp-tap";
      tap.style.left = `${event.clientX}px`;
      tap.style.top = `${event.clientY}px`;
      document.documentElement.appendChild(tap);
      setTimeout(() => tap.remove(), 700);
    }, true);
  };
  return `window.__ppTouch = ${touch}; (${install.toString()})(); document.addEventListener("DOMContentLoaded", ${install.toString()});`;
}

export class Recorder {
  /**
   * @param {import("playwright").BrowserContext} context
   * @param {{ name: string, dir: string, touch?: boolean, width: number, height: number, scale: number }} options
   */
  constructor(context, options) {
    this.context = context;
    this.options = options;
    this.frames = [];
    this.captions = [];
    this.holds = [];
    /** Posições do cursor com a hora: a câmera da montagem acompanha o cursor. */
    this.track = [];
    this.pos = { x: options.width / 2, y: options.height / 2 };
    this.saving = [];
  }

  static async open(browser, options, contextOptions = {}) {
    const context = await browser.newContext({
      viewport: { width: options.width, height: options.height },
      deviceScaleFactor: options.scale,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      ...contextOptions,
    });
    await context.addInitScript(cursorScript(Boolean(options.touch)));
    const recorder = new Recorder(context, options);
    recorder.page = await context.newPage();
    return recorder;
  }

  async start() {
    await mkdir(this.options.dir, { recursive: true });
    this.cdp = await this.context.newCDPSession(this.page);
    let index = 0;
    this.cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      const file = path.join(this.options.dir, `${String(index++).padStart(6, "0")}.jpg`);
      this.frames.push({ file, t: metadata.timestamp });
      this.saving.push(writeFile(file, Buffer.from(data, "base64")));
      this.cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 90,
      maxWidth: this.options.width * this.options.scale,
      maxHeight: this.options.height * this.options.scale,
    });
    this.startedAt = Date.now() / 1000;
    await this.hold(0.6);
  }

  async stop() {
    this.caption(null);
    await this.hold(0.4);
    await this.cdp.send("Page.stopScreencast").catch(() => {});
    await Promise.all(this.saving);
    this.stoppedAt = Date.now() / 1000;
    await this.context.close();
    return {
      name: this.options.name,
      frames: this.frames,
      captions: this.captions,
      holds: this.holds,
      track: this.track,
      stoppedAt: this.stoppedAt,
      touch: Boolean(this.options.touch),
      size: { width: this.options.width * this.options.scale, height: this.options.height * this.options.scale, scale: this.options.scale },
    };
  }

  now() {
    return Date.now() / 1000;
  }

  /** Legenda que fica até a próxima (null tira a legenda). */
  caption(text) {
    const at = this.now();
    const open = this.captions.at(-1);
    if (open && open.end === undefined) open.end = at;
    if (text) this.captions.push({ text, start: at });
  }

  /** Pausa de leitura: esse trecho não é encurtado na montagem. */
  async hold(seconds) {
    const start = this.now();
    await sleep(seconds * 1000);
    this.holds.push([start, this.now()]);
  }

  async moveTo(x, y) {
    const from = { ...this.pos };
    const distance = Math.hypot(x - from.x, y - from.y);
    const duration = Math.min(900, 280 + distance * 0.7);
    const steps = Math.max(8, Math.round(duration / 16));
    for (let step = 1; step <= steps; step++) {
      const k = easeInOut(step / steps);
      const point = { x: from.x + (x - from.x) * k, y: from.y + (y - from.y) * k };
      await this.page.mouse.move(point.x, point.y);
      this.track.push({ t: this.now(), ...point });
      await sleep(duration / steps);
    }
    this.pos = { x, y };
  }

  /** Rola com calma até o elemento ficar no meio da tela, se ele não estiver todo à vista. */
  async reveal(locator) {
    await locator.waitFor({ state: "visible", timeout: 20_000 });
    const moved = await locator.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const visible = box.top >= 70 && box.bottom <= innerHeight - 70;
      if (visible) return false;
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    });
    if (moved) await sleep(800);
  }

  async point(locator) {
    await this.reveal(locator);
    const box = await locator.boundingBox();
    if (!box) throw new Error("elemento sem posição na tela");
    await this.moveTo(box.x + Math.min(box.width / 2, 60), box.y + box.height / 2);
    return box;
  }

  async click(locator, { pause = 350 } = {}) {
    await this.point(locator);
    await sleep(140);
    await this.page.mouse.down();
    await sleep(70);
    await this.page.mouse.up();
    await sleep(pause);
  }

  async type(locator, text, { delay = 45, clear = true } = {}) {
    await this.click(locator, { pause: 120 });
    if (clear) await locator.fill("");
    await locator.pressSequentially(text, { delay });
    await sleep(250);
  }

  /** Campo de data ou hora: aponta, clica e preenche de uma vez (digitar aos poucos confunde o campo). */
  async set(locator, value) {
    await this.click(locator, { pause: 150 });
    await locator.fill(value);
    await sleep(350);
  }

  async choose(locator, option) {
    await this.point(locator);
    await sleep(200);
    await locator.selectOption(option);
    await sleep(450);
  }

  async scrollBy(pixels) {
    await this.page.evaluate((amount) => window.scrollBy({ top: amount, behavior: "smooth" }), pixels);
    await sleep(900);
  }

  /** Assinatura com o dedo: um traço com cara de nome escrito à mão. */
  async sign(locator) {
    await this.reveal(locator);
    const box = await locator.boundingBox();
    if (!box) throw new Error("quadro de assinatura fora da tela");
    // Laçadas de letra cursiva (cicloide) com altura variando, e um risco por baixo no fim.
    const path = [];
    const left = box.x + box.width * 0.14;
    const width = box.width * 0.66;
    const base = box.y + box.height * 0.6;
    const loops = 7;
    for (let i = 0; i <= 140; i++) {
      const k = i / 140;
      const angle = k * loops * 2 * Math.PI;
      const height = box.height * (0.16 + 0.1 * Math.sin(k * 9.5) ** 2 + (k < 0.12 ? 0.12 : 0));
      path.push([left + width * k - Math.sin(angle) * box.width * 0.025, base - (1 - Math.cos(angle)) * height * 0.5 - k * box.height * 0.06]);
    }
    const flourish = [];
    for (let i = 0; i <= 30; i++) {
      const k = i / 30;
      flourish.push([box.x + box.width * (0.2 + 0.62 * k), box.y + box.height * (0.82 - 0.06 * Math.sin(k * Math.PI))]);
    }
    await this.moveTo(path[0][0], path[0][1]);
    await this.page.mouse.down();
    for (const [x, y] of path) {
      await this.page.mouse.move(x, y);
      await sleep(9);
    }
    await this.page.mouse.up();
    await sleep(120);
    await this.moveTo(flourish[0][0], flourish[0][1]);
    await this.page.mouse.down();
    for (const [x, y] of flourish) {
      await this.page.mouse.move(x, y);
      await sleep(14);
    }
    await this.page.mouse.up();
    this.pos = { x: flourish.at(-1)[0], y: flourish.at(-1)[1] };
    await sleep(400);
  }
}
