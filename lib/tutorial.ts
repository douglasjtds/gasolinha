import { PLANS, type Plan } from "@/lib/plans";

export type TutorialClipId = "vehicle" | "refuel" | "maintenance";
export type TutorialMode = "auto" | "review";
export type VisibleClip = { id: TutorialClipId; teaser: boolean };

export function getVisibleClips(input: {
  vehicleCount: number;
  refuelCount: number;
  maintenanceCount: number;
  plan: Plan;
  mode: TutorialMode;
}): VisibleClip[] {
  const { vehicleCount, refuelCount, maintenanceCount, plan, mode } = input;
  const review = mode === "review";
  const clips: VisibleClip[] = [];
  if (review || vehicleCount === 0) clips.push({ id: "vehicle", teaser: false });
  if (review || refuelCount === 0) clips.push({ id: "refuel", teaser: false });
  if (review || maintenanceCount === 0) {
    clips.push({
      id: "maintenance",
      teaser: PLANS[plan].maintenanceLimitPerVehicle === 0,
    });
  }
  return clips;
}

export const TUTORIAL_DISMISSED_PREFIX = "gasolinha:tutorial-dismissed:";

export function tutorialDismissedKey(userId: string): string {
  return `${TUTORIAL_DISMISSED_PREFIX}${userId}`;
}

// Fallback em memória: com localStorage indisponível (modo privado, bloqueio),
// a dispensa vale ao menos até recarregar, em vez de reabrir a cada montagem.
const dismissedInMemory = new Set<string>();

export type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): KeyValueStorage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function isTutorialDismissed(
  userId: string,
  storage: KeyValueStorage | null = defaultStorage(),
): boolean {
  if (dismissedInMemory.has(tutorialDismissedKey(userId))) return true;
  try {
    return storage?.getItem(tutorialDismissedKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function dismissTutorial(
  userId: string,
  storage: KeyValueStorage | null = defaultStorage(),
): void {
  dismissedInMemory.add(tutorialDismissedKey(userId));
  try {
    storage?.setItem(tutorialDismissedKey(userId), "1");
  } catch {
    // storage indisponível: o tutorial só reaparece na próxima visita
  }
}

export type TutorialMedia = { mp4: string; webm: string; poster: string };

function media(name: string): TutorialMedia {
  return {
    mp4: `/tutorial/${name}.mp4`,
    webm: `/tutorial/${name}.webm`,
    poster: `/tutorial/${name}-poster.jpg`,
  };
}

export const TUTORIAL_MEDIA: Record<TutorialClipId | "consumption", TutorialMedia> = {
  vehicle: media("veiculo"),
  refuel: media("abastecimento"),
  maintenance: media("manutencao"),
  consumption: media("consumo"),
};

export const TUTORIAL_COPY: Record<TutorialClipId, { title: string; body: string }> = {
  vehicle: {
    title: "Cadastre seu veículo",
    body: "Toque em Cadastrar veículo, informe modelo e combustível. Leva menos de um minuto.",
  },
  refuel: {
    title: "Registre cada abastecimento",
    body: "Hodômetro, litros e valor. A partir do 2º, o app calcula seu km/L sozinho.",
  },
  maintenance: {
    title: "Registre as manutenções",
    body: "Troca de óleo, pneus, revisões: anote tudo e receba lembretes.",
  },
};

export const MAINTENANCE_TEASER_COPY = {
  badge: "Planos pagos",
  title: "Manutenções do seu veículo",
  body: "Só nos planos pagos: registre as manutenções do seu veículo e receba lembretes de troca de óleo, pneus e revisões.",
};
