import { absoluteUrl, buttonLabelsWithDefaults, DEFAULT_DIRECTION_ERROR_MESSAGE, DEFAULT_PATH_ERROR_MESSAGE, type InstructionKind, type Mapping, type ParticipantMapping, type ParticipantStudy, type PracticeTask, type StudySettings } from "@mtool/schemas";

const isSet = (s: string) => s.trim() !== "";

const instructionOf = (step: { instruction?: InstructionKind; instructionText?: string }) => ({
  instruction: step.instruction ?? "video",
  instructionText: step.instruction === "text" ? (step.instructionText ?? "") : "",
});

/** Uploaded image names by link, to name a fixed icon as the researcher named it at upload. */
export type ImageNames = ReadonlyMap<string, string>;

function participantMapping(m: Mapping | null, imageNames: ImageNames): ParticipantMapping | null {
  if (!m) return null;
  // Icons are keyed by name in the reference version (`icon-map` in participant.clj): a later
  // icon with the same name replaces an earlier one.
  const byName = new Map<string, ParticipantMapping["icons"][number]>();
  for (const icon of m.icons.filter((i) => i.use)) {
    byName.set(icon.name, { name: icon.name, image: icon.image.link, audio: icon.audio?.link ?? "", label: icon.label ?? "" });
  }
  return {
    audio: m.audio.link,
    video: m.video.link,
    ...instructionOf(m),
    icons: [...byName.values()],
    fixedIcon: m.fixedIcon.image.link,
    fixedIconName: m.fixedIcon.name ?? imageNames.get(m.fixedIcon.image.link) ?? "",
    fixedIconPosition: m.fixedIcon.position,
    reminder: m.reminder ?? "",
    faq: m.faq ?? [],
    fixedIconMovable: m.fixedIcon.movable,
    startIcon: m.startIcon?.image.link ?? "",
    startIconName: m.startIcon ? (m.startIcon.name ?? imageNames.get(m.startIcon.image.link) ?? "") : "",
    startIconPosition: m.startIcon?.position ?? "left-center",
    startIconMovable: m.startIcon?.movable ?? false,
    centerIcon: m.centerIcon?.image.link ?? "",
    centerIconName: m.centerIcon ? (m.centerIcon.name ?? imageNames.get(m.centerIcon.image.link) ?? "") : "",
    centerIconPosition: m.centerIcon?.position ?? "center",
    centerIconMovable: m.centerIcon?.movable ?? false,
    directionCheck: m.directionCheck ?? false,
    randomizedIcons: m.randomizedIcons ?? false,
  };
}

/** The study as the participant app needs it (`adjust-settings` in participant.clj), with the saved Practice task it refers to. */
export function toParticipantStudy(id: string, s: StudySettings, imageNames: ImageNames, task: PracticeTask | null = null): ParticipantStudy {
  return {
    id,
    title: s.topic,
    welcome: s.introduction.message,
    thanks: s.thankYou.message,
    // Studies saved before links were made absolute on save.
    survey: absoluteUrl(s.survey),
    consentText: s.consentText,
    consentLink: absoluteUrl(s.consentLink),
    useConsent: isSet(s.consentText) || isSet(s.consentLink),
    usePositiveArrows: s.positiveArrows,
    useNegativeArrows: s.negativeArrows,
    useDoubleHeadedArrows: s.doubleHeadedArrows,
    useWeightedArrows: s.weightedArrows,
    customIcons: s.customIcons ?? false,
    wheelZoom: s.wheelZoom ?? true,
    placeIcons: s.placeIcons ?? "drag",
    directionErrorMessage: s.directionErrorMessage || DEFAULT_DIRECTION_ERROR_MESSAGE,
    pathErrorMessage: s.pathErrorMessage || DEFAULT_PATH_ERROR_MESSAGE,
    buttonLabels: buttonLabelsWithDefaults(s.buttonLabels),
    mapping1: participantMapping(s.mapping1, imageNames),
    mapping2: participantMapping(s.mapping2, imageNames),
    barChart: s.barChart && {
      title: s.barChart.title,
      xTitle: s.barChart.xTitle,
      xStart: s.barChart.xStart,
      xEnd: s.barChart.xEnd,
      xStepSize: s.barChart.xStepSize,
      yTitle: s.barChart.yTitle,
      yStart: s.barChart.yStart,
      yEnd: s.barChart.yEnd,
      yStepSize: s.barChart.yStepSize,
      image: s.barChart.image.link,
      audio: s.barChart.audio.link,
      video: s.barChart.video.link,
    },
    practice: {
      audio: s.practice.audio.link,
      failAudio: s.practice.failAudio.link,
      failFeedback: s.practice.failFeedback,
      failText: s.practice.failText,
      activated: s.practice.activated,
      helpText: s.practice.helpText ?? "",
      task: task
        ? {
            icons: task.icons.map((i) => ({ name: i.name, image: i.image.link, audio: i.audio?.link ?? "", label: "" })),
            fixedIcon: task.fixedIcon.image.link,
            fixedIconName: task.fixedIcon.name,
            fixedIconPosition: task.fixedIcon.position,
            positions: task.positions,
            solution: task.solution,
            arrows: task.arrows && {
              usePositiveArrows: task.arrows.positiveArrows,
              useNegativeArrows: task.arrows.negativeArrows,
              useDoubleHeadedArrows: task.arrows.doubleHeadedArrows,
              useWeightedArrows: task.arrows.weightedArrows,
            },
          }
        : null,
    },
    introductionVideo: s.introduction.video.link,
    introduction: instructionOf(s.introduction),
    instructionAudio: s.instructionAudio ?? false,
    welcomeAudio: s.introduction.audio.link,
    // Left out rather than empty, so studies already on a device don't count as changed (#366).
    consentAudio: s.consentAudio?.link,
    thankYouAudio: s.thankYou.audio.link,
  };
}
