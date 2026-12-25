import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Grip, type SleepView, arcShare, startDrag } from "#app/derive/settings.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { ArcMotion, type Hold } from "#app/screens/settings/arc-motion.ts";
import { arcPath, arcPoint } from "#app/ui/curve.ts";

type Props = ScreenProps & { readonly view: SleepView };

const GRIPS: readonly Grip[] = ["bed", "wake"];

const keepPageStill = (event: TouchEvent) => event.preventDefault();

/** Safari spreads `touch-action` over the box around a curve; a touch only lands on the curve. */
function holdPage(path: SVGPathElement) {
  path.addEventListener("touchstart", keepPageStill, { passive: false });
  return () => path.removeEventListener("touchstart", keepPageStill);
}

type ArcHandlers = ReturnType<ReturnType<typeof useArcDrag>["handlers"]>;
type DrawingProps = { readonly view: SleepView; readonly nightHandlers: ArcHandlers };

function ArcDrawing({ view, nightHandlers }: DrawingProps) {
  const event = view.night.event === null ? null : arcShare(view.night.event);
  const [eventX, eventY] = arcPoint(event ?? 0);
  const preparation = event === null ? "" : `, đoạn hồng cam là chuẩn bị trước ${view.eventTime}`;
  return (
    <svg
      className="fluid"
      role="img"
      aria-label={`Từ 20:00 đến 12:00, đoạn chàm là ngủ tới ${view.wakeTime}${preparation}`}
      viewBox="0 0 342 206"
    >
      <path className="arc-base" d={arcPath(0, 1)} />
      <path className="arc-sleep" />
      {event !== null && (
        <>
          <path className="arc-preparation" />
          <text
            className="arc-event"
            x={171 + (eventX - 171) * 1.22}
            y={180 + (eventY - 176) * 1.22}
            textAnchor="middle"
          >
            {view.eventTime}
          </text>
        </>
      )}
      <text x="25" y="203" textAnchor="middle">
        20:00
      </text>
      <text x="317" y="203" textAnchor="middle">
        12:00
      </text>
      <path className="arc-hold" ref={holdPage} {...nightHandlers} />
    </svg>
  );
}

function useArcDrag({ health, actions, view }: Props) {
  const arc = useRef<HTMLDivElement>(null);
  const [motion] = useState(() => new ArcMotion());
  useLayoutEffect(() => motion.show(arc.current, view));
  useEffect(() => () => motion.stop(), [motion]);

  const dragOf = (hold: Hold) => startDrag(health, hold === "bed" ? "bed" : "wake");
  const handlers = (hold: Hold) => ({
    onPointerDown: (event: PointerEvent<Element>) => {
      if (event.button !== 0 || !motion.pickUp(event, dragOf(hold), hold)) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<Element>) => motion.follow(event),
    onPointerUp: (event: PointerEvent<Element>) => {
      const change = motion.letGo(event);
      if (change) actions.saveSettings(change);
    },
    onPointerCancel: (event: PointerEvent<Element>) => motion.cancel(event),
  });
  return { arc, handlers };
}

/** `ArcMotion` fills in what moves: the paths without a shape, the times and the handles. */
export function SleepArc(props: Props) {
  const { arc, handlers } = useArcDrag(props);
  return (
    <div className="sleep-arc" ref={arc}>
      <ArcDrawing view={props.view} nightHandlers={handlers("night")} />
      <div className="sleep-arc-centre">
        <span className="centre-label" />
        <strong className="centre-time" />
        <span className="centre-reason" />
        <div className="centre-night">
          <span className="centre-bed" />
          <span className="centre-wake" />
        </div>
      </div>
      {GRIPS.map((grip) => (
        <span key={grip} className={`sleep-grip ${grip}`} aria-hidden="true" {...handlers(grip)}>
          <span />
        </span>
      ))}
    </div>
  );
}
