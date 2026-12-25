// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { CycleView } from "#app/derive/sleep-night.ts";
import { CyclesView } from "#app/screens/sleep/cycles-view.tsx";

afterEach(cleanup);

const cycle = (start: string): CycleView => ({
  start,
  end: start,
  label: start,
  rest: "",
  rem: { minutes: 20, isCounted: true },
  deep: { minutes: 20, isCounted: true },
});

function markerOpacity(picked: number, starts: readonly string[]) {
  const cycles = starts.map(cycle);
  const { container } = render(<CyclesView cycles={cycles} picked={picked} onPick={() => {}} />);
  return container.querySelector<HTMLElement>(".marker")?.style.opacity;
}

test("highlights nothing when the night no longer has the picked cycle", () => {
  expect(markerOpacity(1, ["23:40", "1:26"])).toBe("1");
  expect(markerOpacity(2, ["23:40", "1:26"])).toBe("0");
});
