// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { VitalsBlock } from "#app/screens/today/vitals-block.tsx";
import { screenProps } from "#app/test/screen-props.ts";
import { createSample } from "#shared/sample.ts";

afterEach(cleanup);

const CORNER = 28;
const DOT_WITH_RING = 8.5;

test.each([36, 33, 18])("the dot of a night with HRV %i clears the rounded corner", (value) => {
  const { daily } = createSample();
  const hrv = daily.hrv.map((night) => (night.date === "2026-12-25" ? { ...night, value } : night));
  const { health } = screenProps({ daily: { ...daily, hrv } });
  const { container } = render(<VitalsBlock health={health} />);
  const dot = container.querySelector(".hrv .last");
  const fromRight = 168 - Number(dot?.getAttribute("cx"));
  const fromBottom = 150 - Number(dot?.getAttribute("cy"));
  const reach = Math.hypot(CORNER - fromRight, CORNER - fromBottom) + DOT_WITH_RING;
  expect(reach).toBeLessThan(CORNER);
});
