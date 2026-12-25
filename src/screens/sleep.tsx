import "#app/styles/sleep.css";
import { readCycle } from "#app/derive/cycle.ts";
import { readLatestNight } from "#app/derive/latest-night.ts";
import { readLearning, sleepLearningNote } from "#app/derive/learning.ts";
import { readBreathCard, readTonightCard } from "#app/derive/sleep-cards.ts";
import { readHeartCard } from "#app/derive/sleep-heart.ts";
import { readSleepNight } from "#app/derive/sleep-night.ts";
import { readRhythm } from "#app/derive/sleep-rhythm.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { BreathBlock } from "#app/screens/sleep/breath-block.tsx";
import { HeartBlock } from "#app/screens/sleep/heart-block.tsx";
import { MissingHero } from "#app/screens/sleep/missing-hero.tsx";
import { NightHero } from "#app/screens/sleep/night-hero.tsx";
import { RhythmBlock } from "#app/screens/sleep/rhythm-block.tsx";
import { LearningCard } from "#app/ui/learning-card.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";

export function SleepScreen({ health }: ScreenProps) {
  const night = readSleepNight(health);
  const heart = readHeartCard(health);
  const breath = readBreathCard(health, readCycle(health));
  const rhythm = readRhythm(health);
  const learning = readLearning(health);
  return (
    <Screen
      title="Giấc ngủ"
      theme="sleep"
      health={health}
      aside="Đêm qua"
      hero={
        "joined" in night ? (
          <NightHero night={night} />
        ) : (
          <MissingHero
            sentence={night.sentence}
            card={night.card}
            latest={readLatestNight(health)}
          />
        )
      }
    >
      <div className="cards sleep-cards">
        <Card {...readTonightCard(health)} />
        {learning && (
          <LearningCard learning={learning} note={sleepLearningNote(health, learning)} />
        )}
        {heart && <HeartBlock card={heart} />}
        {breath && <BreathBlock card={breath} />}
        {rhythm && <RhythmBlock rhythm={rhythm} />}
      </div>
    </Screen>
  );
}
