import { describe, expect, it } from "vitest";
import {
  ALL_ARROWS,
  arrowOffered,
  arrowsOfSolution,
  barChartError,
  barChartIncrementError,
  barChartRangeError,
  barChartZeroIncrementError,
  FIXED_ICON_HEIGHTS,
  fixedIconHeight,
  fixedIconPosition,
  fixedIconSlotPosition,
  newBarChart,
  newMapping,
  newPracticeTask,
  newStudy,
  PRACTICE_FIXED_ICON_POSITION,
  SAME_FIXED_POSITION_MESSAGE,
  practiceTask,
  practiceTaskError,
  storedBarChartError,
  studySettings,
  type PracticeTask,
} from "./study.ts";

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

  it("checks the solution against the task's own arrows, and a task without them against the study's (#267)", () => {
    const signed = { ...neutral, negativeArrows: true };
    expect(practiceTaskError(neutral, task({ solution: [["fish", "sea", -1]], arrows: signed }))).toBeNull();
    expect(practiceTaskError(signed, task({ arrows: { ...neutral, weightedArrows: false } }))).toBe(
      "The practice task solution uses an arrow that the practice task's arrow settings don't offer. Please change the arrows or draw the solution again.",
    );
    expect(practiceTaskError(neutral, task({ solution: [["fish", "sea", -1]] }))).toMatch(/the study's arrow settings/);
  });

  it("starts a new task with neutral arrows, and shows a task saved before #267 with the arrows its solution uses", () => {
    expect(newPracticeTask().arrows).toEqual(neutral);
    expect(arrowsOfSolution(task())).toEqual(neutral);
    expect(arrowsOfSolution(task({ solution: [["fish", "sea", -1], ["boat", "sea", 0]] }))).toEqual({ ...neutral, negativeArrows: true, doubleHeadedArrows: true, weightedArrows: false });
  });
});

describe("fixed icon position of a Practice task (#270)", () => {
  it("is one of the positions of the Mapping screens, and a task saved before it keeps the fixed icon at the right", () => {
    for (const position of fixedIconPosition.options) {
      expect(practiceTask.parse(task({ fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" }, position } })).fixedIcon.position).toBe(position);
    }
    expect(practiceTask.safeParse(task({ fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" }, position: "middle" as never } })).success).toBe(false);
    expect(practiceTask.parse(task()).fixedIcon.position).toBeUndefined();
    expect(PRACTICE_FIXED_ICON_POSITION).toBe("right-center");
    // Stored in a new task, so it is at half the height (#347); a task without a position keeps three quarters.
    expect(newPracticeTask().fixedIcon.position).toBe("right-center");
  });
});

describe("fixed icons start, center and end (#365)", () => {
  it("have their own column and keep their height", () => {
    expect(FIXED_ICON_HEIGHTS.map((h) => fixedIconSlotPosition("start", h))).toEqual(["top-left", "left-center", "bottom-left"]);
    expect(FIXED_ICON_HEIGHTS.map((h) => fixedIconSlotPosition("center", h))).toEqual(["top-center", "center", "bottom-center"]);
    expect(FIXED_ICON_HEIGHTS.map((h) => fixedIconSlotPosition("end", h))).toEqual(["top-right", "right-center", "bottom-right"]);
    expect((["top-left", "bottom-right", "left-center", "center", "top-center"] as const).map(fixedIconHeight)).toEqual(["top", "bottom", "center", "center", "top"]);
  });

  it("are a new Mapping screen with only the end icon", () => {
    const m = newStudy().mapping1!;
    expect([m.startIcon!.image.link, m.centerIcon!.image.link, m.fixedIcon.image.link]).toEqual(["", "", "/participant/images/Y.png"]);
  });

  it("can't be saved on the same position, unless one of them has no image", () => {
    const s = newStudy();
    const m = s.mapping1!;
    m.fixedIcon.position = "right-center";
    m.startIcon = { image: { link: "/participant/images/X.png" }, position: "right-center", movable: false };
    expect(studySettings.safeParse(s).error?.issues).toContainEqual(expect.objectContaining({ path: ["mapping1", "startIcon", "position"], message: SAME_FIXED_POSITION_MESSAGE }));
    m.startIcon.position = "left-center";
    m.centerIcon = { image: { link: "/participant/images/Z.png" }, position: "left-center", movable: false };
    expect(studySettings.safeParse(s).error?.issues).toContainEqual(expect.objectContaining({ path: ["mapping1", "centerIcon", "position"], message: SAME_FIXED_POSITION_MESSAGE }));
    m.centerIcon.image.link = "";
    expect(studySettings.safeParse(s).error?.issues.filter((i) => i.message === SAME_FIXED_POSITION_MESSAGE) ?? []).toEqual([]);
  });
});

describe("bar chart axis start and end (#186)", () => {
  it("can't be equal, as the chart would have no room for an icon; a study stored with equal ones still loads", () => {
    const s = { ...newStudy(), topic: "Fish", introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    const barChart = { ...newBarChart(), title: "Catch", xTitle: "Year", yTitle: "Fish", xStart: 2020, xEnd: 2030, xStepSize: 2, yStart: 0, yEnd: 5, yStepSize: 1 };
    const issue = (b: Partial<typeof barChart>) => studySettings.safeParse({ ...s, barChart: { ...barChart, ...b } }).error?.issues[0];
    expect(barChartError(barChart)).toBeNull();
    expect(barChartError({ ...barChart, yEnd: 0 })).toBe("Bar chart Y-axis start has to be smaller than Y-axis end.");
    expect(barChartError({ ...barChart, xEnd: 2020 })).toBe("Bar chart X-axis start has to be smaller than X-axis end.");
    expect(issue({})).toBeUndefined();
    expect(issue({ yEnd: 0 })).toBeUndefined();
    expect(issue({ xEnd: 2020 })).toBeUndefined();
    expect(issue({ xEnd: 2018 })).toMatchObject({ path: ["barChart"], message: "Bar chart X-axis start has to be smaller than X-axis end." });
  });
});

describe("a new study (#402)", () => {
  it("has Mapping screen 1 on and Mapping screen 2 and the bar chart off", () => {
    const s = newStudy();
    expect(s.mapping1).not.toBeNull();
    expect(s.mapping2).toBeNull();
    expect(s.barChart).toBeNull();
  });
});

describe("instruction audio (#354)", () => {
  it("is on in a new study, and a study saved before the setting stays without it", () => {
    const s = { ...newStudy(), topic: "Fish", barChart: null, introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    expect(studySettings.parse(s).instructionAudio).toBe(true);
    delete s.instructionAudio;
    expect(studySettings.parse(s)).not.toHaveProperty("instructionAudio");
  });
});

describe("welcome and end of study message (#349)", () => {
  it("can be left empty, also as the empty paragraph of the editor", () => {
    const s = { ...newStudy(), topic: "Fish", barChart: null };
    expect(studySettings.safeParse(s).success).toBe(true);
    const empty = { ...s, introduction: { ...s.introduction, message: "<p></p>" }, thankYou: { ...s.thankYou, message: "<p></p>" } };
    expect(studySettings.safeParse(empty).success).toBe(true);
  });
});

describe("FAQ", () => {
  it("needs a question and an answer for every item", () => {
    const s = { ...newStudy(), topic: "Fish", barChart: null, introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    const withFaq = (faq: { question: string; answer: string }[]) => studySettings.safeParse({ ...s, mapping2: { ...newMapping(), faq } });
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

describe("bar chart increment", () => {
  const bars = { xStart: 2020, xEnd: 2030, xStepSize: 5, yStart: 0, yEnd: 10, yStepSize: 1 };

  it("must divide the range of the axis evenly, with the start and end in the message", () => {
    expect(barChartError(bars)).toBeNull();
    expect(barChartError({ ...bars, xStepSize: 3 })).toBe("The X-axis increment must divide the range from X-axis start to X-axis end (2020 to 2030) evenly.");
    expect(barChartError({ ...bars, yStart: 1, yStepSize: 4 })).toBe("The Y-axis increment must divide the range from Y-axis start to Y-axis end (1 to 10) evenly.");
    expect(barChartIncrementError("X", -6, 6, 4)).toBeNull();
    expect(barChartIncrementError("X", -6, 6, 5)).toBe("The X-axis increment must divide the range from X-axis start to X-axis end (-6 to 6) evenly.");
  });

  it("leaves a zero increment and a start after the end to their own messages", () => {
    expect(barChartIncrementError("X", 0, 10, 0)).toBeNull();
    expect(barChartIncrementError("X", 10, 3, 2)).toBeNull();
    expect(barChartError({ ...bars, xEnd: 2010, xStepSize: 3 })).toBe("Bar chart X-axis start has to be smaller than X-axis end.");
    expect(barChartZeroIncrementError("Y", 0)).toBe("Bar chart Y-axis increment has to be larger than zero.");
    expect(barChartZeroIncrementError("Y", 1)).toBeNull();
    expect(barChartRangeError("Y", 10, 3)).toBe("Bar chart Y-axis start has to be smaller than Y-axis end.");
    expect(barChartRangeError("Y", 3, 3)).toBe("Bar chart Y-axis start has to be smaller than Y-axis end.");
    expect(barChartRangeError("Y", 3, 4)).toBeNull();
  });

  it("is not checked in the settings of a stored study, apart from the checks it has always passed", () => {
    expect(storedBarChartError({ ...bars, xStepSize: 3 })).toBeNull();
    expect(storedBarChartError({ ...bars, yEnd: 0 })).toBeNull();
    expect(storedBarChartError({ ...bars, yEnd: -1 })).toBe("Bar chart Y-axis start has to be smaller than Y-axis end.");
    expect(storedBarChartError({ ...bars, xStepSize: 0 })).toBe("Bar chart X-axis increment has to be larger than zero.");
  });

  it("still loads from the settings of a stored study", () => {
    const s = { ...newStudy(), topic: "Fish", introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    const barChart = { ...newBarChart(), title: "Catch", xTitle: "Year", yTitle: "Fish", ...bars, xStepSize: 3 };
    expect(studySettings.safeParse({ ...s, barChart }).success).toBe(true);
    expect(studySettings.safeParse({ ...s, barChart: { ...barChart, xStepSize: 5 } }).success).toBe(true);
  });
});
