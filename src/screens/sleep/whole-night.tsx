import type { StageSpell, Timeline } from "#app/derive/sleep-night.ts";
import type { StageName } from "#shared/snapshot.ts";

const LEFT = 70;
const WIDTH = 232;
const BAR = 22;
const ROWS: Readonly<Record<StageName, { readonly y: number; readonly name: string }>> = {
  awake: { y: 0, name: "Thức" },
  rem: { y: 32, name: "Ngủ mơ" },
  light: { y: 64, name: "Ngủ nông" },
  deep: { y: 96, name: "Ngủ sâu" },
};

const xOf = (share: number): number => LEFT + share * WIDTH;

function spellClass({ name, isCounted }: StageSpell, stage: StageName | null): string {
  if (!isCounted) return `stage-${name} uncounted`;
  return stage !== null && stage !== name ? `stage-${name} dimmed` : `stage-${name}`;
}

function stepsBetween(spells: readonly StageSpell[]): string {
  return spells
    .slice(1)
    .map(({ name, from }, index) => {
      const before = spells[index]?.name ?? name;
      const middle = BAR / 2;
      return `M${xOf(from).toFixed(1)} ${ROWS[before].y + middle}V${ROWS[name].y + middle}`;
    })
    .join("");
}

type Props = { readonly timeline: Timeline; readonly stage: StageName | null };

export function WholeNight({ timeline, stage }: Props) {
  const { start, end, spells } = timeline;
  return (
    <div className="whole-night">
      <svg
        role="img"
        aria-label={`Các giai đoạn ngủ từ ${start} đến ${end}, càng thấp là ngủ càng sâu`}
        className="fluid"
        viewBox="0 0 302 118"
      >
        {Object.values(ROWS).map(({ y, name }) => (
          <text key={name} x="0" y={y + 16}>
            {name}
          </text>
        ))}
        <path className="stage-steps" d={stepsBetween(spells)} />
        {spells.map((spell) => {
          const width = Math.max(4, (spell.to - spell.from) * WIDTH - 1);
          return (
            <rect
              key={spell.from}
              className={spellClass(spell, stage)}
              x={xOf(spell.from).toFixed(1)}
              y={ROWS[spell.name].y}
              width={width.toFixed(1)}
              height={BAR}
              rx={Math.min(7, width / 2).toFixed(1)}
            />
          );
        })}
      </svg>
      <div className="night-ends">
        <span>{start}</span>
        <span>{end}</span>
      </div>
    </div>
  );
}
