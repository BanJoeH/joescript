const CELEBRATION_COLORS = [
  "#ff6b6b",
  "#ffd93d",
  "#6bcb77",
  "#4d96ff",
  "#c77dff",
  "#ff8fab",
  "#ffffff",
];

export function shouldCelebrateSortedComplete(
  previousRemaining: number | null,
  remainingCount: number,
  ready: boolean,
): boolean {
  if (!ready) return false;
  if (previousRemaining === null) return false;
  return previousRemaining > 0 && remainingCount === 0;
}

export type CelebrationSeason = "winter" | "valentine" | "halloween";

/** Seasonal confetti: snow over Christmas and New Year, hearts for Valentine's, Halloween pumpkins. */
export function celebrationSeason(date: Date): CelebrationSeason | null {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (month === 12 || (month === 1 && day <= 6)) return "winter";
  if (month === 2 && day >= 7 && day <= 14) return "valentine";
  if (month === 10 && day >= 24) return "halloween";
  return null;
}

const SEASONS: Record<CelebrationSeason, { emoji: string[]; colors: string[] }> = {
  winter: { emoji: ["\u2744\ufe0f"], colors: ["#ffffff", "#dbeafe", "#93c5fd", "#bfdbfe"] },
  valentine: {
    emoji: ["\u2764\ufe0f", "\ud83d\udc95"],
    colors: ["#ff6b6b", "#ff8fab", "#ffc2d1", "#ffffff"],
  },
  halloween: {
    emoji: ["\ud83c\udf83", "\ud83d\udc7b"],
    colors: ["#ff8c1a", "#c77dff", "#6bcb77", "#ffffff"],
  },
};

type Confetti = typeof import("canvas-confetti");
type ConfettiShape = ReturnType<Confetti["shapeFromText"]>;

const shapeCache = new Map<string, ConfettiShape[] | null>();

/**
 * The season's emoji as confetti shapes, drawn once and reused. Each draw makes
 * offscreen canvases, so doing it on every tick piles them up; null where the
 * browser can't draw them (no OffscreenCanvas, or it throws).
 */
function seasonalShapes(
  confetti: Confetti,
  season: CelebrationSeason,
  scalar: number,
): ConfettiShape[] | null {
  const key = `${season}:${scalar}`;
  if (shapeCache.has(key)) return shapeCache.get(key) ?? null;
  let shapes: ConfettiShape[] | null = null;
  if (typeof OffscreenCanvas === "function") {
    try {
      shapes = SEASONS[season].emoji.map((text) => confetti.shapeFromText({ text, scalar }));
    } catch {
      shapes = null;
    }
  }
  shapeCache.set(key, shapes);
  return shapes;
}

/** Confetti is decoration: never let it break the page. */
async function safely(fire: () => Promise<void>): Promise<void> {
  try {
    await fire();
  } catch {
    // No confetti this time.
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Firework-like confetti bursts when the sorted shopping list hits zero remaining. */
export function celebrateSortedComplete(now = new Date()): Promise<void> {
  return safely(() => fireSortedComplete(now));
}

async function fireSortedComplete(now: Date): Promise<void> {
  if (typeof window === "undefined") return;
  if (prefersReducedMotion()) return;

  const confetti = (await import("canvas-confetti")).default;
  const season = celebrationSeason(now);
  const theme = season ? SEASONS[season] : null;
  const shapes = season ? seasonalShapes(confetti, season, 2) : null;
  const defaults = {
    zIndex: 100,
    colors: theme?.colors ?? CELEBRATION_COLORS,
    disableForReducedMotion: true,
  };

  confetti({
    ...defaults,
    particleCount: 55,
    angle: 60,
    spread: 55,
    origin: { x: 0, y: 0.7 },
    startVelocity: 45,
  });
  confetti({
    ...defaults,
    particleCount: 55,
    angle: 120,
    spread: 55,
    origin: { x: 1, y: 0.7 },
    startVelocity: 45,
  });
  if (shapes) {
    // The seasonal shapes drift down from the middle, a little bigger and slower.
    confetti({
      ...defaults,
      particleCount: 30,
      spread: 100,
      origin: { x: 0.5, y: 0.5 },
      startVelocity: 30,
      gravity: 0.6,
      scalar: 2,
      flat: true,
      shapes,
    });
  } else {
    confetti({
      ...defaults,
      particleCount: 40,
      spread: 90,
      origin: { x: 0.5, y: 0.55 },
      startVelocity: 35,
    });
  }
}

/** A few of the season's emoji (snowflakes, hearts, pumpkins), drifting a little. */
function seasonalSprinkle(
  confetti: Confetti,
  origin: { x: number; y: number },
  count: number,
  now: Date,
) {
  const season = celebrationSeason(now);
  if (!season) return;
  const shapes = seasonalShapes(confetti, season, 1.1);
  if (!shapes) return;
  confetti({
    zIndex: 100,
    disableForReducedMotion: true,
    particleCount: count,
    spread: 360,
    startVelocity: 10,
    gravity: 0.5,
    decay: 0.9,
    ticks: 70,
    scalar: 1.1,
    flat: true,
    shapes,
    origin,
  });
}

/**
 * A small burst in an aisle's colour when its last item is ticked, from where the
 * tick was. `origin` is in viewport pixels.
 */
export function celebrateAisleCleared(
  colour: string,
  origin: { x: number; y: number },
  now = new Date(),
): Promise<void> {
  return safely(() => fireAisleCleared(colour, origin, now));
}

async function fireAisleCleared(
  colour: string,
  origin: { x: number; y: number },
  now: Date,
): Promise<void> {
  if (typeof window === "undefined") return;
  if (prefersReducedMotion()) return;

  const confetti = (await import("canvas-confetti")).default;
  const at = { x: origin.x / window.innerWidth, y: origin.y / window.innerHeight };
  const season = celebrationSeason(now);
  confetti({
    zIndex: 100,
    disableForReducedMotion: true,
    colors: season
      ? [colour, colour, ...SEASONS[season].colors.slice(0, 2)]
      : [colour, colour, "#f2b544", "#ffffff"],
    particleCount: 24,
    spread: 70,
    startVelocity: 22,
    gravity: 1.1,
    ticks: 120,
    scalar: 0.8,
    origin: at,
  });
  seasonalSprinkle(confetti, at, 4, now);
}

/**
 * A tiny puff from a tick circle, in the season's colours (saffron otherwise).
 * Colours only: no emoji on every tick. `origin` is in viewport pixels.
 */
export function celebrateTick(origin: { x: number; y: number }, now = new Date()): Promise<void> {
  return safely(() => fireTick(origin, now));
}

async function fireTick(origin: { x: number; y: number }, now: Date): Promise<void> {
  if (typeof window === "undefined") return;
  if (prefersReducedMotion()) return;

  const confetti = (await import("canvas-confetti")).default;
  const at = { x: origin.x / window.innerWidth, y: origin.y / window.innerHeight };
  const season = celebrationSeason(now);
  confetti({
    zIndex: 100,
    disableForReducedMotion: true,
    colors: season
      ? ["#f2b544", ...SEASONS[season].colors]
      : ["#f2b544", "#f2b544", "#ffd93d", "#ffffff"],
    particleCount: 16,
    spread: 360,
    startVelocity: 13,
    gravity: 0.8,
    decay: 0.86,
    ticks: 55,
    scalar: 0.6,
    origin: at,
  });
}
