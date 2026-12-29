// Montagem do passo a passo: quadros gravados → trechos de vídeo com legenda → vídeo único com
// cartelas de capítulo. Usa o ffmpeg do PATH ou o da variável FFMPEG.
import { spawn } from "node:child_process";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FPS = 30;
const WIDTH = 1920;
const HEIGHT = 1080;
/** Espera de carregamento (tela parada fora de uma pausa de leitura) vira no máximo isto. */
const MAX_IDLE = 0.6;
const CARD_SECONDS = 2;
const PHONE_BOX = { x: 1180, y: 50, height: 980 };
/**
 * Largura do menu lateral (em pixels da página). A câmera aproxima até a área de trabalho ocupar a
 * largura inteira do vídeo: o texto fica legível num player pequeno e nada é cortado dos lados.
 */
const SIDEBAR = 240;

/**
 * Câmera que acompanha o cursor: só anda quando ele sai do miolo do quadro e anda suave, sem
 * pulo. Devolve os comandos (sendcmd) que movem o recorte, quadro a quadro.
 */
export function cameraCommands(take, videoToReal, total) {
  const { width, height, scale } = take.size;
  const cropWidth = width - SIDEBAR * scale;
  const cropHeight = Math.round((cropWidth * HEIGHT) / WIDTH / 2) * 2;
  const deadX = cropWidth * 0.22;
  const deadY = cropHeight * 0.2;
  const track = take.track;
  const cursorAt = (real) => {
    if (!track.length || real <= track[0].t) return { x: width / 2, y: height / 2 };
    let index = 0;
    while (index < track.length - 1 && track[index + 1].t <= real) index++;
    return { x: track[index].x * scale, y: track[index].y * scale };
  };
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  let goal = { x: width / 2, y: height / 2 };
  let camera = { ...goal };
  const lines = [];
  let last = null;
  const position = () => ({
    x: Math.round(clamp(camera.x - cropWidth / 2, width - cropWidth, width - cropWidth)),
    y: Math.round(clamp(camera.y - cropHeight / 2, 0, height - cropHeight)),
  });
  const first = position();
  for (let frame = 0; frame * (1 / FPS) <= total; frame++) {
    const time = frame / FPS;
    const cursor = cursorAt(videoToReal(time));
    if (cursor.x - goal.x > deadX) goal.x = cursor.x - deadX;
    if (goal.x - cursor.x > deadX) goal.x = cursor.x + deadX;
    if (cursor.y - goal.y > deadY) goal.y = cursor.y - deadY;
    if (goal.y - cursor.y > deadY) goal.y = cursor.y + deadY;
    camera = { x: camera.x + (goal.x - camera.x) * 0.08, y: camera.y + (goal.y - camera.y) * 0.08 };
    const now = position();
    if (!last || now.x !== last.x || now.y !== last.y) {
      lines.push(`${time.toFixed(3)} crop@cam x ${now.x}, crop@cam y ${now.y};`);
      last = now;
    }
  }
  return { cropWidth, cropHeight, first, script: lines.join("\n") };
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg saiu com ${code}`))));
  });
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Linha do tempo de uma cena: duração de cada quadro, com as esperas encurtadas. */
export function timeline(take) {
  const frames = take.frames;
  const inHold = (a, b) => take.holds.some(([start, end]) => a < end && b > start);
  const durations = frames.map((frame, index) => {
    const next = frames[index + 1]?.t ?? take.stoppedAt;
    const real = Math.max(next - frame.t, 1 / FPS);
    return real > MAX_IDLE && !inHold(frame.t, next) ? MAX_IDLE : real;
  });
  const realToVideo = (real) => {
    let video = 0;
    for (let index = 0; index < frames.length; index++) {
      const start = frames[index].t;
      const end = frames[index + 1]?.t ?? take.stoppedAt;
      if (real <= start) return video;
      if (real < end) return video + ((real - start) / (end - start)) * durations[index];
      video += durations[index];
    }
    return video;
  };
  const total = durations.reduce((sum, value) => sum + value, 0);
  const videoToReal = (video) => {
    let clock = 0;
    for (let index = 0; index < frames.length; index++) {
      const end = frames[index + 1]?.t ?? take.stoppedAt;
      if (video < clock + durations[index]) return frames[index].t + ((video - clock) / durations[index]) * (end - frames[index].t);
      clock += durations[index];
    }
    return take.stoppedAt;
  };
  return { durations, realToVideo, videoToReal, total };
}

async function renderFrame(page, html, file, transparent, clip, color = "#17222f") {
  await page.evaluate(
    ([markup, clear, background]) => {
      document.body.innerHTML = markup;
      document.body.style.cssText = `margin:0;width:1920px;height:1080px;overflow:hidden;position:relative;background:${clear ? "transparent" : background}`;
      document.documentElement.style.background = clear ? "transparent" : background;
    },
    [html, transparent, color],
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: transparent, clip });
}

const BRAND = `<svg viewBox="0 0 100 100" width="96" height="96"><rect width="100" height="100" rx="22" fill="#f0b429"/><path d="M22 28h14l26 32V36h-9l16-20 16 20h-9v44H62L36 48v28H22z" fill="#17222f"/></svg>`;
const FONT = "font-family: var(--font-sans), system-ui, sans-serif;";
const HEADING = "font-family: var(--font-archivo), var(--font-sans), system-ui, sans-serif;";

function cardHtml({ kicker, title, subtitle }) {
  return `<div style="${FONT}position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;color:#f4f6f8;text-align:center;
      background:radial-gradient(ellipse 60% 55% at 50% 0%, rgba(240,180,41,.22), transparent), #17222f">
    ${BRAND}
    ${kicker ? `<p style="margin:0;font-size:34px;font-weight:600;color:#f0b429;letter-spacing:.02em">${escapeHtml(kicker)}</p>` : ""}
    <h1 style="${HEADING}margin:0;max-width:1500px;font-size:92px;line-height:1.05;font-weight:800;letter-spacing:-.02em">${escapeHtml(title)}</h1>
    ${subtitle ? `<p style="margin:0;font-size:38px;color:rgba(244,246,248,.78)">${escapeHtml(subtitle)}</p>` : ""}
  </div>`;
}

function captionHtml(text, touch, step) {
  if (touch) {
    return `<div style="${FONT}position:absolute;left:150px;top:0;bottom:0;width:900px;display:flex;flex-direction:column;justify-content:center;gap:22px;color:#f4f6f8">
      <p style="margin:0;font-size:32px;font-weight:600;color:#f0b429">${escapeHtml(step)}</p>
      <p style="${HEADING}margin:0;font-size:66px;line-height:1.12;font-weight:800;letter-spacing:-.01em">${escapeHtml(text)}</p>
    </div>`;
  }
  return `<div style="${FONT}position:absolute;left:0;right:0;bottom:56px;display:flex;justify-content:center">
    <p style="margin:0;max-width:1500px;padding:22px 40px;border-radius:22px;background:rgba(23,34,47,.94);color:#fff;font-size:40px;line-height:1.25;font-weight:600;
      box-shadow:0 12px 40px rgba(0,0,0,.35);border-left:10px solid #f0b429;text-align:center">${escapeHtml(text)}</p>
  </div>`;
}

function phoneBackgroundHtml() {
  const screenWidth = Math.round((PHONE_BOX.height * 780) / 1688);
  return `<div style="position:absolute;inset:0;background:radial-gradient(ellipse 50% 70% at 72% 50%, rgba(240,180,41,.16), transparent), #17222f">
    <div style="position:absolute;left:${PHONE_BOX.x - 14}px;top:${PHONE_BOX.y - 14}px;width:${screenWidth + 28}px;height:${PHONE_BOX.height + 28}px;border-radius:64px;background:#0b1118;box-shadow:0 40px 90px rgba(0,0,0,.55), inset 0 0 0 2px #2a3644"></div>
  </div>`;
}

async function encodeTake({ take, step, captions, workDir, page }) {
  const { durations, realToVideo, videoToReal, total } = timeline(take);
  const list = take.frames.map((frame, index) => `file '${frame.file}'\nduration ${durations[index].toFixed(4)}`).join("\n");
  const listFile = path.join(workDir, `${take.name}.txt`);
  await writeFile(listFile, `${list}\nfile '${take.frames.at(-1).file}'\n`);

  const inputs = ["-f", "concat", "-safe", "0", "-i", listFile];
  const filters = [];
  let current;
  if (take.touch) {
    const background = path.join(workDir, "fundo-celular.png");
    await renderFrame(page, phoneBackgroundHtml(), background, false);
    const screenWidth = Math.round((PHONE_BOX.height * 780) / 1688);
    // Cantos arredondados da tela do celular: máscara pronta, bem mais rápida que calcular por pixel.
    const mask = path.join(workDir, "mascara-celular.png");
    await renderFrame(page, `<div style="position:absolute;left:0;top:0;width:${screenWidth}px;height:${PHONE_BOX.height}px;border-radius:50px;background:#fff"></div>`, mask, false, { x: 0, y: 0, width: screenWidth, height: PHONE_BOX.height }, "#000");
    inputs.push("-loop", "1", "-i", background, "-loop", "1", "-i", mask);
    filters.push(`[0:v]fps=${FPS},scale=${screenWidth}:${PHONE_BOX.height}:flags=lanczos[phone]`);
    filters.push(`[2:v]format=gray,scale=${screenWidth}:${PHONE_BOX.height}[mask]`);
    filters.push(`[phone][mask]alphamerge[screen]`);
    filters.push(`[1:v][screen]overlay=${PHONE_BOX.x}:${PHONE_BOX.y}:shortest=1[base]`);
  } else {
    const camera = cameraCommands(take, videoToReal, total);
    const commands = path.join(workDir, `${take.name}-camera.txt`);
    await writeFile(commands, camera.script);
    filters.push(
      `[0:v]fps=${FPS},scale=${take.size.width}:${take.size.height}:flags=lanczos,sendcmd=f='${commands}',crop@cam=w=${camera.cropWidth}:h=${camera.cropHeight}:x=${camera.first.x}:y=${camera.first.y},scale=${WIDTH}:${HEIGHT}:flags=lanczos[base]`,
    );
  }
  current = "base";
  for (const [index, caption] of take.captions.entries()) {
    const file = path.join(workDir, `${take.name}-legenda-${index}.png`);
    await renderFrame(page, captionHtml(caption.text, take.touch, step), file, true);
    inputs.push("-loop", "1", "-i", file);
    const start = realToVideo(caption.start);
    const end = realToVideo(caption.end ?? take.stoppedAt);
    captions.push({ text: caption.text, start, end });
    const label = `c${index}`;
    filters.push(`[${current}][${inputs.filter((value) => value === "-i").length - 1}:v]overlay=0:0:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'[${label}]`);
    current = label;
  }
  filters.push(`[${current}]fade=t=in:st=0:d=0.25,fade=t=out:st=${Math.max(total - 0.25, 0).toFixed(3)}:d=0.25,format=yuv420p[out]`);
  const output = path.join(workDir, `${take.name}.mp4`);
  await run([...inputs, "-filter_complex", filters.join(";"), "-map", "[out]", "-t", total.toFixed(3), "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", output]);
  return { file: output, duration: total };
}

async function encodeCard({ html, name, seconds, workDir, page }) {
  const image = path.join(workDir, `${name}.png`);
  await renderFrame(page, html, image, false);
  const output = path.join(workDir, `${name}.mp4`);
  await run(["-loop", "1", "-i", image, "-t", String(seconds), "-vf", `fps=${FPS},fade=t=in:st=0:d=0.3,fade=t=out:st=${seconds - 0.3}:d=0.3,format=yuv420p`, "-c:v", "libx264", "-preset", "medium", "-crf", "18", output]);
  return { file: output, duration: seconds, image };
}

export async function assemble({ browser, baseURL, takes, chapters, version, workDir }) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  // A página de login carrega as fontes do sistema: as cartelas usam as mesmas.
  await page.goto(`${baseURL}/login`, { waitUntil: "networkidle" });
  // Depois de a página terminar de montar: senão ela redesenha o login por cima da cartela.
  await page.waitForTimeout(1500);
  const parts = [];
  const chapterStarts = [];
  let clock = 0;
  const push = (part) => {
    parts.push(part);
    clock += part.duration;
  };

  const intro = await encodeCard({ html: cardHtml({ kicker: "Passo a passo", title: "Do orçamento ao dinheiro no caixa", subtitle: "Um serviço inteiro, nas telas de verdade do sistema" }), name: "abertura", seconds: 3, workDir, page });
  push(intro);
  const captions = [];
  for (const [index, take] of takes.entries()) {
    const chapter = chapters[index];
    const step = `Passo ${index + 1} de ${chapters.length}`;
    chapterStarts.push({ ...chapter, start: Number(clock.toFixed(2)) });
    push(await encodeCard({ html: cardHtml({ kicker: step, title: chapter.title }), name: `cartela-${index + 1}`, seconds: CARD_SECONDS, workDir, page }));
    const offset = clock;
    const sceneCaptions = [];
    push(await encodeTake({ take, step, captions: sceneCaptions, workDir, page }));
    for (const caption of sceneCaptions) captions.push({ ...caption, start: caption.start + offset, end: caption.end + offset });
  }
  push(await encodeCard({ html: cardHtml({ title: "Pronto: do orçamento ao caixa", subtitle: "Tudo isso no computador e no celular, sem instalar nada" }), name: "fechamento", seconds: 3.5, workDir, page }));
  await page.close();

  const publicDir = path.join("public", "passo-a-passo", version);
  await rm(publicDir, { recursive: true, force: true });
  await mkdir(publicDir, { recursive: true });
  const concatFile = path.join(workDir, "partes.txt");
  await writeFile(concatFile, parts.map((part) => `file '${part.file}'`).join("\n"));
  const video = path.join(publicDir, "passo-a-passo.mp4");
  await run(["-f", "concat", "-safe", "0", "-i", concatFile, "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", video]);
  await run(["-i", intro.image, "-q:v", "4", path.join(publicDir, "capa.jpg")]);

  const vtt = ["WEBVTT", ""];
  const stamp = (seconds) => new Date(seconds * 1000).toISOString().slice(11, 23);
  for (const caption of captions) vtt.push(`${stamp(caption.start)} --> ${stamp(caption.end)}`, caption.text, "");
  await writeFile(path.join(publicDir, "legendas.vtt"), vtt.join("\n"));

  const manifest = {
    version,
    src: `/passo-a-passo/${version}/passo-a-passo.mp4`,
    poster: `/passo-a-passo/${version}/capa.jpg`,
    captions: `/passo-a-passo/${version}/legendas.vtt`,
    duration: Number(clock.toFixed(2)),
    chapters: chapterStarts,
  };
  await writeFile(path.join("src", "features", "walkthrough", "video.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const size = (await stat(video)).size / 1e6;
  console.log(`Vídeo: ${video} (${clock.toFixed(1)} s, ${size.toFixed(1)} MB)`);
  return manifest;
}

export async function listFrames(dir) {
  return (await readdir(dir)).filter((name) => name.endsWith(".jpg")).sort();
}
