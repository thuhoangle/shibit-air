import type { ReactNode } from "react";
import { readCycle } from "#app/derive/cycle.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { NextIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { Card } from "#app/ui/screen.tsx";
import { SwitchMark } from "#app/ui/switch.tsx";

type PreviewProps = {
  readonly name: string;
  readonly label: string;
  readonly isOn: boolean;
  readonly onFlip: () => void;
  readonly children: ReactNode;
};

function PreviewSwitch({ name, label, isOn, onFlip, children }: PreviewProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      className="preview-switch"
      onClick={onFlip}
    >
      <span className="preview" aria-hidden="true">
        {children}
      </span>
      <span className="preview-name">
        {name}
        <SwitchMark on={isOn} />
      </span>
    </button>
  );
}

function PreviewWave() {
  return (
    <svg width="38" height="21" viewBox="0 0 44 24" fill="none" strokeLinecap="round">
      <path d="M2 15C11 19 16 19 21 18S27 5 33 5S39 9 42 13" stroke="#d93078" strokeWidth="4" />
    </svg>
  );
}

export function CycleOnTodayCard({ health, actions }: ScreenProps) {
  const { cycleInMessage, hiddenBlocks } = health.snapshot.settings;
  const day = readCycle(health)?.day ?? null;
  const hasCard = !hiddenBlocks.includes("cycle");
  const flipCard = () =>
    actions.saveSettings({
      hiddenBlocks: hasCard
        ? [...hiddenBlocks, "cycle"]
        : hiddenBlocks.filter((block) => block !== "cycle"),
    });
  return (
    <Card title="Chu kỳ trên Hôm nay" className="settings-cycle">
      <div className="preview-switches">
        <PreviewSwitch
          name="Lời nhắn"
          label="Chu kỳ, lời nhắn"
          isOn={cycleInMessage}
          onFlip={() => actions.saveSettings({ cycleInMessage: !cycleInMessage })}
        >
          <span className="preview-message">
            HRV hơi thấp
            {cycleInMessage && day !== null && (
              <>
                , lại đang <span>ngày {day}</span>
              </>
            )}
            .
          </span>
        </PreviewSwitch>
        <PreviewSwitch name="Thẻ riêng" label="Chu kỳ, thẻ riêng" isOn={hasCard} onFlip={flipCard}>
          <span className="preview-block" />
          {hasCard && (
            <span className="preview-cycle">
              {day === null ? "Chưa ghi kỳ" : `Ngày ${day}`}
              {day !== null && <PreviewWave />}
            </span>
          )}
        </PreviewSwitch>
      </div>
      <Link to="/" search="?sua=1" className="card-link settings-arrange">
        <span>
          <span className="settings-name">Sắp xếp Hôm nay</span>
          <span className="settings-state">Đổi chỗ, ẩn hoặc hiện từng phần</span>
        </span>
        <NextIcon size={18} weight={2.4} />
      </Link>
    </Card>
  );
}
