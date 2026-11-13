// Codifica os clipes brutos do tutorial (e2e/tutorial/.raw/*.webm, gravados
// por e2e/tutorial/clips.recording.ts) nos arquivos servidos em
// public/tutorial: MP4 H.264, WebM VP9 e um poster .jpg por clipe.
//
// Uso: `pnpm tutorial:record` (grava e codifica) ou `node scripts/encode-tutorial.mjs`
// (só codifica, a partir dos brutos já gravados).

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW_DIR = path.join(ROOT, "e2e", "tutorial", ".raw");
const OUT_DIR = path.join(ROOT, "public", "tutorial");
const CLIPES = ["veiculo", "abastecimento", "manutencao", "consumo"];

/** Corta os primeiros quadros, em branco enquanto a página carrega. */
const INICIO_S = "0.5";
const LIMITE_KB = 500;

// A gravação é 375 px de largura; H.264 com yuv420p exige dimensões pares.
const ESCALA_PAR = "scale=trunc(iw/2)*2:trunc(ih/2)*2";

function exigir(bin) {
  const r = spawnSync(bin, ["-version"], { stdio: "ignore" });
  if (r.error || r.status !== 0) {
    console.error(
      `\n✖ ${bin} não encontrado no PATH.\n` +
        "  Instale com: brew install ffmpeg\n" +
        "  (os vídeos brutos continuam em e2e/tutorial/.raw; rode\n" +
        "  `node scripts/encode-tutorial.mjs` depois de instalar)\n"
    );
    process.exit(1);
  }
}

function ffmpeg(args) {
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

function duracao(arquivo) {
  const saida = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arquivo],
    { encoding: "utf8" }
  ).trim();
  const s = Number(saida);
  if (!Number.isFinite(s) || s <= 0) {
    throw new Error(`Duração inválida para ${arquivo}: "${saida}"`);
  }
  return s;
}

function relatar(arquivo) {
  const kb = fs.statSync(arquivo).size / 1024;
  const aviso = kb > LIMITE_KB ? `  ⚠ acima de ${LIMITE_KB} KB` : "";
  console.log(`  ${path.relative(ROOT, arquivo).padEnd(40)} ${kb.toFixed(0).padStart(5)} KB${aviso}`);
}

exigir("ffmpeg");
exigir("ffprobe");

const faltando = CLIPES.filter((c) => !fs.existsSync(path.join(RAW_DIR, `${c}.webm`)));
if (faltando.length > 0) {
  console.error(
    `\n✖ Vídeos brutos ausentes em e2e/tutorial/.raw: ${faltando.join(", ")}\n` +
      "  Grave antes com: pnpm exec playwright test -c playwright.tutorial.config.ts\n"
  );
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const clipe of CLIPES) {
  const bruto = path.join(RAW_DIR, `${clipe}.webm`);
  const mp4 = path.join(OUT_DIR, `${clipe}.mp4`);
  const webm = path.join(OUT_DIR, `${clipe}.webm`);
  const poster = path.join(OUT_DIR, `${clipe}-poster.jpg`);

  console.log(`\n${clipe}`);

  // Instante em que a tela inicial ficou pronta, gravado pelo roteiro em
  // <clipe>.json. Sem ele (bruto antigo), corta um início fixo.
  const marca = path.join(RAW_DIR, `${clipe}.json`);
  const inicio = fs.existsSync(marca)
    ? String(JSON.parse(fs.readFileSync(marca, "utf8")).inicioS)
    : INICIO_S;

  ffmpeg([
    "-ss", inicio, "-i", bruto,
    "-vf", ESCALA_PAR,
    "-c:v", "libx264", "-crf", "30", "-preset", "slow",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
    mp4,
  ]);

  ffmpeg([
    "-ss", inicio, "-i", bruto,
    "-vf", ESCALA_PAR,
    "-c:v", "libvpx-vp9", "-crf", "40", "-b:v", "0", "-an",
    webm,
  ]);

  // Poster perto do fim: o resultado da ação na tela (o meio pode cair num
  // carregamento entre páginas). Lido do MP4, não do bruto: o webm do
  // Playwright nem sempre traz a duração no cabeçalho.
  const quadro = Math.max(0, duracao(mp4) - 0.5).toFixed(2);
  ffmpeg(["-ss", quadro, "-i", mp4, "-frames:v", "1", "-q:v", "4", poster]);

  relatar(mp4);
  relatar(webm);
  relatar(poster);
}

console.log("\n✔ Clipes do tutorial gerados em public/tutorial\n");
