import "#app/styles/sleep.css";
import { readCycle } from "#app/derive/cycle.ts";
import { readBreathCard, readTonightCard } from "#app/derive/sleep-cards.ts";
import { readHeartCard } from "#app/derive/sleep-heart.ts";
import { readSleepNight } from "#app/derive/sleep-night.ts";
import { readRhythm } from "#app/derive/sleep-rhythm.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { BreathBlock } from "#app/screens/sleep/breath-block.tsx";
import { HeartBlock } from "#app/screens/sleep/heart-block.tsx";
import { NightHero } from "#app/screens/sleep/night-hero.tsx";
import { RhythmBlock } from "#app/screens/sleep/rhythm-block.tsx";
import { Card, Screen } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";

export function SleepScreen({ health }: ScreenProps) {
  const night = readSleepNight(health);
  const heart = readHeartCard(health);
  const breath = readBreathCard(health, readCycle(health));
  const rhythm = readRhythm(health);
  return (
    <Screen
      title="Giấc ngủ"
      theme="sleep"
      health={health}
      aside="Đêm qua"
      hero={
        "joined" in night ? <NightHero night={night} /> : <SentenceView sentence={night.sentence} />
      }
    >
      <div className="cards sleep-cards">
        <Card {...readTonightCard(health)} />
        {heart && <HeartBlock card={heart} />}
        {breath && <BreathBlock card={breath} />}
        {rhythm && <RhythmBlock rhythm={rhythm} />}
      </div>
    </Screen>
  );
}
