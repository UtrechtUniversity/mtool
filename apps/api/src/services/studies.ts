import { absoluteUrl, RICH_TEXT_ATTRIBUTES, RICH_TEXT_TAGS, type Mapping, type StudySettings } from "@mtool/schemas";
import sanitizeHtml from "sanitize-html";

export const sanitizeStudyHtml = (html: string) =>
  sanitizeHtml(html, {
    allowedTags: RICH_TEXT_TAGS,
    allowedAttributes: { a: RICH_TEXT_ATTRIBUTES },
    allowedSchemes: ["http", "https", "mailto"],
    // A new tab keeps the participant's place in the study.
    transformTags: {
      a: (tagName, attribs) => {
        const href = absoluteUrl(attribs.href ?? "");
        if (!/^(https?|mailto):/i.test(href)) return { tagName, attribs };
        return { tagName, attribs: { ...attribs, href, target: "_blank", rel: attribs.rel ?? "noopener noreferrer" } };
      },
    },
  });

const sanitizeInstruction = <T extends { instructionText?: string }>(step: T): T =>
  step.instructionText === undefined ? step : { ...step, instructionText: sanitizeStudyHtml(step.instructionText) };

const sanitizeMapping = (m: Mapping | null) =>
  m &&
  sanitizeInstruction({
    ...m,
    ...(m.reminder !== undefined && { reminder: sanitizeStudyHtml(m.reminder) }),
    ...(m.faq !== undefined && { faq: m.faq.map((f) => ({ ...f, answer: sanitizeStudyHtml(f.answer) })) }),
  });

export function sanitizeStudySettings(s: StudySettings): StudySettings {
  return {
    ...s,
    consentText: sanitizeStudyHtml(s.consentText),
    consentLink: absoluteUrl(s.consentLink),
    survey: absoluteUrl(s.survey),
    introduction: sanitizeInstruction({ ...s.introduction, message: sanitizeStudyHtml(s.introduction.message) }),
    thankYou: { ...s.thankYou, message: sanitizeStudyHtml(s.thankYou.message) },
    mapping1: sanitizeMapping(s.mapping1),
    mapping2: sanitizeMapping(s.mapping2),
  };
}

/**
 * Stores the current name of an uploaded fixed icon image where the study has none yet, so
 * renaming the media later doesn't change what participants get and the export (#24).
 */
export function withIconNames(s: StudySettings, imageNames: ReadonlyMap<string, string>): StudySettings {
  const named = <T extends { image: { link: string }; name?: string }>(icon: T): T => {
    const name = imageNames.get(icon.image.link);
    return icon.name === undefined && name !== undefined ? { ...icon, name } : icon;
  };
  const mapping = (m: Mapping | null) =>
    m && { ...m, fixedIcon: named(m.fixedIcon), ...(m.startIcon && { startIcon: named(m.startIcon) }), ...(m.centerIcon && { centerIcon: named(m.centerIcon) }) };
  return { ...s, mapping1: mapping(s.mapping1), mapping2: mapping(s.mapping2) };
}

/** The name of a duplicated study, as in Surya's code: "X (Copy)", then "X (Copy 2)" and so on. */
export function copyName(topic: string, taken: ReadonlySet<string>): string {
  const base = topic.replace(/ \(Copy(?: \d+)?\)$/, "");
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${base} (Copy)` : `${base} (Copy ${n})`;
    if (!taken.has(name)) return name;
  }
}
