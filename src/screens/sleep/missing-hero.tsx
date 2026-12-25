import type { LatestNight } from "#app/derive/latest-night.ts";
import type { Sentence } from "#app/derive/sentence.ts";
import type { TextCard } from "#app/derive/sleep-cards.ts";
import { SentenceView } from "#app/ui/sentence.tsx";

type Props = {
  readonly sentence: Sentence;
  readonly card: TextCard | null;
  readonly latest: LatestNight | null;
};

function LatestPanel({ night }: { readonly night: LatestNight }) {
  return (
    <section className="sleep-panel latest-panel">
      <h2>Đêm gần nhất có số</h2>
      <p>{night.morning}</p>
      <p className="latest-time">{night.time}</p>
      <p>{night.span}</p>
      {night.stages.map(({ name, time, usual }) => (
        <div key={name} className="latest-stage">
          <span>
            <span className="stage-name">{name}</span>
            {usual && <span className="stage-usual">{usual}</span>}
          </span>
          <span className="stage-time">{time}</span>
        </div>
      ))}
    </section>
  );
}

export function MissingHero({ sentence, card, latest }: Props) {
  return (
    <>
      <SentenceView sentence={sentence} />
      <div className="sleep-panels">
        {card && (
          <section className="sleep-panel text-panel">
            <h2>{card.title}</h2>
            <p>{card.note}</p>
          </section>
        )}
        {latest && <LatestPanel night={latest} />}
      </div>
    </>
  );
}
