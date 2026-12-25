import { LEARNING_TITLE, type Learning } from "#app/derive/learning.ts";
import { Card } from "#app/ui/screen.tsx";

export function LearningCard({
  learning,
  note,
}: {
  readonly learning: Learning;
  readonly note: string;
}) {
  const { have, need, progress } = learning;
  return (
    <Card title={LEARNING_TITLE} note={note}>
      <div className="learning-days" aria-hidden="true">
        {Array.from({ length: need }, (_, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- a dot is its place
          <span key={index} className={index < have ? "done" : undefined} />
        ))}
      </div>
      <p className="learning-progress">{progress}</p>
    </Card>
  );
}
