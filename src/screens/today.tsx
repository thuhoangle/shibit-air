import "#app/styles/today.css";
import type { ReactNode } from "react";
import { localMinuteOfDay } from "tinh-toan";
import { readAlerts } from "#app/derive/alerts.ts";
import { visibleBlocks } from "#app/derive/blocks.ts";
import { readCycle } from "#app/derive/cycle.ts";
import type { Health } from "#app/derive/health.ts";
import { adviceSentence, greeting, nightSentence } from "#app/derive/today.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { ArrangeSheet } from "#app/screens/today/arrange-sheet.tsx";
import { CycleBlock } from "#app/screens/today/cycle-block.tsx";
import { LastNightBlock } from "#app/screens/today/last-night-block.tsx";
import { MoveBlock } from "#app/screens/today/move-block.tsx";
import { VitalsBlock } from "#app/screens/today/vitals-block.tsx";
import { WorkBlock } from "#app/screens/today/work-block.tsx";
import { BellIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { closeSearch, navigate, useSearch } from "#app/ui/router.ts";
import { Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";
import type { Block } from "#shared/settings.ts";

const BLOCK_VIEWS: Record<Block, (props: { readonly health: Health }) => ReactNode> = {
  work: WorkBlock,
  diff: LastNightBlock,
  vitals: VitalsBlock,
  move: MoveBlock,
  cycle: CycleBlock,
};

export function TodayScreen({ health, actions }: ScreenProps) {
  const { settings } = health.snapshot;
  const alertCount = readAlerts(health).length;
  const isArranging = useSearch().get("sua") === "1";
  return (
    <Screen
      title={greeting(localMinuteOfDay(health.now))}
      theme="today"
      health={health}
      aside={
        <Link
          to="/canh-bao"
          className="icon-button"
          aria-label={alertCount > 0 ? `Cảnh báo, ${alertCount} điều` : "Cảnh báo"}
        >
          <BellIcon size={23} />
        </Link>
      }
      hero={
        <div className="today-message">
          <SentenceView sentence={nightSentence(health, readCycle(health)?.day ?? null)} />
          <SentenceView sentence={adviceSentence(health)} />
        </div>
      }
    >
      <div className="today-blocks">
        {visibleBlocks(settings).map((block) => {
          const View = BLOCK_VIEWS[block];
          return <View key={block} health={health} />;
        })}
      </div>
      <div className="today-arrange">
        <button type="button" className="button" onClick={() => navigate("/", "?sua=1")}>
          Sửa Hôm nay
        </button>
      </div>
      {isArranging && (
        <ArrangeSheet settings={settings} onSave={actions.saveSettings} onClose={closeSearch} />
      )}
    </Screen>
  );
}
