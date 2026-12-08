// The consent text, welcome message, end of study message and task reminders are HTML from the rich text
// editor of Study creation. These are the tags and attributes it produces; the API and the
// participant app sanitise to this list.

export const RICH_TEXT_TAGS = ["p", "br", "h1", "h2", "strong", "em", "u", "s", "ul", "ol", "li", "a"];
export const RICH_TEXT_ATTRIBUTES = ["href", "target", "rel"];

/**
 * Texts written before the editor are plain text with line breaks, which the reference version
 * rendered with `linebreaks-br`. The editor's HTML has no line breaks, so this keeps it as it is.
 */
export const richTextHtml = (text: string) => text.replace(/\r?\n/g, "<br>");

/**
 * A link entered by a researcher, made absolute. Without a scheme the browser treats
 * "www.example.org" as a path of the participant app, so it would open a page of the app.
 * A link with a scheme is kept, so sanitising still removes schemes such as `javascript:`;
 * "example.org:8080" has a port, not a scheme.
 */
export function absoluteUrl(link: string): string {
  const url = link.trim();
  if (url === "" || /^(https?|mailto):/i.test(url) || /^[a-z][a-z\d+.-]*:(?!\d)/i.test(url)) return url;
  return `https://${url.replace(/^\/+/, "")}`;
}

/** Whether rich text shows no text, as the editor's own check: `<p></p>`, `<p><br></p>` and `<p>&nbsp;</p>` are empty. */
export const richTextIsEmpty = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(?:x([0-9a-f]{1,5})|(\d{1,6}));/gi, (_, hex: string | undefined, dec: string | undefined) => String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)))
    .trim() === "";
