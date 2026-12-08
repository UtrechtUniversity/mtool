import type { CSSProperties, ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { Icon } from "./icon.tsx";

describe("Icon", () => {
  // Chromium before 120, such as the browser on HarmonyOS tablets, only knows -webkit-mask (#207).
  it("draws the icon with mask and with -webkit-mask", () => {
    const style = (Icon({ icon: "/edit.svg" }) as ReactElement<{ style: CSSProperties }>).props.style;
    expect(style.mask).toBe('url("/edit.svg") center / contain no-repeat');
    expect(style.WebkitMask).toBe(style.mask);
  });
});
