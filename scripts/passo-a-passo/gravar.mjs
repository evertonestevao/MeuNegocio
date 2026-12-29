// Passo a passo em vídeo: do cliente cadastrado ao dinheiro no caixa, gravado no sistema de verdade.
//
// Uso (Supabase local no ar e build feito):
//   FFMPEG=/caminho/do/ffmpeg node scripts/passo-a-passo/gravar.mjs v2
//
// Cria uma empresa fictícia nova no banco LOCAL, grava as cenas e monta o vídeo em
// public/passo-a-passo/<versão>/, com os capítulos em src/features/walkthrough/video.json.
// Suba a versão a cada gravação e apague a pasta anterior (ver CLAUDE.md).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { CHAPTERS, scenes } from "./cenas.mjs";
import { assemble } from "./montagem.mjs";
import { prepare } from "./preparar.mjs";
import { startServer } from "./servidor.mjs";

const version = process.argv[2];
if (!/^v\d+$/.test(version ?? "")) {
  console.error("Informe a versão: node scripts/passo-a-passo/gravar.mjs v2");
  process.exit(1);
}
const onlyRecord = process.argv.includes("--sem-montar");
// --montar=<pasta>: só monta de novo uma gravação já feita (a pasta que a gravação informou).
const reassemble = process.argv.find((arg) => arg.startsWith("--montar="))?.slice("--montar=".length);

const workDir = reassemble ?? (await mkdtemp(path.join(os.tmpdir(), "passo-a-passo-")));
const server = await startServer();
const browser = await chromium.launch();
try {
  if (reassemble) {
    const takes = JSON.parse(await readFile(path.join(workDir, "takes.json"), "utf8"));
    await assemble({ browser, baseURL: server.baseURL, takes, chapters: CHAPTERS, version, workDir });
    process.exit(0);
  }
  console.log("Preparando a empresa fictícia…");
  const { ownerState, technicianState } = await prepare(browser, server.baseURL);
  const photo = path.join(workDir, "foto.png");
  const art = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  await art.setContent(photoArt());
  await art.screenshot({ path: photo });
  await art.close();

  const takes = [];
  for (const scene of scenes({ browser, baseURL: server.baseURL, ownerState, technicianState, workDir, photo })) {
    console.log(`Gravando: ${scene.name}`);
    takes.push(await scene());
  }
  await writeFile(path.join(workDir, "takes.json"), JSON.stringify(takes));
  if (onlyRecord) {
    console.log(`Gravação em ${workDir} (sem montar).`);
  } else {
    await assemble({ browser, baseURL: server.baseURL, takes, chapters: CHAPTERS, version, workDir });
    await rm(workDir, { recursive: true, force: true });
  }
} catch (error) {
  console.error(error);
  for (const [index, page] of (globalThis.__ppDebugPages ?? []).entries()) {
    await page.screenshot({ path: path.join(workDir, `erro-${index}.png`) }).catch(() => {});
  }
  console.error(`Arquivos da gravação em ${workDir}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.stop();
}

/** Foto de exemplo para a ordem de serviço: um desenho, para não usar foto de ninguém. */
function photoArt() {
  return `<html><body style="margin:0;width:900px;height:1200px;background:linear-gradient(#e9e4da,#d8d1c4);position:relative;font-family:sans-serif">
    ${[0, 1, 2]
      .map(
        (i) => `<div style="position:absolute;left:${110}px;top:${140 + i * 340}px;width:680px;height:190px;border-radius:26px;background:linear-gradient(#ffffff,#eef1f4);box-shadow:0 18px 30px rgba(0,0,0,.18)">
        <div style="position:absolute;left:40px;right:40px;bottom:38px;height:14px;border-radius:7px;background:#cfd6de"></div>
        <div style="position:absolute;left:40px;right:40px;bottom:64px;height:6px;border-radius:3px;background:#dde3e9"></div>
        <div style="position:absolute;right:46px;top:34px;width:12px;height:12px;border-radius:6px;background:#38c172"></div></div>`,
      )
      .join("")}
  </body></html>`;
}
