import { type SleepKey, type SleepView, stepped } from "#app/derive/settings.ts";
import type { ScreenProps } from "#app/screens/index.ts";

type Stepper = {
  readonly key: SleepKey;
  readonly group: string;
  readonly text: string;
  readonly less: string;
  readonly more: string;
};

function Sign({ path }: { readonly path: string }) {
  return (
    <span className="stepper-sign">
      <svg
        aria-hidden="true"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d={path} />
      </svg>
    </span>
  );
}

type Props = ScreenProps & { readonly view: SleepView };

export function SleepSteppers({ health, actions, view }: Props) {
  const { settings } = health.snapshot;
  const steppers: readonly Stepper[] = [
    { key: "targetMinutes", group: "Ngủ", text: "Ngủ", less: "Bớt ngủ", more: "Thêm ngủ" },
    {
      key: "preparationMinutes",
      group: "Chuẩn bị",
      text: "Chuẩn bị",
      less: "Bớt chuẩn bị",
      more: "Thêm chuẩn bị",
    },
    {
      key: "normalWakeMinute",
      group: "Giờ dậy khi không có lịch sớm",
      text: `Không có lịch sớm: dậy\u00a0${view.normalWake}`,
      less: "Dậy sớm hơn",
      more: "Dậy muộn hơn",
    },
  ];
  return (
    <div className="sleep-steppers">
      {steppers.map(({ key, group, text, less, more }) => (
        <fieldset key={key} className={`sleep-stepper ${key}`} aria-label={group}>
          <button
            type="button"
            aria-label={less}
            onClick={() => actions.saveSettings(stepped(settings, key, -1))}
          >
            <Sign path="M0 6H12" />
          </button>
          <span aria-live={key === "normalWakeMinute" ? "polite" : undefined}>{text}</span>
          <button
            type="button"
            aria-label={more}
            onClick={() => actions.saveSettings(stepped(settings, key, 1))}
          >
            <Sign path="M0 6H12M6 0V12" />
          </button>
        </fieldset>
      ))}
    </div>
  );
}
