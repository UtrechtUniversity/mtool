import { newBarChart, newMapping, newStudy, type StudySettings } from "@mtool/schemas";

/** Valid study settings, based on the defaults of Study creation. */
export function validSettings(overrides: Partial<StudySettings> = {}): StudySettings {
  const draft = newStudy();
  return {
    ...draft,
    topic: "Fish stock",
    introduction: { ...draft.introduction, message: "Welcome!" },
    thankYou: { ...draft.thankYou, message: "Thank you!" },
    mapping2: newMapping(),
    barChart: {
      ...newBarChart(),
      title: "Catch",
      xTitle: "Year",
      xStart: 2020,
      xEnd: 2030,
      xStepSize: 5,
      yTitle: "Fish",
      yStart: 0,
      yEnd: 10,
      yStepSize: 1,
    },
    ...overrides,
  };
}
