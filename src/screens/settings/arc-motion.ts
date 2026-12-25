import {
  type Drag,
  type Grip,
  type Night,
  type SleepView,
  arcClock,
  arcMinuteAt,
  arcShare,
  dragTo,
  heldNight,
} from "#app/derive/settings.ts";
import { arcPath, arcPoint } from "#app/ui/curve.ts";
import type { Settings } from "#shared/settings.ts";

const SETTLE_MS = 200;
const easeOut = (share: number) => 1 - (1 - share) ** 5;

export type Finger = {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
};

/** What the finger holds: one end, or the whole night, which moves as the wake handle does. */
export type Hold = Grip | "night";

type Held = {
  readonly hold: Hold;
  readonly drag: Drag;
  readonly pointerId: number;
  readonly box: DOMRect;
  /** Distance between finger and handle when it was picked up. */
  readonly offset: number;
  /** The night it was picked up from. */
  readonly night: Night;
  minute: number;
};

type Centre = Readonly<Record<"label" | "time" | "reason" | "bed" | "wake", string>>;

function minuteUnder({ clientX, clientY }: Finger, box: DOMRect): number {
  const scale = 342 / box.width;
  return arcMinuteAt((clientX - box.left) * scale, (clientY - box.top) * scale);
}

function paintBand(arc: HTMLElement, name: string, from: number, to: number): void {
  arc.querySelector(`.arc-${name}`)?.setAttribute("d", arcPath(arcShare(from), arcShare(to)));
}

function paintHandle(arc: HTMLElement, name: string, minute: number): void {
  const [x, y] = arcPoint(arcShare(minute)).map((at) => `${(at / 342) * 100}cqw`);
  const handle = arc.querySelector<HTMLElement>(`.sleep-grip.${name}`);
  if (handle) handle.style.transform = `translate(${x}, ${y})`;
}

function paintCentre(arc: HTMLElement, centre: Centre): void {
  for (const [name, text] of Object.entries(centre)) {
    const line = arc.querySelector(`.centre-${name}`);
    if (line && line.textContent !== text) line.textContent = text;
  }
}

function centreOf(view: SleepView, held: Held | null): Centre {
  const waking = { label: "Dậy lúc", reason: view.reason, bed: "", wake: "" };
  if (!held) return { ...waking, time: view.wakeTime };
  const { step } = dragTo(held.drag, held.minute);
  const time = arcClock(step);
  if (held.hold === "bed") return { ...waking, label: "Ngủ lúc", time, reason: "" };
  if (held.hold === "wake") return { ...waking, time };
  const { bed } = heldNight(held.night, held.drag.grip, step);
  return { ...waking, time, bed: `Ngủ ${arcClock(bed)}`, wake: `Dậy ${time}` };
}

const isSame = (a: Night, b: Night) => a.bed === b.bed && a.wake === b.wake;

/** An event that comes or goes changes what the arc is made of, which no glide can show. */
const canGlide = (from: Night, to: Night) => (from.event === null) === (to.event === null);

/** Draws the parts of the arc that move. React leaves them alone, so a drag costs no render. */
export class ArcMotion {
  #arc: HTMLElement | null = null;
  #view: SleepView | null = null;
  #held: Held | null = null;
  /** Set from the moment a handle is picked up until it has come to rest, and during a glide. */
  #moving: Night | null = null;
  /** Where the current glide ends. */
  #goal: Night | null = null;
  #frame = 0;

  show(arc: HTMLElement | null, view: SleepView): void {
    const from = this.#moving ?? this.#view?.night;
    this.#arc = arc;
    this.#view = view;
    const isElsewhere = from !== undefined && !isSame(this.#goal ?? from, view.night);
    if (isElsewhere && !this.#held && canGlide(from, view.night)) this.#glide(from, view.night);
    else this.#draw();
  }

  pickUp(finger: Finger, drag: Drag, hold: Hold): boolean {
    if (this.#held || !this.#arc || !this.#view) return false;
    this.stop();
    const box = this.#arc.getBoundingClientRect();
    const night = this.#moving ?? this.#view.night;
    const minute = night[drag.grip];
    const offset = minute - minuteUnder(finger, box);
    this.#held = { hold, drag, pointerId: finger.pointerId, box, offset, night, minute };
    this.#draw();
    return true;
  }

  follow(finger: Finger): void {
    if (!this.#take(finger) || this.#frame !== 0) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#draw();
    });
  }

  /** The setting to save, or null when it stays as it was at the start of the drag. */
  letGo(finger: Finger): Partial<Settings> | null {
    const held = this.#take(finger);
    if (!held) return null;
    const { step, change } = dragTo(held.drag, held.minute);
    this.#settle(held, step);
    return change[held.drag.key] === held.drag.value ? null : change;
  }

  cancel({ pointerId }: Finger): void {
    const held = this.#held;
    if (held?.pointerId !== pointerId || !this.#view) return;
    this.#settle(held, this.#view.night[held.drag.grip]);
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  #take(finger: Finger): Held | null {
    const held = this.#held;
    if (held?.pointerId !== finger.pointerId) return null;
    held.minute = dragTo(held.drag, minuteUnder(finger, held.box) + held.offset).minute;
    this.#moving = heldNight(held.night, held.drag.grip, held.minute);
    return held;
  }

  #settle({ drag, night, minute }: Held, to: number): void {
    this.#held = null;
    this.#glide(heldNight(night, drag.grip, minute), heldNight(night, drag.grip, to));
  }

  #glide(from: Night, to: Night): void {
    this.stop();
    this.#moving = from;
    this.#goal = to;
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: number | null = null;
    const move = (now: number) => {
      start ??= now;
      const share = isStill ? 1 : Math.min(1, (now - start) / SETTLE_MS);
      const between = (a: number, b: number) => a + (b - a) * easeOut(share);
      this.#moving =
        share < 1
          ? { ...to, bed: between(from.bed, to.bed), wake: between(from.wake, to.wake) }
          : null;
      if (share === 1) this.#goal = null;
      this.#frame = share < 1 ? requestAnimationFrame(move) : 0;
      this.#draw();
    };
    this.#frame = requestAnimationFrame(move);
    this.#draw();
  }

  #draw(): void {
    if (!this.#arc || !this.#view) return;
    const { bed, wake, event } = this.#moving ?? this.#view.night;
    this.#arc.dataset["held"] = this.#held?.hold ?? "";
    paintBand(this.#arc, "sleep", bed, wake);
    paintBand(this.#arc, "hold", bed, wake);
    if (event !== null) paintBand(this.#arc, "preparation", wake, event);
    paintHandle(this.#arc, "bed", bed);
    paintHandle(this.#arc, "wake", wake);
    paintCentre(this.#arc, centreOf(this.#view, this.#held));
  }
}
