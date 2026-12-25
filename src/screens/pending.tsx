import type { ScreenProps } from "#app/screens/index.ts";
import { Screen, type Theme } from "#app/ui/screen.tsx";
import { SentenceView } from "#app/ui/sentence.tsx";

export function pendingScreen(title: string, theme: Theme) {
  return function PendingScreen({ health }: ScreenProps) {
    return (
      <Screen
        title={title}
        theme={theme}
        health={health}
        hero={<SentenceView sentence={["Màn này đang được ghép vào."]} />}
      />
    );
  };
}
