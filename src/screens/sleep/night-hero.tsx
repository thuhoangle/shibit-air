import { useLayoutEffect, useRef, useState } from "react";
import {
  type NightFace,
  type NightPick,
  type NightView,
  type StageTile,
  type Timeline,
  describePick,
} from "#app/derive/sleep-night.ts";
import { CyclesView } from "#app/screens/sleep/cycles-view.tsx";
import { WholeNight } from "#app/screens/sleep/whole-night.tsx";
import { NextIcon, PreviousIcon } from "#app/ui/icons.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import type { StageName } from "#shared/snapshot.ts";

const NOTHING_PICKED: NightPick = { view: "cycles", cycle: null };

const pickedStage = (pick: NightPick): StageName | null =>
  pick.view === "whole" ? pick.stage : null;

const nextStage = (pick: NightPick, stage: StageName): NightPick =>
  pickedStage(pick) === stage ? NOTHING_PICKED : { view: "whole", stage };

type TilesProps = {
  readonly tiles: readonly StageTile[];
  readonly picked: StageName | null;
  /** Undefined when there is no chart to show a stage on. */
  readonly onPick: ((stage: StageName) => void) | undefined;
};

function StageTiles({ tiles, picked, onPick }: TilesProps) {
  return (
    <div className="sleep-panel stage-rows">
      {tiles.map(({ id, name, time, compared }) => {
        const content = (
          <>
            <span>
              <span className="stage-name">
                <span className={`stage-dot stage-${id}`} />
                {name}
              </span>
              {compared && <span className="stage-usual">{compared}</span>}
            </span>
            <span className="stage-time">{time}</span>
          </>
        );
        if (!onPick) {
          return (
            <div key={id} className="stage-row">
              {content}
            </div>
          );
        }
        return (
          <button
            key={id}
            type="button"
            className="stage-row"
            aria-pressed={picked === id}
            aria-label={[name, time, compared].filter(Boolean).join(", ")}
            onClick={() => onPick(id)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}

type ChartProps = {
  readonly timeline: Timeline;
  readonly pick: NightPick;
  readonly onPick: (pick: NightPick) => void;
};

function NightChart({ timeline, pick, onPick }: ChartProps) {
  const { title, detail, isPicked } = describePick(timeline, pick);
  const isWhole = pick.view === "whole";
  return (
    <div className="sleep-panel night-chart">
      <div className="night-chart-head">
        <p className={isPicked ? "picked" : undefined} aria-live="polite">
          {title} <span>{detail}</span>
        </p>
        <button
          type="button"
          onClick={() => onPick(isWhole ? NOTHING_PICKED : { view: "whole", stage: null })}
        >
          {isWhole && <PreviousIcon size={16} weight={2.6} />}
          {isWhole ? "Từng chặng" : "Xem cả đêm"}
          {!isWhole && <NextIcon size={16} weight={2.6} />}
        </button>
      </div>
      <div className="night-views">
        <div aria-hidden={!isWhole} inert={!isWhole}>
          <WholeNight timeline={timeline} stage={pickedStage(pick)} />
        </div>
        <div aria-hidden={isWhole} inert={isWhole}>
          <CyclesView
            cycles={timeline.cycles}
            picked={pick.view === "cycles" ? pick.cycle : null}
            onPick={(cycle) => onPick({ view: "cycles", cycle })}
          />
        </div>
      </div>
    </div>
  );
}

type JoinProps = {
  readonly text: string;
  readonly isSplit: boolean;
  /** Undefined when the parts cannot be told apart. */
  readonly onFlip: (() => void) | undefined;
};

/** Keeps its button under the finger when the sentence above takes more or fewer lines. */
function JoinRow({ text, isSplit, onFlip }: JoinProps) {
  const row = useRef<HTMLDivElement>(null);
  const topBefore = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!row.current || topBefore.current === null) return;
    const moved = row.current.getBoundingClientRect().top - topBefore.current;
    topBefore.current = null;
    if (moved !== 0) window.scrollBy(0, moved);
  });
  const flip = () => {
    topBefore.current = row.current?.getBoundingClientRect().top ?? null;
    onFlip?.();
  };
  return (
    <div className="join-row" ref={row}>
      <span aria-live="polite">{text}</span>
      {onFlip && (
        <button type="button" onClick={flip}>
          {isSplit ? "Nối lại" : "Tách ra"}
        </button>
      )}
    </div>
  );
}

function NightPanels({ face, note }: { readonly face: NightFace; readonly note: string | null }) {
  const [pick, setPick] = useState<NightPick>(NOTHING_PICKED);
  const { tiles, timeline } = face;
  const pickStage = (id: StageName) => setPick(nextStage(pick, id));
  return (
    <div className="sleep-panels">
      {tiles.length > 0 && (
        <StageTiles
          tiles={tiles}
          picked={pickedStage(pick)}
          onPick={timeline ? pickStage : undefined}
        />
      )}
      {timeline && <NightChart timeline={timeline} pick={pick} onPick={setPick} />}
      {note && <p className="night-note">{note}</p>}
    </div>
  );
}

export function NightHero({ night }: { readonly night: NightView }) {
  const [wantsSplit, setWantsSplit] = useState(false);
  const split = wantsSplit ? night.split : null;
  const face = split ?? night.joined;
  const flip = () => setWantsSplit(split === null);
  return (
    <>
      <SentenceView sentence={face.sentence} />
      <NightPanels face={face} note={night.note} />
      {face.joinText && (
        <JoinRow
          text={face.joinText}
          isSplit={split !== null}
          onFlip={night.split ? flip : undefined}
        />
      )}
    </>
  );
}
