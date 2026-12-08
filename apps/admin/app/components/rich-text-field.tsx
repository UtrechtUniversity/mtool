import boldIcon from "@material-symbols/svg-400/outlined/format_bold.svg";
import clearIcon from "@material-symbols/svg-400/outlined/format_clear.svg";
import h1Icon from "@material-symbols/svg-400/outlined/format_h1.svg";
import h2Icon from "@material-symbols/svg-400/outlined/format_h2.svg";
import italicIcon from "@material-symbols/svg-400/outlined/format_italic.svg";
import bulletListIcon from "@material-symbols/svg-400/outlined/format_list_bulleted.svg";
import orderedListIcon from "@material-symbols/svg-400/outlined/format_list_numbered.svg";
import underlineIcon from "@material-symbols/svg-400/outlined/format_underlined.svg";
import linkIcon from "@material-symbols/svg-400/outlined/link.svg";
import strikeIcon from "@material-symbols/svg-400/outlined/strikethrough_s.svg";
import { absoluteUrl, richTextHtml } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { cn } from "@mtool/ui/lib/utils";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Field } from "./fields";

// The formats of the Quill editor of the reference version (headings 1 and 2, bold, italic,
// underline, strike, clear), plus lists and links.
const extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2] },
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    trailingNode: false,
    link: { openOnClick: false },
  }),
];

type Format = { label: string; icon: string; active: (e: Editor) => boolean; toggle: (e: Editor) => void };

const formats: Format[] = [
  { label: "Heading 1", icon: h1Icon, active: (e) => e.isActive("heading", { level: 1 }), toggle: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { label: "Heading 2", icon: h2Icon, active: (e) => e.isActive("heading", { level: 2 }), toggle: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { label: "Bold", icon: boldIcon, active: (e) => e.isActive("bold"), toggle: (e) => e.chain().focus().toggleBold().run() },
  { label: "Italic", icon: italicIcon, active: (e) => e.isActive("italic"), toggle: (e) => e.chain().focus().toggleItalic().run() },
  { label: "Underline", icon: underlineIcon, active: (e) => e.isActive("underline"), toggle: (e) => e.chain().focus().toggleUnderline().run() },
  { label: "Strikethrough", icon: strikeIcon, active: (e) => e.isActive("strike"), toggle: (e) => e.chain().focus().toggleStrike().run() },
  { label: "Bulleted list", icon: bulletListIcon, active: (e) => e.isActive("bulletList"), toggle: (e) => e.chain().focus().toggleBulletList().run() },
  { label: "Numbered list", icon: orderedListIcon, active: (e) => e.isActive("orderedList"), toggle: (e) => e.chain().focus().toggleOrderedList().run() },
  {
    label: "Link",
    icon: linkIcon,
    active: (e) => e.isActive("link"),
    toggle: (e) => {
      const href = window.prompt("Link URL, starting with https://", (e.getAttributes("link").href as string | undefined) ?? "https://");
      if (href === null) return;
      const chain = e.chain().focus().extendMarkRange("link");
      if (href.trim() === "" || href.trim() === "https://") chain.unsetLink().run();
      else chain.setLink({ href: absoluteUrl(href) }).run();
    },
  },
  { label: "Clear formatting", icon: clearIcon, active: () => false, toggle: (e) => e.chain().focus().unsetAllMarks().clearNodes().run() },
];

function Toolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({ editor, selector: ({ editor: e }) => formats.map((f) => f.active(e)) });
  return (
    <div role="toolbar" className="flex flex-wrap gap-1 border-b border-input p-1">
      {formats.map((f, i) => (
        <Button key={f.label} type="button" variant="ghost" size="icon-sm" title={f.label} aria-label={f.label} aria-pressed={active[i]} className="aria-pressed:bg-accent" onMouseDown={(e) => e.preventDefault()} onClick={() => f.toggle(editor)}>
          <Icon icon={f.icon} className="size-5" />
        </Button>
      ))}
    </div>
  );
}

/** A rich text field (`vh/rich-text-field` of the reference version); the value is HTML, or "" when there is no text. */
export function RichTextField(props: { label: string; value: string; onChange: (v: string) => void; required?: boolean; showWarning?: boolean; help?: string }) {
  const warn = !!props.required && !!props.showWarning && props.value.trim() === "";
  // With deps the editor is not updated with new options on every render, which drops fast typing.
  const editor = useEditor(
    {
      extensions,
      content: richTextHtml(props.value),
      editorProps: {
        attributes: {
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": props.label,
          class: "rich-text min-h-24 px-3 py-2 outline-none",
        },
      },
      onUpdate: ({ editor: e }) => props.onChange(e.getText().trim() === "" ? "" : e.getHTML()),
    },
    [props.label],
  );
  return (
    <Field label={props.label} help={props.help ?? (props.required ? "Required." : "Optional.")} warning={warn}>
      <div
        aria-invalid={warn || undefined}
        className={cn(
          "w-full rounded-md border border-input bg-background text-base shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
          warn && "border-destructive ring-destructive/20",
        )}
      >
        {editor && <Toolbar editor={editor} />}
        <EditorContent editor={editor} />
      </div>
    </Field>
  );
}
