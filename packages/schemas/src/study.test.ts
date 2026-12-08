import { describe, expect, it } from "vitest";
import { ALL_ARROWS, arrowOffered, newPracticeTask, newStudy, practiceTaskError, studySettings, type PracticeTask } from "./study.ts";

const neutral = { positiveArrows: true, negativeArrows: false, doubleHeadedArrows: false, weightedArrows: true };

const task = (overrides: Partial<PracticeTask> = {}): PracticeTask => ({
  icons: [
    { name: "fish", image: { link: "/api/files/a/fish.png" } },
    { name: "boat", image: { link: "/api/files/a/boat.png" }, audio: { link: "/api/files/a/boat.mp3" } },
  ],
  fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" } },
  positions: { fish: { x: 0.2, y: 0.3 }, sea: { x: 0.9, y: 0.75 } },
  solution: [["fish", "sea", 2]],
  ...overrides,
});

describe("own Practice task", () => {
  it("offers the arrows of the Mapping screens", () => {
    expect([3, 2, 1, 0, -1].filter((w) => arrowOffered(neutral, w))).toEqual([3, 2, 1]);
    expect([3, 1, 0, -1, -3].filter((w) => arrowOffered({ ...neutral, negativeArrows: true, doubleHeadedArrows: true, weightedArrows: false }, w))).toEqual([1, 0, -1]);
    // Neither positive nor negative set: neutral arrows, as in the reference version.
    expect(arrowOffered({ ...neutral, positiveArrows: false }, 1)).toBe(true);
  });

  it("accepts a task participants can pass, also with unused icons and without audio", () => {
    expect(practiceTaskError(neutral, task())).toBeNull();
    expect(practiceTaskError(neutral, task({ fixedIcon: { name: "", image: { link: "" } }, solution: [["fish", "boat", 1]] }))).toBeNull();
  });

  it("names what keeps participants from passing", () => {
    expect(practiceTaskError(neutral, newPracticeTask())).toBe("Please add at least one icon to the practice task.");
    expect(practiceTaskError(neutral, task({ solution: [] }))).toBe("Please draw the solution of the practice task.");
    expect(practiceTaskError(neutral, task({ fixedIcon: { name: "fish", image: { link: "/api/files/a/fish.png" } } }))).toBe(
      'The practice task has more than one icon named "fish". Please choose a different image for each icon.',
    );
    expect(practiceTaskError(neutral, task({ solution: [["net", "sea", 1]] }))).toMatch(/no longer in the task/);
    expect(practiceTaskError(neutral, task({ solution: [["fish", "sea", -1]] }))).toMatch(/arrow settings don't offer/);
    expect(practiceTaskError({ ...neutral, weightedArrows: false }, task())).toMatch(/arrow settings don't offer/);
  });

  it("refuses a solution the canvas can't draw", () => {
    const both = { ...neutral, doubleHeadedArrows: true };
    expect(practiceTaskError(neutral, task({ solution: [["fish", "fish", 1]] }))).toMatch(/can't be drawn/);
    expect(practiceTaskError(neutral, task({ solution: [["fish", "sea", 1], ["fish", "sea", 2]] }))).toMatch(/can't be drawn/);
    expect(practiceTaskError(both, task({ solution: [["fish", "sea", 0], ["sea", "fish", 0]] }))).toMatch(/can't be drawn/);
    expect(practiceTaskError(both, task({ solution: [["fish", "sea", 0], ["fish", "sea", 2]] }))).toMatch(/can't be drawn/);
    expect(practiceTaskError(both, task({ solution: [["fish", "sea", 0], ["sea", "fish", 2]] }))).toBeNull();
    expect(practiceTaskError(neutral, task({ solution: [["fish", "sea", 1], ["sea", "fish", 2]] }))).toBeNull();
  });

  it("accepts every arrow the canvas can draw for a saved task", () => {
    for (const w of [-3, -1, 0, 1, 3]) expect(practiceTaskError(ALL_ARROWS, task({ solution: [["fish", "sea", w]] }))).toBeNull();
  });
});

describe("FAQ", () => {
  it("needs a question and an answer for every item", () => {
    const s = { ...newStudy(), topic: "Fish", barChart: null, introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    const withFaq = (faq: { question: string; answer: string }[]) => studySettings.safeParse({ ...s, mapping2: { ...s.mapping2!, faq } });
    expect(withFaq([{ question: "Why?", answer: "<p>Because.</p>" }]).success).toBe(true);
    expect(withFaq([]).success).toBe(true);
    const result = withFaq([{ question: "  ", answer: "<p>Because.</p>" }]);
    expect(result.error?.issues[0]).toMatchObject({ path: ["mapping2", "faq"], message: "Every FAQ of Mapping Screen 2 needs a question and an answer." });
    expect(withFaq([{ question: "Why?", answer: "" }]).success).toBe(false);
    for (const answer of ["<p></p>", "<p><br></p>", "<p>&nbsp;</p>", "<p>&#160; &#xA0;</p>", "<p> <strong> </strong></p>"]) {
      expect(withFaq([{ question: "Why?", answer }]).error?.issues[0]).toMatchObject({ path: ["mapping2", "faq"], message: "Every FAQ of Mapping Screen 2 needs a question and an answer." });
    }
    expect(withFaq([{ question: "Why?", answer: "<p>&#65;</p>" }]).success).toBe(true);
  });
});
