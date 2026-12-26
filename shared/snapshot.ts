import type {
  DailyValue,
  LocalDate,
  Measure,
  SleepSession,
  Stamp,
  Workout,
  WornStretch,
} from "tinh-toan";
import type { AlertRule, Settings } from "#shared/settings.ts";

export type Connection =
  | { readonly status: "never-connected" }
  | { readonly status: "ok"; readonly lastSyncAt: number }
  /** Google ended the sign-in; numbers already stored are still shown. */
  | { readonly status: "sign-in-expired"; readonly lastSyncAt: number | null }
  | { readonly status: "failing"; readonly lastSyncAt: number | null };

export type StageName = "deep" | "rem" | "light" | "awake";

export type SleepStage = {
  readonly name: StageName;
  readonly start: number;
  readonly end: number;
};

export type NightHeartRate = {
  readonly start: Stamp;
  readonly stepMinutes: number;
  /** Average of each step; null where the band recorded nothing. */
  readonly bpm: readonly (number | null)[];
};

export type NightDetail = {
  /** Local wake date, matching the night it describes. */
  readonly date: LocalDate;
  readonly longestAwake: { readonly start: Stamp; readonly minutes: number } | null;
  readonly lowestHeartRateAt: Stamp | null;
  /** In time order, only for the most recent night; null for the others or when Google gave none. */
  readonly stages: readonly SleepStage[] | null;
  readonly stageMinutes: Readonly<Record<StageName, number>> | null;
  readonly heartRate: NightHeartRate | null;
};

export type HourlySteps = {
  readonly date: LocalDate;
  /** 24 entries by local hour; null for hours that have not happened or were not recorded. */
  readonly hours: readonly (number | null)[];
};

export type WorkoutRecord = Workout & { readonly distanceMeters: number | null };

/** The user's own word for a connected account, chosen when connecting it. */
export type CalendarLabel = "personal" | "work";

export type CalendarSource = {
  /** Made by the app, so it says nothing about the Google account behind it. */
  readonly id: string;
  readonly label: CalendarLabel;
  /** A calendar that is off is not read, and its stored times are deleted. */
  readonly isOn: boolean;
  readonly connection:
    | Exclude<Connection, { status: "never-connected" }>
    /** The company does not let this app in. */
    | { readonly status: "blocked" };
  /** Null when that is not known, as for a calendar that is off or could not be read. */
  readonly areNamesAllowed: boolean | null;
};

/** A busy stretch. Google joins back-to-back events, so one can hold several. */
export type BusyTime = {
  readonly sourceId: string;
  readonly start: number;
  readonly end: number;
  /** Shown on screen only: never stored, never in a notification. */
  readonly title: string | null;
};

/** A piece of a busy stretch with the names of the events in it, if they have any. */
export type NamedTime = Omit<BusyTime, "title"> & {
  readonly titles: readonly string[];
  /** Names of the events that start with the piece; empty without a name, null when none starts. */
  readonly starting: readonly string[] | null;
};

/** When the band measured a heart rate, and from when that was asked. */
export type BandWear = { readonly checkedFrom: number; readonly worn: readonly WornStretch[] };

export type FeelingEntry = { readonly date: LocalDate; readonly names: readonly string[] };

export type DismissedAlert = { readonly date: LocalDate; readonly rule: AlertRule };

/**
 * Everything the screens are built from. `null` means the source cannot supply that kind of data
 * yet; an empty list means it was asked and had nothing.
 */
export type Snapshot = {
  readonly source: "sample" | "real";
  /** Fixed clock of the sample; null for real data, which uses the phone's clock. */
  readonly sampleNow: number | null;
  readonly timeZone: string;
  readonly healthConnection: Connection;
  /** When the band last sent its data to Google; null when Google does not say. */
  readonly bandSyncAt: number | null;
  readonly bandWear: BandWear | null;
  readonly sleep: readonly SleepSession[];
  readonly nightDetails: readonly NightDetail[];
  readonly daily: Readonly<Record<Measure, readonly DailyValue[]>>;
  /** Average blood oxygen during sleep, in percent. */
  readonly oxygen: readonly DailyValue[] | null;
  readonly steps: readonly DailyValue[];
  readonly hourlySteps: readonly HourlySteps[] | null;
  readonly activeMinutes: readonly DailyValue[] | null;
  readonly workouts: readonly WorkoutRecord[] | null;
  readonly calendars: readonly CalendarSource[];
  /** What every total, bedtime and notice is worked out from. */
  readonly busyTimes: readonly BusyTime[];
  /**
   * Busy stretches with events today, cut into those events. Together the pieces of a stretch cover
   * exactly the same time. A real calendar has its names here and none in `busyTimes`.
   */
  readonly namedTimes: readonly NamedTime[];
  readonly periodStarts: readonly LocalDate[];
  readonly feelings: readonly FeelingEntry[];
  readonly dismissedAlerts: readonly DismissedAlert[];
  readonly settings: Settings;
};
