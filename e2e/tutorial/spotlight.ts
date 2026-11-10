import type { Locator, Page } from "@playwright/test";
import path from "node:path";

/**
 * Overlay de destaque dos clipes do tutorial.
 *
 * Injetado na página pelo script de gravação, nunca código do app. Um único
 * div posicionado sobre o alvo faz o "buraco": o box-shadow gigante escurece
 * todo o resto, e o contorno amarelo (secondary, #FBBC05) marca o alvo.
 * `pointer-events: none` em tudo, para o clique real atravessar.
 */

const OVERLAY_ID = "__tutorial-spotlight";
const TAP_ID = "__tutorial-tap";

/** Pausa antes e depois de cada destaque, para o ritmo ser legível. */
const PAUSA_MS = 700;
/** Duração do pulso do indicador de toque. */
const TAP_MS = 400;
/** Atraso entre teclas no slowFill. */
const DIGITACAO_MS = 90;
/** Folga em volta do alvo, para o contorno não colar no elemento. */
const FOLGA_PX = 6;

let snapshotSeq = 0;

export async function spotlight(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await page.waitForTimeout(PAUSA_MS);

  const box = await target.boundingBox();
  if (!box) throw new Error("spotlight: alvo sem boundingBox (invisível?)");

  await page.evaluate(
    ({ id, box, folga }) => {
      let el = document.getElementById(id);
      if (!el) {
        el = document.createElement("div");
        el.id = id;
        Object.assign(el.style, {
          position: "fixed",
          zIndex: "2147483646",
          pointerEvents: "none",
          borderRadius: "12px",
          border: "2px solid #FBBC05",
          boxShadow: "0 0 0 9999px rgba(0,0,0,.6)",
          transition: "all 250ms ease-out",
        });
        document.body.appendChild(el);
      }
      Object.assign(el.style, {
        top: `${box.y - folga}px`,
        left: `${box.x - folga}px`,
        width: `${box.width + folga * 2}px`,
        height: `${box.height + folga * 2}px`,
      });
    },
    { id: OVERLAY_ID, box, folga: FOLGA_PX }
  );

  await page.waitForTimeout(PAUSA_MS);

  // Conferência visual sem precisar do ffmpeg: com TUTORIAL_SNAPSHOTS=1, cada
  // destaque vira um PNG em e2e/tutorial/.raw (gitignored).
  if (process.env.TUTORIAL_SNAPSHOTS) {
    snapshotSeq += 1;
    await page.screenshot({
      path: path.join(__dirname, ".raw", `snapshot-${snapshotSeq}.png`),
    });
  }
}

export async function spotlightClick(page: Page, target: Locator): Promise<void> {
  await spotlight(page, target);

  const box = await target.boundingBox();
  if (box) {
    await page.evaluate(
      ({ id, x, y, ms }) => {
        const tap = document.createElement("div");
        tap.id = id;
        Object.assign(tap.style, {
          position: "fixed",
          zIndex: "2147483647",
          pointerEvents: "none",
          top: `${y - 8}px`,
          left: `${x - 8}px`,
          width: "16px",
          height: "16px",
          borderRadius: "9999px",
          background: "#fff",
          boxShadow: "0 0 0 2px rgba(0,0,0,.25)",
        });
        document.body.appendChild(tap);
        tap.animate(
          [
            { transform: "scale(1)", opacity: 1 },
            { transform: "scale(2.2)", opacity: 0.35 },
            { transform: "scale(1)", opacity: 0.9 },
          ],
          { duration: ms, easing: "ease-in-out" }
        );
      },
      { id: TAP_ID, x: box.x + box.width / 2, y: box.y + box.height / 2, ms: TAP_MS }
    );
    await page.waitForTimeout(TAP_MS);
  }

  await target.click();
  await page.waitForTimeout(PAUSA_MS);
  await clearSpotlight(page);
}

export async function clearSpotlight(page: Page): Promise<void> {
  try {
    await page.evaluate(
      (ids) => ids.forEach((id) => document.getElementById(id)?.remove()),
      [OVERLAY_ID, TAP_ID]
    );
  } catch {
    // O clique pode ter navegado: o overlay já foi junto com a página antiga.
  }
}

export async function slowFill(target: Locator, text: string): Promise<void> {
  await target.click();
  await target.pressSequentially(text, { delay: DIGITACAO_MS });
}
