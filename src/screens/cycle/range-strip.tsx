import type { RangeStrip } from "#app/derive/cycle-range.ts";

const PADDING = 16;

export function CycleRangeStrip({ strip }: { readonly strip: RangeStrip }) {
  const { from, to, todayX, isTodayNamed, startDate, dots } = strip;
  return (
    <>
      <svg
        className="fluid cycle-range"
        role="img"
        aria-label={`Kỳ gần nhất bắt đầu ${startDate}. Kỳ tới có thể bắt đầu từ ${from.date} đến ${to.date}.`}
        viewBox="0 0 342 132"
      >
        <rect
          className="band"
          x={from.x - PADDING}
          y="44"
          width={to.x - from.x + 2 * PADDING}
          height="56"
          rx="28"
        />
        <text x={(from.x + to.x) / 2} y="30" textAnchor="middle">
          Kỳ có thể bắt đầu
        </text>
        <path d={`M6 72H${Math.max(6, todayX)}`} />
        {dots.map(([x, y]) => (
          <circle key={`${x}-${y}`} className="past" cx={x} cy={y} r="6" />
        ))}
        <circle className="cycle-dot" cx={Math.max(6, todayX)} cy="72" r="10" />
        <text x="0" y="124">
          {startDate}
        </text>
        {isTodayNamed && (
          <text x={todayX - 8} y="124" textAnchor="middle">
            Hôm nay
          </text>
        )}
        <text x={from.x} y="124" textAnchor="middle">
          {from.date}
        </text>
        <text x={to.x} y="124" textAnchor="middle">
          {to.date}
        </text>
      </svg>
      <p className="cycle-range-note">
        <strong>Mỗi chấm là một chu kỳ trước của bạn</strong>
        <br />
        Nó cho biết kỳ sau đã tới vào ngày thứ mấy.
      </p>
    </>
  );
}
