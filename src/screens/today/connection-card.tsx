import type { ConnectionCard } from "#app/derive/connection.ts";
import { Card } from "#app/ui/screen.tsx";

export function ConnectionCardView({ title, note, action }: ConnectionCard) {
  return (
    <Card title={title} note={note} className="connection-card">
      {action && (
        <a className="button" href={action.href}>
          {action.label}
        </a>
      )}
    </Card>
  );
}
