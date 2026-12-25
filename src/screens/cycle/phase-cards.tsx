import type { CycleView } from "#app/derive/cycle-view.ts";
import { MoveIcon, SleepIcon, WorkIcon } from "#app/ui/icons.tsx";
import { Card } from "#app/ui/screen.tsx";

type Props = { readonly view: CycleView };

export function AdviceCard({ view: { phaseName, adviceTitle, advice } }: Props) {
  const rows = [
    { name: "Vận động", text: advice.move, Icon: MoveIcon },
    { name: "Công việc", text: advice.work, Icon: WorkIcon },
    { name: "Giấc ngủ", text: advice.sleep, Icon: SleepIcon },
  ];
  return (
    <Card title={adviceTitle} className="cycle-advice" about={phaseName}>
      {rows.map(({ name, text, Icon }) => (
        <div key={name} className="cycle-advice-row">
          <span className="cycle-advice-icon">
            <Icon size={21} />
          </span>
          <span>
            <span className="name">{name}</span>
            <span className="text">{text}</span>
          </span>
        </div>
      ))}
      <p>Gợi ý chung theo giai đoạn, không phải lời khuyên y khoa.</p>
    </Card>
  );
}

export function BodyCard({ view: { phaseName, about, body } }: Props) {
  return (
    <Card
      title={`${phaseName}, cơ thể thế nào`}
      note={about}
      className="cycle-body"
      about={phaseName}
    >
      <h3>Riêng bạn, so với mức quen</h3>
      {body.length === 0 ? (
        <p className="card-note">
          Phần này cần số của ít nhất hai chu kỳ trọn vẹn. Cứ ghi ngày vào kỳ, app sẽ tự so.
        </p>
      ) : (
        <dl>
          {body.map(({ name, value }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
