import type { BreathCard } from "#app/derive/sleep-cards.ts";
import { NextIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { Card } from "#app/ui/screen.tsx";

export function BreathBlock({ card }: { readonly card: BreathCard }) {
  const { title, note, values, cycle } = card;
  return (
    <Card title={title} note={note}>
      <div className="breath-values">
        {values.map(({ name, value, usual }) => (
          <div key={name}>
            {name}
            <span>{value}</span>
            {usual}
          </div>
        ))}
      </div>
      {cycle && (
        <Link to="/chu-ky" className="cycle-link">
          {cycle}
          <NextIcon size={18} weight={2.4} />
        </Link>
      )}
    </Card>
  );
}
