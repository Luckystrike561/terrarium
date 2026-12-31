/**
 * Judges a trackpad swipe's burst of small wheel events, which must zoom one
 * step, not one per event. A burst that may have reached Godot with a whole
 * gesture gap between two events (a pause of the browser, of the check or a
 * long frame) is no burst, so Godot may rightly zoom once per gesture it saw.
 * Extra steps are then no proof of a bug: the view is wheeled back out and the
 * burst sent again, and a page too slow for every try is a warning. Every
 * other wrong view is a failure, however slow the burst.
 */

/** The Godot camera's WHEEL_GESTURE_GAP_MS. */
export const GODOT_WHEEL_GESTURE_GAP_MS = 150;
/** How many times a burst that may have reached Godot as two gestures is sent. */
const WHEEL_BURST_ATTEMPTS = 3;

/** The view the Godot office publishes. */
export interface OfficeView {
  zoom: number;
  offsetX: number;
  offsetY: number;
  frameWidth: number;
  frameHeight: number;
}

/** One burst as the page got it, and the view on either side of it. */
export interface WheelBurst {
  /** The widest gap between two wheel events. */
  wheelGapMs: number;
  /** The longest frame meanwhile. */
  frameMs: number;
  before: OfficeView;
  after: OfficeView;
}

export interface WheelBurstPage {
  /** Sends one burst. Rejects when the view never zooms. */
  sendBurst(): Promise<WheelBurst>;
  /** The view one step in from `view` must give. */
  zoomedIn(view: OfficeView): OfficeView;
  /** Rejects when the view stops short of `zoom`. */
  wheelOutTo(zoom: number): Promise<void>;
}

export interface WheelBurstVerdict {
  failures: string[];
  warnings: string[];
}

export function sameView(a: OfficeView, b: OfficeView): boolean {
  return (
    a.zoom === b.zoom &&
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY &&
    a.frameWidth === b.frameWidth &&
    a.frameHeight === b.frameHeight
  );
}

/** Godot stamps an event on the frame that handles it, so it may see two events up to a frame further apart than the page did. */
function isTooSlow({ wheelGapMs, frameMs }: WheelBurst): boolean {
  return wheelGapMs + frameMs >= GODOT_WHEEL_GESTURE_GAP_MS;
}

/** Whether the burst zoomed several steps, each to the view a step must give. */
function hasOnlyExtraSteps(
  { before, after }: WheelBurst,
  zoomedIn: WheelBurstPage['zoomedIn'],
): boolean {
  if (after.zoom <= before.zoom + 1) return false;
  let view = before;
  while (view.zoom < after.zoom) view = zoomedIn(view);
  return sameView(view, after);
}

function describeTimes({ wheelGapMs, frameMs }: WheelBurst): string {
  return `longest pause ${wheelGapMs} ms, longest frame ${frameMs} ms`;
}

function describeTries(bursts: WheelBurst[]): string {
  return bursts.map((burst, i) => `try ${i + 1}: ${describeTimes(burst)}`).join('; ');
}

/** Sends bursts to `page` until one can be judged, at most WHEEL_BURST_ATTEMPTS. `screen` names the page. */
export async function checkWheelBurst(
  screen: string,
  page: WheelBurstPage,
): Promise<WheelBurstVerdict> {
  const label = `${screen}: wheel burst`;
  const slowBursts: WheelBurst[] = [];
  try {
    while (slowBursts.length < WHEEL_BURST_ATTEMPTS) {
      const burst = await page.sendBurst();
      const expected = page.zoomedIn(burst.before);
      if (sameView(burst.after, expected)) return { failures: [], warnings: [] };
      if (!isTooSlow(burst) || !hasOnlyExtraSteps(burst, page.zoomedIn)) {
        return {
          failures: [
            `${label}: ${describeTimes(burst)}, from ${JSON.stringify(burst.before)} gave ${JSON.stringify(burst.after)}, expected one step to ${JSON.stringify(expected)}`,
          ],
          warnings: [],
        };
      }
      slowBursts.push(burst);
      if (slowBursts.length < WHEEL_BURST_ATTEMPTS) {
        console.log(`[godot:check] ${label} held up: ${describeTimes(burst)}, sent again`);
        await page.wheelOutTo(burst.before.zoom);
      }
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const earlier = slowBursts.length > 0 ? ` (after ${describeTries(slowBursts)})` : '';
    return { failures: [`${label}: ${reason}${earlier}`], warnings: [] };
  }
  return {
    failures: [],
    warnings: [
      `${label}: could not measure the zoom, every try was too slow to be one swipe (${describeTries(slowBursts)})`,
    ],
  };
}

/** The line that reports `warning`: an annotation on the run in GitHub Actions, plain text elsewhere. */
export function warningLine(warning: string, isGitHubActions: boolean): string {
  if (!isGitHubActions) return `[godot:check] WARN ${warning}`;
  const escaped = warning.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  return `::warning title=Godot wheel burst not measured::${escaped}`;
}
