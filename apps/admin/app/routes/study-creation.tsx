import {
  barChartError,
  DEFAULT_DIRECTION_ERROR_MESSAGE,
  DEFAULT_MEDIA,
  DEFAULT_PATH_ERROR_MESSAGE,
  defaultMappingIcons,
  fixedIconPosition,
  newBarChart,
  newIcon,
  newMapping,
  newStudy,
  practiceTaskError,
  studySettings,
  type BarChartDraft,
  type InstructionKind,
  type Mapping,
  type MediaEntry,
  type MediaFolder,
  type MediaType,
  type PlaceIcons,
  type PracticeTaskEntry,
  type StudyDraft,
} from "@mtool/schemas";
import cancelIcon from "@material-symbols/svg-400/outlined/cancel.svg";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Input } from "@mtool/ui/components/input";
import { Label } from "@mtool/ui/components/label";
import { createContext, useContext, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Dropdown } from "../components/dropdown";
import { FaqField, type FaqUpdate } from "../components/faq-field";
import { Checkbox, Field, TextField } from "../components/fields";
import { Container, InfoBox, Section, Title } from "../components/layout";
import { mediaItems } from "../components/media-folders";
import { useMediaUpload } from "../components/media-upload-form";
import { Modal } from "../components/modal";
import { RichTextField } from "../components/rich-text-field";
import { api, errorMessage, loadError } from "../lib/api";
import { setError, setMessage } from "../lib/store";
import type { Route } from "./+types/study-creation";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  // Requested together, so a slow connection waits for the slowest request, not for each in turn (#203).
  const lists = Promise.all([
    api.media().catch(() => [] as MediaEntry[]),
    api.folders().catch(() => [] as MediaFolder[]),
    api.practiceTasks().catch(() => [] as PracticeTaskEntry[]),
  ]);
  if (!params.id) {
    const [media, folders, practiceTasks] = await lists;
    return { media, folders, practiceTasks, id: null, draft: newStudy() };
  }
  try {
    const [[media, folders, practiceTasks], study] = await Promise.all([lists, api.study(params.id)]);
    return { media, folders, practiceTasks, id: study.id, draft: study.settings as StudyDraft };
  } catch (err) {
    const message = loadError(err, "Error: Could not fetch study.");
    if (message) setError(message);
    const [media, folders, practiceTasks] = await lists;
    return { media, folders, practiceTasks, id: null, draft: newStudy() };
  }
}

/** Name shown for a media link (`link-to-name` in view_helper.cljs): uploaded media or a default icon. */
function linkToName(link: string, media: MediaEntry[]): string | undefined {
  const own = media.find((m) => m.link === link);
  if (own) return own.name;
  for (const icon of defaultMappingIcons()) {
    if (icon.image.link === link || icon.audio?.link === link) return icon.name;
  }
  return undefined;
}

// Bulma's `.tile.notification` and the column layout of the icon rows in the reference version.
const panel = "mb-6 rounded-md bg-secondary px-6 py-5";
const iconRow = "mb-3 grid grid-cols-12 items-center gap-3";

type Update = (f: (d: StudyDraft) => StudyDraft) => void;

// The media pickers show the researcher's folders as submenus.
const Folders = createContext<MediaFolder[]>([]);

function MediaSlot({ label, link, defaultLink, type, media, onChange }: { label: string; link: string; defaultLink: string; type: MediaType; media: MediaEntry[]; onChange: (link: string) => void }) {
  const folders = useContext(Folders);
  const current = link === defaultLink ? "Default" : (linkToName(link, media) ?? "Default");
  return (
    <Field label={label}>
      <Dropdown
        ariaLabel={label}
        label={current}
        items={[
          { key: "default", label: "Default", onSelect: () => onChange(defaultLink) },
          ...mediaItems(
            media.filter((m) => m.type === type),
            folders,
            (m) => onChange(m.link),
          ),
        ]}
      />
    </Field>
  );
}

const INSTRUCTION_LABELS: Record<InstructionKind, string> = { video: "Video", text: "Text", none: "None" };

const PLACE_ICONS_LABELS: Record<PlaceIcons, string> = { drag: "Drag and drop", click: "Click to select" };

/** The choice of an instruction step (#31): its video slot, a rich text or nothing. */
interface Instruction {
  label: string;
  kind: InstructionKind;
  text: string;
  setKind: (kind: InstructionKind) => void;
  // The editor keeps its first onChange, so this must not close over the draft.
  setText: (text: string) => void;
}

function InstructionField({ instruction: i, showWarning, children }: { instruction: Instruction; showWarning: boolean; children: React.ReactNode }) {
  return (
    <>
      <Field label={i.label} help="Shown to participants before the screen: a video, a text, or nothing, so the step is skipped.">
        <Dropdown
          ariaLabel={i.label}
          label={INSTRUCTION_LABELS[i.kind]}
          items={(Object.keys(INSTRUCTION_LABELS) as InstructionKind[]).map((kind) => ({ key: kind, label: INSTRUCTION_LABELS[kind], onSelect: () => i.setKind(kind) }))}
        />
      </Field>
      {i.kind === "video" && children}
      {i.kind === "text" && <RichTextField label={`${i.label} text`} required showWarning={showWarning} value={i.text} onChange={i.setText} />}
    </>
  );
}

function MappingSection({
  n,
  mapping,
  media,
  showWarning,
  onChange,
  onReminder,
  onFaq,
}: {
  n: 1 | 2;
  mapping: Mapping;
  showWarning: boolean;
  media: MediaEntry[];
  onChange: (m: Mapping) => void;
  // The editor keeps its first onChange, so the reminder needs an update that does not close over `mapping`.
  onReminder: (reminder: string) => void;
  onFaq: FaqUpdate;
}) {
  const folders = useContext(Folders);
  const images = media.filter((m) => m.type === "image");
  const audios = media.filter((m) => m.type === "audio");
  const fixedLink = mapping.fixedIcon.image.link;
  const fixedLabel = fixedLink === "" ? "None" : fixedLink === DEFAULT_MEDIA.fixedIconImage ? "Y" : (linkToName(fixedLink, media) ?? "None");
  const setFixed = (patch: Partial<Mapping["fixedIcon"]>) => onChange({ ...mapping, fixedIcon: { ...mapping.fixedIcon, ...patch } });
  const start = mapping.startIcon ?? { image: { link: "" }, position: "left-center" as const, movable: false };
  const startLink = start.image.link;
  const startLabel = startLink === "" ? "None" : startLink === DEFAULT_MEDIA.startIconImage ? "X" : (linkToName(startLink, media) ?? "None");
  const setStart = (patch: Partial<Mapping["fixedIcon"]>) => onChange({ ...mapping, startIcon: { ...start, ...patch } });
  const samePosition = startLink !== "" && fixedLink !== "" && start.position === mapping.fixedIcon.position;
  const sameImage = startLink !== "" && startLink === fixedLink;
  const setIcon = (i: number, icon: Mapping["icons"][number]) => onChange({ ...mapping, icons: mapping.icons.map((x, j) => (j === i ? icon : x)) });
  // Participants get one icon per name, so a second icon with the same name would hide the first.
  const setImage = (i: number, link: string, name: string) => {
    if (mapping.icons.some((x, j) => j !== i && x.name === name)) return setError(`Mapping Screen ${n} already has an icon named "${name}". Please choose a different image.`);
    setIcon(i, { ...mapping.icons[i]!, image: { link }, name });
  };

  return (
    <article className={panel} aria-label={`Mapping Screen ${n}`}>
      <Title className="text-xl">Mapping Screen {n}</Title>
      <RichTextField
        label="Task reminder"
        help="Optional. Opens as a pop-up when the screen opens; participants can reopen it with a button."
        value={mapping.reminder ?? ""}
        onChange={onReminder}
      />
      <FaqField screen={n} faq={mapping.faq ?? []} showWarning={showWarning} onChange={onFaq} />
      <Field label="Fixed icon?">
        <Dropdown
          ariaLabel={`Fixed icon of Mapping Screen ${n}`}
          label={fixedLabel}
          items={[
            { key: "none", label: "None", onSelect: () => setFixed({ image: { link: "" }, name: undefined }) },
            { key: "y", label: "Y", onSelect: () => setFixed({ image: { link: DEFAULT_MEDIA.fixedIconImage }, name: undefined }) },
            ...mediaItems(images, folders, (m) => setFixed({ image: { link: m.link }, name: m.name })),
          ]}
        />
      </Field>
      <Field label="Fixed icon position?">
        <Dropdown
          ariaLabel={`Fixed icon position of Mapping Screen ${n}`}
          label={mapping.fixedIcon.position}
          items={fixedIconPosition.options.map((p) => ({ key: p, label: p, onSelect: () => setFixed({ position: p }) }))}
        />
      </Field>
      <Field label="Fixed icon movable?" help="Select to let participants move the fixed icon. They cannot remove it.">
        <Checkbox
          label="Movable"
          ariaLabel={`Fixed icon of Mapping Screen ${n} movable`}
          checked={mapping.fixedIcon.movable}
          onChange={(movable) => setFixed({ movable })}
        />
      </Field>
      <Field
        label="Start icon?"
        help={
          sameImage
            ? "The start icon and the fixed icon can't have the same image."
            : "Optional. The start point of the model; the fixed icon is then the end point. Participants see both marked as Start and End."
        }
        warning={sameImage && showWarning}
      >
        <Dropdown
          ariaLabel={`Start icon of Mapping Screen ${n}`}
          label={startLabel}
          items={[
            { key: "none", label: "None", onSelect: () => setStart({ image: { link: "" }, name: undefined }) },
            { key: "x", label: "X", onSelect: () => setStart({ image: { link: DEFAULT_MEDIA.startIconImage }, name: undefined }) },
            ...mediaItems(images, folders, (m) => setStart({ image: { link: m.link }, name: m.name })),
          ]}
        />
      </Field>
      {startLink !== "" && (
        <>
          <Field label="Start icon position?" help={samePosition ? "The start icon and the fixed icon can't have the same position." : undefined} warning={samePosition && showWarning}>
            <Dropdown
              ariaLabel={`Start icon position of Mapping Screen ${n}`}
              label={start.position}
              items={fixedIconPosition.options.map((p) => ({ key: p, label: p, onSelect: () => setStart({ position: p }) }))}
            />
          </Field>
          <Field label="Start icon movable?" help="Select to let participants move the start icon. They cannot remove it.">
            <Checkbox label="Movable" ariaLabel={`Start icon of Mapping Screen ${n} movable`} checked={start.movable} onChange={(movable) => setStart({ movable })} />
          </Field>
        </>
      )}
      <Field
        label="Arrow direction?"
        help="Select to refuse arrows that point to the start icon or away from the fixed icon, with the message set for the study. With both icons, participants can only continue once arrows lead from the start icon to the fixed icon."
      >
        <Checkbox
          label="Check the direction of arrows"
          ariaLabel={`Check the direction of arrows on Mapping Screen ${n}`}
          checked={!!mapping.directionCheck}
          onChange={(directionCheck) => onChange({ ...mapping, directionCheck })}
        />
      </Field>
      <Field label="Randomize icons?" help="Select to shuffle the icon order for each session.">
        <Checkbox
          label="Randomize"
          ariaLabel={`Randomize icons of Mapping Screen ${n}`}
          checked={!!mapping.randomizedIcons}
          onChange={(randomizedIcons) => onChange({ ...mapping, randomizedIcons })}
        />
      </Field>
      <div className={iconRow}>
        <Label className="col-span-1 font-bold text-heading">Use?</Label>
        <Label className="col-span-3 font-bold text-heading">Image file</Label>
        <Label className="col-span-3 font-bold text-heading">Audio explanation (optional)</Label>
        <Label className="col-span-4 font-bold text-heading">Label on hover (optional)</Label>
      </div>
      {mapping.icons.map((icon, i) => (
        <div className={iconRow} key={i} aria-label={`Icon ${i + 1} of Mapping Screen ${n}`} role="group">
          <div className="col-span-1">
            <Checkbox ariaLabel={`Use icon ${i + 1}`} checked={icon.use} onChange={(use) => setIcon(i, { ...icon, use })} />
          </div>
          <div className="col-span-3">
            <Dropdown
              ariaLabel={`Image of icon ${i + 1}`}
              label={linkToName(icon.image.link, media) ?? "None"}
              items={[
                {
                  key: "default",
                  label: "Default",
                  items: defaultMappingIcons().map((d) => ({ key: d.name, label: d.name, onSelect: () => setImage(i, d.image.link, d.name) })),
                },
                ...mediaItems(images, folders, (m) => setImage(i, m.link, m.name)),
              ]}
            />
          </div>
          <div className="col-span-3">
            <Dropdown
              ariaLabel={`Audio of icon ${i + 1}`}
              label={icon.audio ? (linkToName(icon.audio.link, media) ?? "None") : "None"}
              items={[
                {
                  key: "none",
                  label: "None",
                  onSelect: () => setIcon(i, { name: icon.name, image: icon.image, use: icon.use, label: icon.label }),
                },
                {
                  key: "default",
                  label: "Default",
                  items: defaultMappingIcons().map((d) => ({ key: d.name, label: d.name, onSelect: () => setIcon(i, { ...icon, audio: d.audio }) })),
                },
                ...mediaItems(audios, folders, (m) => setIcon(i, { ...icon, audio: { link: m.link } })),
              ]}
            />
          </div>
          <div className="col-span-4">
            <Input type="text" aria-label={`Label of icon ${i + 1}`} maxLength={100} value={icon.label ?? ""} onChange={(e) => setIcon(i, { ...icon, label: e.target.value })} />
          </div>
          <div className="col-span-1">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete icon ${i + 1}`} onClick={() => onChange({ ...mapping, icons: mapping.icons.filter((_, j) => j !== i) })}>
              <Icon icon={cancelIcon} className="size-6" />
            </Button>
          </div>
        </div>
      ))}
      <Section className="flex justify-center">
        <Button type="button" size="sm" onClick={() => onChange({ ...mapping, icons: [...mapping.icons, newIcon()] })}>
          Add icon
        </Button>
      </Section>
    </article>
  );
}

function BarChartSection({ barChart, media, showWarning, onChange }: { barChart: BarChartDraft; media: MediaEntry[]; showWarning: boolean; onChange: (b: BarChartDraft) => void }) {
  const folders = useContext(Folders);
  const images = media.filter((m) => m.type === "image");
  const iconLabel = barChart.image.link === DEFAULT_MEDIA.barChartImage ? "Default" : (linkToName(barChart.image.link, media) ?? "Default");
  const text = (key: "title" | "xTitle" | "yTitle", label: string) => {
    const warn = showWarning && barChart[key].trim() === "";
    return (
      <Field label={label} help="Required." warning={warn}>
        <Input type="text" aria-label={label} aria-invalid={warn || undefined} value={barChart[key]} onChange={(e) => onChange({ ...barChart, [key]: e.target.value })} />
      </Field>
    );
  };
  const number = (key: "xStart" | "xEnd" | "xStepSize" | "yStart" | "yEnd" | "yStepSize", label: string, min?: number) => {
    const value = barChart[key];
    const warn = showWarning && value === null;
    return (
      <Field label={label} help="Required." warning={warn}>
        <Input
          type="number"
          aria-invalid={warn || undefined}
          min={min}
          aria-label={label}
          value={value ?? ""}
          onChange={(e) => {
            const parsed = Number.parseInt(e.target.value, 10);
            onChange({ ...barChart, [key]: Number.isNaN(parsed) ? null : parsed });
          }}
        />
      </Field>
    );
  };

  return (
    <article className={panel} aria-label="Bar Chart">
      <Title className="text-xl">Bar Chart</Title>
      <InfoBox>Please be aware that the size of the icon adapts to the number of increments. That is, many increments will result in very small icons in the bar chart.</InfoBox>
      <Field label="Icon">
        <Dropdown
          ariaLabel="Bar chart icon"
          label={iconLabel}
          items={[
            { key: "default", label: "Default", onSelect: () => onChange({ ...barChart, image: { link: DEFAULT_MEDIA.barChartImage } }) },
            ...mediaItems(images, folders, (m) => onChange({ ...barChart, image: { link: m.link } })),
          ]}
        />
      </Field>
      {text("title", "Title")}
      {text("xTitle", "X-Axis Title")}
      {number("xStart", "X-Axis Start")}
      {number("xEnd", "X-Axis End")}
      {number("xStepSize", "X-Axis Increment", 0)}
      {text("yTitle", "Y-Axis Title")}
      {number("yStart", "Y-Axis Start")}
      {number("yEnd", "Y-Axis End")}
      {number("yStepSize", "Y-Axis Increment", 0)}
    </article>
  );
}

function UploadDialog({ onUploaded, onClose }: { onUploaded: (entry: MediaEntry) => void; onClose: () => void }) {
  const { fields, upload, busy, canUpload } = useMediaUpload({ folders: useContext(Folders) });
  const [error, setUploadError] = useState<string | null>(null);
  // An upload cannot be aborted, so a dismissed dialog's result would close a newer one.
  const close = () => !busy && onClose();

  async function submit() {
    setUploadError(null);
    const result = await upload();
    if (!result) return;
    if ("error" in result) return setUploadError(result.error);
    onUploaded(result.entry);
  }

  return (
    <Modal
      title="New Media"
      onClose={close}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!canUpload} onClick={() => void submit()}>
            Upload media
          </Button>
        </>
      }
    >
      {/* The notification bar of the page is hidden behind the dialog. */}
      {error && (
        <div className="mb-4 rounded-md bg-destructive px-6 py-5 text-white" role="alert">
          {error}
        </div>
      )}
      {fields}
    </Modal>
  );
}

export default function StudyCreation({ loaderData }: Route.ComponentProps) {
  const { id, practiceTasks } = loaderData;
  const [media, setMedia] = useState<MediaEntry[]>(loaderData.media);
  const [uploading, setUploading] = useState(false);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<StudyDraft>(loaderData.draft);
  const [showWarning, setShowWarning] = useState(false);
  // After a refused save the page scrolls to the first marked field, instead of leaving the researcher to look for it.
  const [scrollToWarning, setScrollToWarning] = useState(0);
  useEffect(() => {
    if (scrollToWarning) document.querySelector("[data-warning]")?.scrollIntoView({ block: "center" });
  }, [scrollToWarning]);
  const update: Update = (f) => setDraft((d) => f(d));
  const set = (patch: Partial<StudyDraft>) => update((d) => ({ ...d, ...patch }));
  const hasMapping = !!draft.mapping1 || !!draft.mapping2;
  const signed = draft.positiveArrows && draft.negativeArrows;

  async function save() {
    const b = draft.barChart;
    if (b && b.xStart !== null && b.xEnd !== null && b.xStepSize !== null && b.yStart !== null && b.yEnd !== null && b.yStepSize !== null) {
      const error = barChartError({ xStart: b.xStart, xEnd: b.xEnd, xStepSize: b.xStepSize, yStart: b.yStart, yEnd: b.yEnd, yStepSize: b.yStepSize });
      if (error) return setError(error);
    }
    const task = practiceTasks.find((t) => t.id === draft.practice.taskId)?.task;
    const taskError = hasMapping && draft.practice.activated && task && practiceTaskError(draft, task);
    if (taskError) return setError(taskError);
    const parsed = studySettings.safeParse(draft);
    if (!parsed.success) {
      setShowWarning(true);
      setScrollToWarning((n) => n + 1);
      const named = parsed.error.issues.find((i) => i.path.join(".").endsWith("startIcon.position") || i.path.at(-1) === "faq");
      if (named) return setError(named.message);
      return setError(id ? "Error: Could not update study." : "Error: Could not create study. Make sure fields are correctly set.");
    }
    try {
      if (id) {
        await api.updateStudy(id, parsed.data);
        setMessage("Study updated successfully.");
      } else {
        await api.createStudy(parsed.data);
        setMessage("Study created successfully.");
      }
      navigate("/study/overview");
    } catch (err) {
      setShowWarning(true);
      setScrollToWarning((n) => n + 1);
      setError(errorMessage(err, id ? "Error: Could not update study." : "Error: Could not create study. Make sure fields are correctly set."));
    }
  }

  const slots: { label: string; link: string; defaultLink: string; type: MediaType; set: (link: string) => void; instruction?: Instruction }[] = [
    {
      label: "Welcome audio",
      link: draft.introduction.audio.link,
      defaultLink: DEFAULT_MEDIA.introductionAudio,
      type: "audio",
      set: (link) => update((d) => ({ ...d, introduction: { ...d.introduction, audio: { link } } })),
    },
  ];
  if (hasMapping) {
    slots.push(
      {
        label: "Introduction video mental model practice task",
        link: draft.introduction.video.link,
        defaultLink: DEFAULT_MEDIA.introductionVideo,
        type: "video",
        set: (link) => update((d) => ({ ...d, introduction: { ...d.introduction, video: { link } } })),
        instruction: {
          label: "Instruction before the practice task",
          kind: draft.introduction.instruction ?? "video",
          text: draft.introduction.instructionText ?? "",
          setKind: (instruction) => update((d) => ({ ...d, introduction: { ...d.introduction, instruction } })),
          setText: (instructionText) => update((d) => ({ ...d, introduction: { ...d.introduction, instructionText } })),
        },
      },
      {
        label: "Practice audio",
        link: draft.practice.audio.link,
        defaultLink: DEFAULT_MEDIA.practiceAudio,
        type: "audio",
        set: (link) => update((d) => ({ ...d, practice: { ...d.practice, audio: { link } } })),
      },
    );
    if (draft.practice.failFeedback === "audio") {
      slots.push({
        label: "Practice fail audio",
        link: draft.practice.failAudio.link,
        defaultLink: DEFAULT_MEDIA.practiceFailAudio,
        type: "audio",
        set: (link) => update((d) => ({ ...d, practice: { ...d.practice, failAudio: { link } } })),
      });
    }
  }
  const mappingSlot = (n: 1 | 2, key: "video" | "audio", label: string) => {
    const m = n === 1 ? draft.mapping1 : draft.mapping2;
    if (!m) return;
    const setMapping = (patch: Partial<Mapping>) =>
      update((d) => {
        const current = n === 1 ? d.mapping1 : d.mapping2;
        return current ? { ...d, [`mapping${n}`]: { ...current, ...patch } } : d;
      });
    slots.push({
      label,
      link: m[key].link,
      defaultLink: key === "video" ? DEFAULT_MEDIA.mappingVideo : DEFAULT_MEDIA.mappingAudio,
      type: key,
      set: (link) => setMapping({ [key]: { link } }),
      ...(key === "video"
        ? {
            instruction: {
              label: `Instruction before Mapping screen ${n}`,
              kind: m.instruction ?? "video",
              text: m.instructionText ?? "",
              setKind: (instruction) => setMapping({ instruction }),
              setText: (instructionText) => setMapping({ instructionText }),
            },
          }
        : {}),
    });
  };
  mappingSlot(1, "video", "Icon explanation video");
  mappingSlot(2, "video", "Second icon explanation video");
  mappingSlot(1, "audio", "Mapping screen 1 audio");
  mappingSlot(2, "audio", "Mapping screen 2 audio");
  if (draft.barChart) {
    slots.push(
      {
        label: "Bar chart tutorial video",
        link: draft.barChart.video.link,
        defaultLink: DEFAULT_MEDIA.barChartVideo,
        type: "video",
        set: (link) => update((d) => (d.barChart ? { ...d, barChart: { ...d.barChart, video: { link } } } : d)),
      },
      {
        label: "Bar chart screen audio",
        link: draft.barChart.audio.link,
        defaultLink: DEFAULT_MEDIA.barChartAudio,
        type: "audio",
        set: (link) => update((d) => (d.barChart ? { ...d, barChart: { ...d.barChart, audio: { link } } } : d)),
      },
    );
  }
  slots.push({
    label: "Thank you audio",
    link: draft.thankYou.audio.link,
    defaultLink: DEFAULT_MEDIA.thankYouAudio,
    type: "audio",
    set: (link) => update((d) => ({ ...d, thankYou: { ...d.thankYou, audio: { link } } })),
  });

  return (
    <Folders.Provider value={loaderData.folders}>
      <Section>
        <Container>
          <Section className="px-0">
            <Title className="mb-0">{id ? loaderData.draft.topic : "Study creation"}</Title>
          </Section>
          <InfoBox>You can create new studies here. Media you upload here can be selected right away and also appear in Media overview.</InfoBox>
          <div className="mt-6 flex justify-center">
            <Button type="button" onClick={() => setUploading(true)}>
              Upload media
            </Button>
          </div>
          <Section className="px-0">
            <TextField label="Name" required showWarning={showWarning} value={draft.topic} onChange={(topic) => set({ topic })} />
            <TextField label="Description" multiline value={draft.description} onChange={(description) => set({ description })} />
            <RichTextField label="Consent Text" value={draft.consentText} onChange={(consentText) => set({ consentText })} />
            <TextField
              label="Link to external consent page"
              placeholder="https://"
              help="Optional. Start the link with https://, for example https://www.example.org. Without it, https:// is added when the study is saved."
              value={draft.consentLink}
              onChange={(consentLink) => set({ consentLink })}
            />
            <RichTextField
              label="Welcome message"
              required
              showWarning={showWarning}
              value={draft.introduction.message}
              onChange={(message) => update((d) => ({ ...d, introduction: { ...d.introduction, message } }))}
            />
            <RichTextField
              label="End of study message"
              required
              showWarning={showWarning}
              value={draft.thankYou.message}
              onChange={(message) => update((d) => ({ ...d, thankYou: { ...d.thankYou, message } }))}
            />
            <TextField
              label="Survey"
              placeholder="https://link-to-my-survey.org"
              help="Optional. Enter the survey URL. You also need to set this up in your survey software to copy over the participant ID. The participant ID will be appended automatically; use {USER_ID} to place it elsewhere in the link, e.g. https://link-to-my-survey.org/?participant={USER_ID}"
              value={draft.survey}
              onChange={(survey) => set({ survey })}
            />
            <Field label="Screens" help="At least one required." warning={showWarning && !hasMapping && !draft.barChart}>
              <Checkbox label="Mapping screen 1" checked={!!draft.mapping1} onChange={(on) => set({ mapping1: on ? newMapping() : null })} />
              <Checkbox label="Mapping screen 2" checked={!!draft.mapping2} onChange={(on) => set({ mapping2: on ? newMapping() : null })} />
              <Checkbox label="Bar chart screen" checked={!!draft.barChart} onChange={(on) => set({ barChart: on ? newBarChart() : null })} />
            </Field>
            {hasMapping && (
              <Field label="Arrows" help="At least one required.">
                {/* As in the reference version, "neutral" and "positive and negative" exclude each other. */}
                <Checkbox label="neutral" checked={!signed} onChange={() => set({ positiveArrows: true, negativeArrows: false })} />
                <Checkbox label="positive and negative" checked={signed} onChange={(on) => set({ positiveArrows: true, negativeArrows: on })} />
                <Checkbox label="double-headed" checked={draft.doubleHeadedArrows} onChange={(doubleHeadedArrows) => set({ doubleHeadedArrows })} />
              </Field>
            )}
            {hasMapping && (
              <Field
                label="Arrow strength"
                help="Select to let participants choose an arrow strength of 1, 2 or 3. Otherwise every arrow has strength 1, or -1 for a negative arrow."
              >
                <Checkbox label="weighted arrows" checked={draft.weightedArrows} onChange={(weightedArrows) => set({ weightedArrows })} />
              </Field>
            )}
            {hasMapping && (
              <Field
                label="Placing icons"
                help="How participants put icons from the left panel onto the Mapping screens and the Practice task: by dragging them, or by clicking an icon and then a spot. They can always move icons on the canvas by dragging."
              >
                <Dropdown
                  ariaLabel="Placing icons"
                  label={PLACE_ICONS_LABELS[draft.placeIcons ?? "drag"]}
                  items={(Object.keys(PLACE_ICONS_LABELS) as PlaceIcons[]).map((placeIcons) => ({ key: placeIcons, label: PLACE_ICONS_LABELS[placeIcons], onSelect: () => set({ placeIcons }) }))}
                />
              </Field>
            )}
            {hasMapping && (
              <Field label="Custom concepts" help="Select to let participants create and name their own concepts on the Mapping screens, besides the icons.">
                <Checkbox label="Allow participants to create custom concepts" checked={!!draft.customIcons} onChange={(customIcons) => set({ customIcons })} />
              </Field>
            )}
            {hasMapping && (
              <Field
                label="Zoom"
                help="Select to let participants zoom the Mapping screens with the mouse wheel. They can always zoom with the zoom buttons and with a pinch on a touchpad or tablet."
              >
                <Checkbox label="Zoom with the mouse wheel" checked={draft.wheelZoom !== false} onChange={(wheelZoom) => set({ wheelZoom })} />
              </Field>
            )}
            <Field
              label="Instruction audio"
              help="Select to play the audio of each screen automatically when it opens. Otherwise participants hear it only after they turn the sound on. Participants can always turn it on or off."
            >
              <Checkbox label="Play instruction audio automatically" checked={!!draft.instructionAudio} onChange={(instructionAudio) => set({ instructionAudio })} />
            </Field>
            {hasMapping && (
              <>
                <TextField
                  label="Wrong direction message"
                  placeholder={DEFAULT_DIRECTION_ERROR_MESSAGE}
                  help="Shown when a participant draws an arrow to the start icon or away from the fixed icon. Leave empty for the default text."
                  value={draft.directionErrorMessage ?? ""}
                  onChange={(directionErrorMessage) => set({ directionErrorMessage })}
                />
                <TextField
                  label="Missing path message"
                  placeholder={DEFAULT_PATH_ERROR_MESSAGE}
                  help="Shown when a participant continues before arrows lead from the start icon to the fixed icon. Leave empty for the default text."
                  value={draft.pathErrorMessage ?? ""}
                  onChange={(pathErrorMessage) => set({ pathErrorMessage })}
                />
              </>
            )}
            <Field label="Skip practice" help="Select to skip the practice stage.">
              <Checkbox label="Skip it" checked={!draft.practice.activated} onChange={(skip) => update((d) => ({ ...d, practice: { ...d.practice, activated: !skip } }))} />
            </Field>
            {hasMapping && draft.practice.activated && (
              <>
                <Field label="Practice wrong answer" help="What participants get when their practice answer is wrong.">
                  <Dropdown
                    ariaLabel="Practice wrong answer"
                    label={draft.practice.failFeedback === "audio" ? "Play fail audio" : "Show warning text"}
                    items={[
                      { key: "audio", label: "Play fail audio", onSelect: () => update((d) => ({ ...d, practice: { ...d.practice, failFeedback: "audio" } })) },
                      { key: "text", label: "Show warning text", onSelect: () => update((d) => ({ ...d, practice: { ...d.practice, failFeedback: "text" } })) },
                    ]}
                  />
                </Field>
                {draft.practice.failFeedback === "text" && (
                  <TextField
                    label="Practice warning text"
                    required
                    multiline
                    showWarning={showWarning}
                    value={draft.practice.failText}
                    onChange={(failText) => update((d) => ({ ...d, practice: { ...d.practice, failText } }))}
                  />
                )}
                <TextField
                  label="Practice help text"
                  multiline
                  help="Optional. Participants can open it with a Help button on the practice task."
                  value={draft.practice.helpText ?? ""}
                  onChange={(helpText) => update((d) => ({ ...d, practice: { ...d.practice, helpText } }))}
                />
                <Field
                  label="Practice task"
                  help={
                    <>
                      The default practice task, or one of your own with your icons and solution. <Link to="/practice/overview">Manage your practice tasks</Link>.
                    </>
                  }
                >
                  <Dropdown
                    ariaLabel="Practice task"
                    label={practiceTasks.find((t) => t.id === draft.practice.taskId)?.name ?? "Default"}
                    items={[
                      { key: "default", label: "Default", onSelect: () => update((d) => ({ ...d, practice: { ...d.practice, taskId: undefined } })) },
                      ...practiceTasks.map((t) => ({
                        key: t.id,
                        label: t.name,
                        onSelect: () => update((d) => ({ ...d, practice: { ...d.practice, taskId: t.id } })),
                      })),
                    ]}
                  />
                </Field>
              </>
            )}
          </Section>
          <Section className="px-0">
            <Title className="text-xl">Videos And Audio</Title>
            {slots.map((s) => {
              const slot = <MediaSlot key={s.label} label={s.label} link={s.link} defaultLink={s.defaultLink} type={s.type} media={media} onChange={s.set} />;
              return s.instruction ? (
                <InstructionField key={s.label} instruction={s.instruction} showWarning={showWarning}>
                  {slot}
                </InstructionField>
              ) : (
                slot
              );
            })}
          </Section>
          {draft.mapping1 && (
            <MappingSection
              n={1}
              mapping={draft.mapping1}
              media={media}
              showWarning={showWarning}
              onChange={(mapping1) => set({ mapping1 })}
              onReminder={(reminder) => update((d) => (d.mapping1 ? { ...d, mapping1: { ...d.mapping1, reminder } } : d))}
              onFaq={(f) => update((d) => (d.mapping1 ? { ...d, mapping1: { ...d.mapping1, faq: f(d.mapping1.faq ?? []) } } : d))}
            />
          )}
          {draft.mapping2 && (
            <MappingSection
              n={2}
              mapping={draft.mapping2}
              media={media}
              showWarning={showWarning}
              onChange={(mapping2) => set({ mapping2 })}
              onReminder={(reminder) => update((d) => (d.mapping2 ? { ...d, mapping2: { ...d.mapping2, reminder } } : d))}
              onFaq={(f) => update((d) => (d.mapping2 ? { ...d, mapping2: { ...d.mapping2, faq: f(d.mapping2.faq ?? []) } } : d))}
            />
          )}
          {draft.barChart && <BarChartSection barChart={draft.barChart} media={media} showWarning={showWarning} onChange={(barChart) => set({ barChart })} />}
          <Section className="flex justify-end gap-3 px-0">
            <Button type="button" variant="destructive" onClick={() => navigate("/study/overview")}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void save()}>
              {id ? "Update study" : "Create study"}
            </Button>
          </Section>
        </Container>
        {uploading && (
          <UploadDialog
            onClose={() => setUploading(false)}
            onUploaded={(entry) => {
              setMedia((m) => [...m, entry]);
              setUploading(false);
              setMessage(`File successfully uploaded! "${entry.name}" can now be selected.`);
            }}
          />
        )}
      </Section>
    </Folders.Provider>
  );
}
