import { BUTTON_LABELS, DEFAULT_DIRECTION_ERROR_MESSAGE, DEFAULT_MEDIA, DEFAULT_PATH_ERROR_MESSAGE, newPracticeTask, SAME_FIXED_IMAGE_MESSAGE, studySettings, type PracticeTask } from "@mtool/schemas";
import { describe, expect, it } from "vitest";
import { validSettings } from "../fixtures.ts";
import { toParticipantStudy } from "./participant-study.ts";
import { copyName, sanitizeStudyHtml, sanitizeStudySettings, withIconNames } from "./studies.ts";

describe("copyName", () => {
  it("numbers copies as Surya's code does", () => {
    expect(copyName("Fish", new Set(["Fish"]))).toBe("Fish (Copy)");
    expect(copyName("Fish", new Set(["Fish", "Fish (Copy)"]))).toBe("Fish (Copy 2)");
    expect(copyName("Fish (Copy)", new Set(["Fish", "Fish (Copy)", "Fish (Copy 2)"]))).toBe("Fish (Copy 3)");
    expect(copyName("Fish (Copy 2)", new Set(["Fish", "Fish (Copy 2)"]))).toBe("Fish (Copy)");
  });
});

describe("sanitizeStudyHtml", () => {
  it("keeps what the editor produces", () => {
    const html =
      '<h1>Title</h1><h2>Sub</h2><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s><br>next</p><ul><li><p>one</p></li></ul><ol><li><p>two</p></li></ol>' +
      '<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.org">link</a></p>';
    expect(sanitizeStudyHtml(html)).toBe(html.replace("<br>", "<br />"));
  });

  it("removes scripts, event handlers and javascript: links", () => {
    const clean = sanitizeStudyHtml(
      '<p>Hi<script>alert(1)</script></p><img src=x onerror="alert(1)"><p onclick="alert(1)">x</p><a href="javascript:alert(1)">y</a><a href="JaVaScRiPt:alert(1)">z</a>',
    );
    expect(clean).toBe("<p>Hi</p><p>x</p><a>y</a><a>z</a>");
  });

  it("keeps plain text", () => {
    expect(sanitizeStudyHtml("Line one\nLine two")).toBe("Line one\nLine two");
  });

  it("makes links absolute and opens them in a new tab", () => {
    expect(sanitizeStudyHtml('<p><a href="www.m-tool.org">M-Tool</a></p>')).toBe(
      '<p><a href="https://www.m-tool.org" target="_blank" rel="noopener noreferrer">M-Tool</a></p>',
    );
    expect(sanitizeStudyHtml('<a href="mailto:info@example.org" target="_self">mail</a>')).toBe(
      '<a href="mailto:info@example.org" target="_blank" rel="noopener noreferrer">mail</a>',
    );
  });
});

describe("researcher links", () => {
  it("get https:// on save", () => {
    const s = validSettings();
    s.consentLink = "www.pik-potsdam.de";
    s.survey = "survey.example/start?participant={USER_ID}";
    const clean = sanitizeStudySettings(s);
    expect(clean.consentLink).toBe("https://www.pik-potsdam.de");
    expect(clean.survey).toBe("https://survey.example/start?participant={USER_ID}");
  });

  it("get https:// for the participant app when saved before", () => {
    const s = validSettings();
    s.consentLink = " www.pik-potsdam.de ";
    s.survey = "survey.example/start";
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map());
    expect(p.consentLink).toBe("https://www.pik-potsdam.de");
    expect(p.survey).toBe("https://survey.example/start");
  });
});

describe("task reminder", () => {
  it("is sanitised like the other study texts", () => {
    const s = validSettings();
    s.mapping1!.reminder = '<p><strong>Connect</strong> the icons<script>alert(1)</script></p>';
    const clean = sanitizeStudySettings(s);
    expect(clean.mapping1!.reminder).toBe("<p><strong>Connect</strong> the icons</p>");
    expect(clean.mapping2).not.toHaveProperty("reminder");
  });

  it("is empty for the participant app when a screen has none", () => {
    const s = validSettings();
    s.mapping1!.reminder = "<p>Connect the icons</p>";
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map());
    expect(p.mapping1!.reminder).toBe("<p>Connect the icons</p>");
    expect(p.mapping2!.reminder).toBe("");
  });

  it("no longer passes the button text of #205 to the participant app (#243)", () => {
    const s = validSettings();
    s.mapping1!.reminderLabel = "Aufgabe";
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map());
    expect(p.mapping1).not.toHaveProperty("reminderLabel");
  });
});

describe("fixed and start icon names (#24)", () => {
  const sea = "/api/files/a/sea.png";
  const start = "/api/files/a/start.png";
  const withIcons = () => {
    const s = validSettings();
    s.mapping1!.fixedIcon = { ...s.mapping1!.fixedIcon, image: { link: sea } };
    s.mapping1!.startIcon = { image: { link: start }, position: "left-center", movable: false };
    return s;
  };

  it("stores the current media name of an uploaded image and keeps a stored one", () => {
    const named = withIconNames(withIcons(), new Map([[sea, "sea"], [start, "harbour"]]));
    expect(named.mapping1!.fixedIcon.name).toBe("sea");
    expect(named.mapping1!.startIcon!.name).toBe("harbour");
    const renamed = withIconNames(named, new Map([[sea, "Ocean"], [start, "Port"]]));
    expect(renamed.mapping1!.fixedIcon.name).toBe("sea");
    expect(renamed.mapping1!.startIcon!.name).toBe("harbour");
  });

  it("stores no name for a default image", () => {
    const s = validSettings();
    expect(withIconNames(s, new Map([[sea, "sea"]])).mapping1!.fixedIcon.name).toBeUndefined();
  });

  it("gives the participant app the stored name, also after the media was renamed", () => {
    const named = withIconNames(withIcons(), new Map([[sea, "sea"], [start, "harbour"]]));
    const p = toParticipantStudy(crypto.randomUUID(), named, new Map([[sea, "Ocean"], [start, "Port"]]));
    expect(p.mapping1!.fixedIconName).toBe("sea");
    expect(p.mapping1!.startIconName).toBe("harbour");
  });

  it("gives the participant app the current media name for a study saved before names were stored", () => {
    const p = toParticipantStudy(crypto.randomUUID(), withIcons(), new Map([[sea, "Ocean"]]));
    expect(p.mapping1!.fixedIconName).toBe("Ocean");
  });
});

describe("FAQ", () => {
  it("sanitises the answers like the other study texts and passes the questions in their order", () => {
    const s = validSettings();
    s.mapping1!.faq = [
      { question: "How do I draw an arrow?", answer: "<p>Click <strong>an arrow</strong><script>alert(1)</script></p>" },
      { question: "Can I remove an icon?", answer: "<p>Use the bin.</p>" },
    ];
    const clean = sanitizeStudySettings(s);
    expect(clean.mapping1!.faq![0]!.answer).toBe("<p>Click <strong>an arrow</strong></p>");
    const p = toParticipantStudy(crypto.randomUUID(), clean, new Map());
    expect(p.mapping1!.faq!.map((f) => f.question)).toEqual(["How do I draw an arrow?", "Can I remove an icon?"]);
    expect(p.mapping2!.faq).toEqual([]);
  });
});

describe("icon label", () => {
  it("is passed to the participant app, empty for an icon without one", () => {
    const s = validSettings();
    s.mapping1!.icons[0]!.label = "Fish stock in the North Sea";
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map());
    expect(p.mapping1!.icons[0]!.label).toBe("Fish stock in the North Sea");
    expect(p.mapping1!.icons[1]!.label).toBe("");
  });

  it("is optional and at most 100 characters", () => {
    const s = validSettings();
    expect(studySettings.safeParse(s).success).toBe(true);
    s.mapping1!.icons[0]!.label = "x".repeat(100);
    expect(studySettings.safeParse(s).success).toBe(true);
    s.mapping1!.icons[0]!.label = "x".repeat(101);
    expect(studySettings.safeParse(s).success).toBe(false);
  });
});

describe("instruction step", () => {
  it("is the video for studies saved before the choice", () => {
    const p = toParticipantStudy(crypto.randomUUID(), validSettings(), new Map());
    expect(p.introduction).toEqual({ instruction: "video", instructionText: "" });
    expect(p.mapping1).toMatchObject({ instruction: "video", instructionText: "" });
  });

  it("passes a sanitised text, and none", () => {
    const s = validSettings();
    s.introduction = { ...s.introduction, instruction: "text", instructionText: '<p onclick="alert(1)">Read this</p><script>alert(1)</script>' };
    s.mapping1 = { ...s.mapping1!, instruction: "none", instructionText: "<p>Not shown</p>" };
    const p = toParticipantStudy(crypto.randomUUID(), sanitizeStudySettings(s), new Map());
    expect(p.introduction).toEqual({ instruction: "text", instructionText: "<p>Read this</p>" });
    expect(p.mapping1).toMatchObject({ instruction: "none", instructionText: "" });
  });

  it("needs a text when the text is chosen", () => {
    const s = validSettings();
    s.mapping1 = { ...s.mapping1!, instruction: "text", instructionText: "" };
    expect(studySettings.safeParse(s).error?.issues[0]?.path).toEqual(["mapping1", "instructionText"]);
    s.mapping1.instruction = "none";
    expect(studySettings.safeParse(s).success).toBe(true);
  });

  it("needs no introduction text when the Practice task does not run", () => {
    const s = validSettings();
    s.introduction = { ...s.introduction, instruction: "text", instructionText: "" };
    s.practice.activated = true;
    expect(studySettings.safeParse(s).error?.issues[0]?.path).toEqual(["introduction", "instructionText"]);
    s.practice.activated = false;
    expect(studySettings.safeParse(s).success).toBe(true);
  });
});

describe("instruction audio", () => {
  it("is off for studies saved before the setting", () => {
    const s = validSettings();
    delete s.instructionAudio;
    expect(toParticipantStudy(crypto.randomUUID(), s, new Map()).instructionAudio).toBe(false);
    expect(toParticipantStudy(crypto.randomUUID(), { ...validSettings(), instructionAudio: true }, new Map()).instructionAudio).toBe(true);
  });
});

describe("start icon and direction check (#36)", () => {
  it("are absent for the participant app in studies saved before them, with the default messages", () => {
    const s = validSettings();
    delete s.mapping1!.startIcon;
    delete s.mapping1!.directionCheck;
    delete s.directionErrorMessage;
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map());
    expect(p.mapping1).toMatchObject({ startIcon: "", directionCheck: false });
    expect(p.directionErrorMessage).toBe(DEFAULT_DIRECTION_ERROR_MESSAGE);
  });

  it("are passed with the upload name of the start image and the study's messages", () => {
    const s = validSettings({ directionErrorMessage: "Wrong way", pathErrorMessage: "" });
    s.mapping1 = { ...s.mapping1!, startIcon: { image: { link: "/media/a/start.png" }, position: "top-left", movable: true }, directionCheck: true };
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map([["/media/a/start.png", "Home"]]));
    expect(p.mapping1).toMatchObject({ startIcon: "/media/a/start.png", startIconName: "Home", startIconPosition: "top-left", startIconMovable: true, directionCheck: true });
    expect(p.directionErrorMessage).toBe("Wrong way");
    expect(p.pathErrorMessage).toBe(DEFAULT_PATH_ERROR_MESSAGE);
  });

  it("accepts a start icon at the height of the end icon, as they are at the left and right (#365)", () => {
    const s = validSettings();
    s.mapping1 = { ...s.mapping1!, startIcon: { image: { link: DEFAULT_MEDIA.startIconImage }, position: "left-center", movable: false } };
    expect(s.mapping1.fixedIcon.position).toBe("right-center");
    expect(studySettings.safeParse(s).success).toBe(true);
  });

  it("refuses a start icon with the image of the fixed icon, which would give both the same name", () => {
    const s = validSettings();
    s.mapping1 = { ...s.mapping1!, startIcon: { image: { link: s.mapping1!.fixedIcon.image.link }, position: "top-left", movable: false } };
    expect(studySettings.safeParse(s).error?.issues[0]?.path).toEqual(["mapping1", "startIcon", "image"]);
  });
});

describe("center icon (#365)", () => {
  it("is absent for the participant app in studies saved before it", () => {
    const s = validSettings();
    delete s.mapping1!.centerIcon;
    expect(toParticipantStudy(crypto.randomUUID(), s, new Map()).mapping1).toMatchObject({ centerIcon: "", centerIconName: "", centerIconPosition: "center", centerIconMovable: false });
  });

  it("is passed with the upload name of its image, and keeps that name on save", () => {
    const s = validSettings();
    s.mapping1 = { ...s.mapping1!, centerIcon: { image: { link: "/media/a/tree.png" }, position: "top-center", movable: true } };
    const names = new Map([["/media/a/tree.png", "Tree"]]);
    expect(toParticipantStudy(crypto.randomUUID(), s, names).mapping1).toMatchObject({ centerIcon: "/media/a/tree.png", centerIconName: "Tree", centerIconPosition: "top-center", centerIconMovable: true });
    expect(withIconNames(s, names).mapping1!.centerIcon!.name).toBe("Tree");
  });

  it("refuses a center icon with the image of the start or end icon", () => {
    const s = validSettings();
    s.mapping1 = { ...s.mapping1!, centerIcon: { image: { link: s.mapping1!.fixedIcon.image.link }, position: "center", movable: false } };
    expect(studySettings.safeParse(s).error?.issues[0]).toMatchObject({ path: ["mapping1", "centerIcon", "image"], message: SAME_FIXED_IMAGE_MESSAGE });
    s.mapping1.fixedIcon = { ...s.mapping1.fixedIcon, image: { link: "" } };
    expect(studySettings.safeParse(s).success).toBe(true);
    s.mapping1.startIcon = { image: { link: s.mapping1.centerIcon!.image.link }, position: "left-center", movable: false };
    expect(studySettings.safeParse(s).error?.issues[0]?.path).toEqual(["mapping1", "centerIcon", "image"]);
  });
});

describe("randomized icons (#68)", () => {
  it("are off for studies saved before the setting, and passed on per screen with the researcher's order", () => {
    const s = validSettings();
    delete s.mapping1!.randomizedIcons;
    s.mapping2 = { ...s.mapping2!, randomizedIcons: true };
    const p = toParticipantStudy(crypto.randomUUID(), s, new Map());
    expect(p.mapping1!.randomizedIcons).toBe(false);
    expect(p.mapping2!.randomizedIcons).toBe(true);
    expect(p.mapping2!.icons.map((i) => i.name)).toEqual(s.mapping2.icons.filter((i) => i.use).map((i) => i.name));
  });
});

describe("zooming with the mouse wheel (#242)", () => {
  it("is on for studies saved before the setting, and off when the researcher turned it off", () => {
    const s = validSettings();
    delete s.wheelZoom;
    expect(studySettings.safeParse(s).success).toBe(true);
    expect(toParticipantStudy(crypto.randomUUID(), s, new Map()).wheelZoom).toBe(true);
    expect(toParticipantStudy(crypto.randomUUID(), { ...validSettings(), wheelZoom: false }, new Map()).wheelZoom).toBe(false);
  });
});

describe("arrows of a saved Practice task (#267)", () => {
  it("go to the participant app, and a task saved before them has none, so it offers the study's arrows", () => {
    const task: PracticeTask = { ...newPracticeTask(), arrows: { positiveArrows: true, negativeArrows: false, doubleHeadedArrows: true, weightedArrows: false } };
    expect(toParticipantStudy(crypto.randomUUID(), validSettings(), new Map(), task).practice.task?.arrows).toEqual({
      usePositiveArrows: true,
      useNegativeArrows: false,
      useDoubleHeadedArrows: true,
      useWeightedArrows: false,
    });
    delete task.arrows;
    expect(toParticipantStudy(crypto.randomUUID(), validSettings(), new Map(), task).practice.task?.arrows).toBeUndefined();
  });
});

describe("fixed icon position of a saved Practice task (#270)", () => {
  it("goes to the participant app, and a task saved before it has none, so participants get the fixed icon where it was", () => {
    const task: PracticeTask = { ...newPracticeTask(), fixedIcon: { name: "sea", image: { link: "/api/files/a/sea.png" }, position: "top-left" } };
    expect(toParticipantStudy(crypto.randomUUID(), validSettings(), new Map(), task).practice.task?.fixedIconPosition).toBe("top-left");
    delete task.fixedIcon.position;
    expect(toParticipantStudy(crypto.randomUUID(), validSettings(), new Map(), task).practice.task?.fixedIconPosition).toBeUndefined();
  });
});

describe("placing icons (#28)", () => {
  it("is by dragging for studies saved before the setting, also with the old Drag arrows setting, and by clicking when the researcher chose it", () => {
    const s = validSettings();
    delete s.placeIcons;
    const parsed = studySettings.parse({ ...s, dragArrows: true });
    expect(parsed).not.toHaveProperty("dragArrows");
    expect(toParticipantStudy(crypto.randomUUID(), parsed, new Map()).placeIcons).toBe("drag");
    expect(toParticipantStudy(crypto.randomUUID(), { ...validSettings(), placeIcons: "click" }, new Map()).placeIcons).toBe("click");
    expect(studySettings.safeParse({ ...validSettings(), placeIcons: "both" }).success).toBe(false);
  });
});

describe("hover labels of the right panel (#300)", () => {
  it("are the defaults in studies saved before them", () => {
    const s = validSettings();
    delete s.buttonLabels;
    expect(studySettings.safeParse(s).success).toBe(true);
    expect(toParticipantStudy(crypto.randomUUID(), s, new Map()).buttonLabels).toEqual(BUTTON_LABELS);
  });

  it("are the researcher's texts, with the default for an empty field", () => {
    const parsed = studySettings.parse(validSettings({ buttonLabels: { replay: " Wiederholen ", negativeArrow2: "Negativer Pfeil, Stärke 2", bin: "" } }));
    const p = toParticipantStudy(crypto.randomUUID(), parsed, new Map());
    expect(p.buttonLabels).toMatchObject({ replay: "Wiederholen", negativeArrow2: "Negativer Pfeil, Stärke 2", bin: "Delete", question: "Play audio for an icon", faq: "FAQ" });
  });

  it("refuses a label longer than 100 characters", () => {
    expect(studySettings.safeParse(validSettings({ buttonLabels: { replay: "x".repeat(101) } })).success).toBe(false);
  });
});
