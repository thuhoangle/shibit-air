import { vi } from "vitest";
import { readHealth } from "#app/derive/health.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import type { Actions } from "#app/store.ts";
import { createSample } from "#shared/sample.ts";
import type { Snapshot } from "#shared/snapshot.ts";

export const idleActions = (): Actions => ({
  saveSettings: vi.fn(),
  logPeriod: vi.fn(),
  removePeriod: vi.fn(),
  saveFeelings: vi.fn(),
  dismissAlert: vi.fn(),
  restoreAlerts: vi.fn(),
  switchCalendar: vi.fn(),
  disconnectCalendar: vi.fn(),
});

export const screenProps = (change: Partial<Snapshot> = {}): ScreenProps => ({
  health: readHealth({ ...createSample(), ...change }, 0),
  actions: idleActions(),
});
