import "#app/styles/today.css";
import type { ReactNode } from "react";
import { localMinuteOfDay } from "tinh-toan";
import { readAlerts } from "#app/derive/alerts.ts";
import { visibleBlocks } from "#app/derive/blocks.ts";
import { connectionCard } from "#app/derive/connection.ts";
import { readCycle } from "#app/derive/cycle.ts";
import { type Health, valueOn } from "#app/derive/health.ts";
import { readLatestNight } from "#app/derive/latest-night.ts";
import { type Learning, learningNote, readLearning } from "#app/derive/learning.ts";
import { missingVitalsCard, readMissingNight, syncCard } from "#app/derive/missing-night.ts";
import { adviceSentence, greeting, nightSentence } from "#app/derive/today.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { ArrangeSheet } from "#app/screens/today/arrange-sheet.tsx";
import { ConnectionCardView } from "#app/screens/today/connection-card.tsx";
import { CycleBlock } from "#app/screens/today/cycle-block.tsx";
import { LastNightBlock } from "#app/screens/today/last-night-block.tsx";
import { LatestNightBlock } from "#app/screens/today/latest-night-block.tsx";
import { MoveBlock } from "#app/screens/today/move-block.tsx";
import { VitalsBlock } from "#app/screens/today/vitals-block.tsx";
import { WorkBlock } from "#app/screens/today/work-block.tsx";
import { BellIcon, ChatIcon } from "#app/ui/icons.tsx";
import { LearningCard } from "#app/ui/learning-card.tsx";
import { Link } from "#app/ui/link.tsx";
import { MessageView } from "#app/ui/message.tsx";
import { closeSearch, navigate, useSearch } from "#app/ui/router.ts";
import { Card, Screen } from "#app/ui/screen.tsx";
import type { Block } from "#shared/settings.ts";

type BlockProps = { readonly health: Health };

function LearningBlock({ learning }: { readonly learning: Learning }) {
  return (
    <div className="card-block">
      <LearningCard learning={learning} note={learningNote(learning)} />
    </div>
  );
}

function NightBlock({ health }: BlockProps) {
  const latest = health.nightOn(health.today) ? null : readLatestNight(health);
  if (latest) return <LatestNightBlock night={latest} />;
  const learning = readLearning(health);
  if (learning) return <LearningBlock learning={learning} />;
  return <LastNightBlock health={health} />;
}

function HeartBlock({ health }: BlockProps) {
  const missing = readMissingNight(health);
  const learning = readLearning(health);
  const hasValue = (["restingHeartRate", "hrv"] as const).some(
    (measure) => valueOn(health, measure, health.today) !== null,
  );
  if (missing && !hasValue) {
    return (
      <div className="card-block">
        <Card {...missingVitalsCard(missing)} />
      </div>
    );
  }
  if (!learning || missing) return <VitalsBlock health={health} />;
  // The sentence already gives both numbers, and the block above says why nothing is compared.
  const isSaidAbove = visibleBlocks(health.snapshot.settings).includes("diff");
  return isSaidAbove ? null : <LearningBlock learning={learning} />;
}

const BLOCK_VIEWS: Record<Block, (props: BlockProps) => ReactNode> = {
  work: WorkBlock,
  diff: NightBlock,
  vitals: HeartBlock,
  move: MoveBlock,
  cycle: CycleBlock,
};

export function TodayScreen({ health, actions }: ScreenProps) {
  const { settings } = health.snapshot;
  const alertCount = readAlerts(health).length;
  const missing = readMissingNight(health);
  const sync = missing && syncCard(missing);
  const connection = connectionCard(health);
  const isArranging = useSearch().get("sua") === "1";
  return (
    <Screen
      title={greeting(localMinuteOfDay(health.now))}
      pageTitle="Hôm nay"
      theme="today"
      health={health}
      aside={
        <span className="today-actions">
          <Link to="/tro-chuyen" className="icon-button" aria-label="Trò chuyện">
            <ChatIcon size={23} />
          </Link>
          <Link
            to="/canh-bao"
            className="icon-button"
            aria-label={alertCount > 0 ? `Cảnh báo, ${alertCount} điều` : "Cảnh báo"}
          >
            <BellIcon size={23} />
          </Link>
        </span>
      }
      notice={connection && <ConnectionCardView {...connection} />}
      hero={
        <div className="today-message">
          <MessageView
            message={[
              nightSentence(health, readCycle(health)?.day ?? null),
              adviceSentence(health),
            ]}
          />
        </div>
      }
    >
      <div className="today-blocks">
        {sync && (
          <div className="card-block">
            <Card {...sync} />
          </div>
        )}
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
