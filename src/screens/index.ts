import type { ComponentType } from "react";
import type { Health } from "#app/derive/health.ts";
import { AlertsScreen } from "#app/screens/alerts.tsx";
import { ChatScreen } from "#app/screens/chat.tsx";
import { CycleScreen } from "#app/screens/cycle.tsx";
import { MoveScreen } from "#app/screens/move.tsx";
import { SettingsScreen } from "#app/screens/settings.tsx";
import { SleepScreen } from "#app/screens/sleep.tsx";
import { TodayScreen } from "#app/screens/today.tsx";
import { TrendsScreen } from "#app/screens/trends.tsx";
import { WorkScreen } from "#app/screens/work.tsx";
import type { Actions } from "#app/store.ts";
import type { Path } from "#app/ui/router.ts";

export type ScreenProps = { readonly health: Health; readonly actions: Actions };

export const SCREENS: Record<Path, ComponentType<ScreenProps>> = {
  "/": TodayScreen,
  "/giac-ngu": SleepScreen,
  "/van-dong": MoveScreen,
  "/xu-huong": TrendsScreen,
  "/cong-viec": WorkScreen,
  "/cai-dat": SettingsScreen,
  "/chu-ky": CycleScreen,
  "/canh-bao": AlertsScreen,
  "/tro-chuyen": ChatScreen,
};
