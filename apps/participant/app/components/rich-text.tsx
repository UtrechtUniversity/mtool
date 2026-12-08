import { absoluteUrl, RICH_TEXT_ATTRIBUTES, RICH_TEXT_TAGS, richTextHtml } from "@mtool/schemas";
import { cn } from "@mtool/ui/lib/utils";
import DOMPurify from "dompurify";

// Texts saved before links were made absolute on save get the same treatment here; a new tab keeps
// the participant's place in the study. Without a window, as when the build prerenders the app, DOMPurify has no hooks.
if (DOMPurify.isSupported) {
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    const href = node.getAttribute("href");
    if (node.tagName !== "A" || href === null) return;
    node.setAttribute("href", absoluteUrl(href));
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  });
}

/** A text of the rich text editor. The API sanitises it on save; texts saved before are sanitised here. */
export function RichText({ html, className }: { html: string; className?: string }) {
  const clean = DOMPurify.sanitize(richTextHtml(html), { ALLOWED_TAGS: RICH_TEXT_TAGS, ALLOWED_ATTR: RICH_TEXT_ATTRIBUTES });
  return <div className={cn("rich-text", className)} dangerouslySetInnerHTML={{ __html: clean }} />;
}
