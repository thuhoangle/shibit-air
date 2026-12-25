# tinh-toan

The app's rules: joining a broken night, the sleep balance, usual ranges, tonight's bedtime. The name means "calculation". Every function is pure: no network, nothing stored, and the current time is always passed in.

`google.ts` is the only file here that knows what Google's data looks like. Each of its functions returns `{ records, rejected }`, where `rejected` gives the position of each broken record and the reason.

| Task                       | Function                                 |
| -------------------------- | ---------------------------------------- |
| Read Google's data         | `readSleep`, `readWorkouts`, `readDaily` |
| Join a broken night        | `stitchNights`                           |
| Sleep balance              | `sleepBalance`                           |
| Usual range                | `usualRange`, `compareToUsual`           |
| Signs of something unusual | `earlySignal`                            |
| Tonight's bedtime          | `planBedtime`                            |
| Compare late workouts      | `compareLateWorkouts`                    |
| Why a night is missing     | `readNightWear`                          |
| Whether cycles are regular | `readCycleSpread`                        |

## Default rules

| Rule                                                     | Default                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Longest time awake that still joins two sleeps           | 120 minutes                                                                    |
| Hours that count as night                                | starts from 20:00, before 12:00                                                |
| A sleep of 3 hours or more                               | always a night, even in the daytime (jet lag)                                  |
| A sleep under 1 hour that starts and ends in the evening | not joined to the night                                                        |
| Date of a night                                          | the day of waking up, in the local time of the place of waking                 |
| Sleep goal                                               | 7 hours 15 minutes for the whole day, naps included                            |
| Within 10 minutes of the goal                            | counts as met; beyond that the whole difference counts                         |
| A day with a sleep of unknown length                     | left empty, not part of the balance                                            |
| Nights needed for the balance                            | 5 of 14                                                                        |
| Usual range                                              | median ± 2 × deviation of the 30 days before, with at least 14 days            |
| Something unusual                                        | 2 measures on the same day, or 1 measure off in the same direction for 3 days  |
| Wake time                                                | the earlier of the usual wake time and 30 minutes before the first event       |
| Comparing late workouts                                  | at least 5 nights in each group                                                |
| The band did not measure last night                      | one gap in the heart rate that covers half of the usual night or more          |
| Uneven cycles                                            | longest minus shortest is over 7 days, in the latest 6 cycles, with at least 3 |

The last parameter of each function changes these defaults. `earlySignal` only points out what is unusual; it does not diagnose. `compareLateWorkouts` gives the difference, not the cause.
