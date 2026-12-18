import cancelIcon from "@material-symbols/svg-400/outlined/cancel.svg";
import { canvasSettings, MappingCanvas, PRACTICE_HELP_WINDOW, practiceHelpSvg, relativeToMappingArea, type ArrowFlags, type MappingSnapshot } from "@mtool/mapping";
import { arrowOffered, arrowsOfSolution, fixedIconPosition, PRACTICE_FIXED_ICON_POSITION, type MediaEntry, type MediaFolder, type PracticeTask } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Label } from "@mtool/ui/components/label";
import { useEffect, useRef, useState } from "react";
import { Dropdown } from "./dropdown";
import { Checkbox, Field } from "./fields";
import { mediaItems } from "./media-folders";
import { MediaUploadDialog } from "./media-upload-dialog";
import { InfoBox, Section, Title } from "./layout";

// The seven positions of #270; the top and bottom in the middle are for the center icon of the Mapping screens (#365).
const PRACTICE_POSITIONS = fixedIconPosition.options.filter((p) => p !== "top-center" && p !== "bottom-center");

const iconRow = "mb-3 grid grid-cols-12 items-center gap-3";

type TaskUpdate = (f: (t: PracticeTask) => PracticeTask) => void;

/** The factors of the canvas in their order: the icons, then the fixed icon. */
const factorNames = (t: Pick<PracticeTask, "icons" | "fixedIcon">) => [...t.icons.map((i) => i.name), ...(t.fixedIcon.image.link ? [t.fixedIcon.name] : [])];

/** The task with an icon renamed in its positions and solution, so a new image for an icon keeps where it is and its arrows. */
function renamed(t: PracticeTask, from: string, to: string): PracticeTask {
  if (from === to || factorNames(t).filter((n) => n === from).length !== 1 || factorNames(t).includes(to)) return t;
  const name = (n: string) => (n === from ? to : n);
  return {
    ...t,
    positions: Object.fromEntries(Object.entries(t.positions).map(([n, p]) => [name(n), p])),
    solution: t.solution.map(([a, b, w]) => [name(a), name(b), w]),
  };
}

/**
 * Where the icons are and the drawn arrows, to store in the task. Arrows of `t` that the canvas doesn't offer are not drawn,
 * so they are kept while their icons stay on the canvas and no drawn arrow joins the same icons.
 */
function drawingOf(canvas: MappingCanvas, arrows: ArrowFlags, t: PracticeTask): Pick<PracticeTask, "positions" | "solution"> {
  const layout = canvas.layout();
  const cs = canvasSettings(layout.width, layout.height);
  const placed = layout.icons.filter((i) => i.fixed || i.x > cs.leftSideWidth);
  const positions = Object.fromEntries(placed.map((i) => [i.name, relativeToMappingArea(cs, i)]));
  const drawn = canvas.result();
  const joined = new Set(drawn.flatMap(([a, b]) => [`${a}\u0000${b}`, `${b}\u0000${a}`]));
  const hidden = t.solution.filter(([a, b, w]) => !arrowOffered(settingsOf(arrows), w) && positions[a] && positions[b] && !joined.has(`${a}\u0000${b}`));
  return { positions, solution: [...drawn, ...hidden] };
}

const settingsOf = (f: ArrowFlags) => ({
  positiveArrows: f.usePositiveArrows,
  negativeArrows: f.useNegativeArrows,
  doubleHeadedArrows: f.useDoubleHeadedArrows,
  weightedArrows: f.useWeightedArrows,
});

/**
 * The stored task as a snapshot of this canvas; arrows of icons no longer in the task are left out. The fixed icon stays
 * at its position, where participants get it, so the help image shows it there too (#270).
 */
function snapshotOf(t: PracticeTask, canvas: MappingCanvas): MappingSnapshot {
  const { width, height } = canvas.layout();
  const cs = canvasSettings(width, height);
  const names = factorNames(t);
  return {
    width,
    height,
    icons: names.map((n) => {
      const p = t.fixedIcon.image.link && n === t.fixedIcon.name ? undefined : t.positions[n];
      return p ? { x: cs.leftSideWidth + p.x * cs.availableWidth, y: p.y * cs.h } : null;
    }),
    connections: t.solution.flatMap(([from, to, weight]) => {
      const a = names.indexOf(from);
      const b = names.indexOf(to);
      return a < 0 || b < 0 ? [] : [[a, b, weight] as [number, number, number]];
    }),
  };
}

/**
 * The researcher draws the solution on the participants' Practice task screen. The canvas is made
 * again when the icons or arrows change, with the icons and arrows drawn so far.
 */
function SolutionCanvas({ task, arrows, onChange }: { task: PracticeTask; arrows: ArrowFlags; onChange: TaskUpdate }) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(task);
  const update = useRef(onChange);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    latest.current = task;
    update.current = onChange;
  });
  const setup = JSON.stringify({ icons: task.icons, fixedIcon: task.fixedIcon, arrows });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const { icons, fixedIcon, arrows } = JSON.parse(setup) as Pick<PracticeTask, "icons" | "fixedIcon"> & { arrows: ArrowFlags };
    const canvasEl = document.createElement("canvas");
    el.replaceChildren(canvasEl);
    delete el.dataset.ready;
    let alive = true;
    // The canvas reports each icon and arrow it restores; storing those halfway states would drop arrows it hasn't restored yet.
    let restoring = true;
    const store = () => alive && !restoring && update.current((t) => ({ ...t, ...drawingOf(canvas, arrows, t) }));
    // The ratio of the help image, so the drawing area shows the solution as participants see it there (#283).
    // A hidden page has no width; its canvas is laid out when the page is shown.
    let width = el.clientWidth || PRACTICE_HELP_WINDOW.width;
    const size = () => ({ width, height: Math.round((width * PRACTICE_HELP_WINDOW.height) / PRACTICE_HELP_WINDOW.width) });
    const canvas: MappingCanvas = new MappingCanvas(canvasEl, {
      ...size(),
      mappingType: "practiceMapping",
      icons: icons.map((i) => ({ name: i.name, image: i.image.link, audio: i.audio?.link ?? "" })),
      fixedIcon: fixedIcon.image.link,
      fixedIconName: fixedIcon.name,
      fixedIconPosition: fixedIcon.position,
      // Participants get the fixed icon at its position, so moving it here would make the help image show it elsewhere (#270).
      fixedIconMovable: false,
      ownPractice: true,
      arrows,
      showPrevious: false,
      onNext: () => {},
      onPrevious: () => {},
      onReplay: () => {},
      onChange: store,
      onMove: store,
      playAudio: (src) => void new Audio(src).play().catch(() => undefined),
    });
    setFailed(false);
    // A snapshot that doesn't fit the canvas is not restored; storing the empty canvas then would erase the solution.
    canvas.ready
      .then(async () => {
        const snapshot = snapshotOf(latest.current, canvas);
        const fits = snapshot.icons.length === canvas.layout().icons.length;
        if (fits) await canvas.restore(snapshot);
        restoring = false;
        if (fits) store();
        // Until then the stored solution can still replace what is drawn, so the e2e tests wait for this.
        if (alive) el.dataset.ready = "true";
      })
      .catch(() => alive && setFailed(true));
    const observer = new ResizeObserver(() => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      void canvas.resize(size().width, size().height).catch(() => undefined);
    });
    observer.observe(el);
    return () => {
      alive = false;
      observer.disconnect();
      canvas.dispose();
    };
  }, [setup]);

  return (
    <>
      <div ref={host} className="w-full overflow-hidden rounded-md border bg-white" data-testid="practice-solution-canvas" />
      {failed && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          An image of the practice task could not be loaded. Please choose another image.
        </p>
      )}
    </>
  );
}

/** Practice task editor (#26, #66): the arrows, the icons, the fixed icon and the expected solution of a saved Practice task. */
export function PracticeTaskEditor({
  task,
  media,
  folders,
  onChange,
  onUploaded,
}: {
  task: PracticeTask;
  media: MediaEntry[];
  folders: MediaFolder[];
  onChange: TaskUpdate;
  onUploaded: (entry: MediaEntry) => void;
}) {
  const [uploading, setUploading] = useState(false);
  // A task saved before #267 offers the study's arrows until the researcher chooses some; until then it shows the arrows its solution had when loaded.
  const [shown] = useState(() => arrowsOfSolution(task));
  const settings = task.arrows ?? shown;
  const setArrows = (patch: Partial<typeof settings>) => onChange((t) => ({ ...t, arrows: { ...(t.arrows ?? shown), ...patch } }));
  const signed = settings.positiveArrows && settings.negativeArrows;
  const arrows: ArrowFlags = {
    usePositiveArrows: settings.positiveArrows,
    useNegativeArrows: settings.negativeArrows,
    useDoubleHeadedArrows: settings.doubleHeadedArrows,
    useWeightedArrows: settings.weightedArrows,
  };
  const images = media.filter((m) => m.type === "image");
  const audios = media.filter((m) => m.type === "audio");
  const nameOf = (link: string) => media.find((m) => m.link === link)?.name;
  const setIcon = (i: number, icon: PracticeTask["icons"][number]) =>
    onChange((t) => ({ ...renamed(t, t.icons[i]?.name ?? "", icon.name), icons: t.icons.map((x, j) => (j === i ? icon : x)) }));
  // Icons are named after their image, so each image can be used once.
  const unused = images.filter((m) => !factorNames(task).includes(m.name));
  // An image of another icon would give two icons one name: the canvas then puts both where that name is placed.
  const choices = (own: string) => images.filter((m) => m.name === own || !factorNames(task).includes(m.name));
  const addIcon = () =>
    onChange((t) => {
      const image = images.find((m) => !factorNames(t).includes(m.name));
      return image ? { ...t, icons: [...t.icons, { name: image.name, image: { link: image.link } }] } : t;
    });

  return (
    <article className="mb-6 rounded-md bg-secondary px-6 py-5" aria-label="Practice Task">
      <Title className="text-xl">Practice Task</Title>
      <InfoBox>
        <p>
          <strong>Create your own practice task</strong>
        </p>
        <p>
          Participants use the practice task to learn how M-Tool works before the main task. Instead of the standard practice task, you can build your own, using
          icons and audio from your study. This takes three steps:
        </p>
        <ol className="mb-4 list-decimal pl-6">
          <li>Choose the icons. Select the images participants will work with. You can add an audio explanation to each one.</li>
          <li>Draw the solution. Place the icons on the canvas and draw the arrows that make up the correct answer.</li>
          <li>Check the help image. It is created from your solution, and participants can see it during the practice task.</li>
        </ol>
        <p>
          <strong>When does a participant pass?</strong>
        </p>
        <p>
          A participant passes when they draw exactly the same arrows as your solution: between the same icons, in the same direction and with the same strength.
        </p>
        <ul className="mb-4 list-disc pl-6">
          <li>Where they place the icons on the canvas does not matter.</li>
          <li>Icons that are not part of the solution can stay in the left panel.</li>
        </ul>
        <p>
          <strong>Check the practice task&apos;s arrow settings.</strong> Participants get the arrows you choose under Arrows and Arrow strength, whatever the
          study&apos;s arrow settings. Your solution can only use these arrows: for example, a strong positive arrow (+++) needs weighted arrows.
        </p>
      </InfoBox>
      <div className="my-6 flex justify-center">
        <Button type="button" onClick={() => setUploading(true)}>
          Upload media
        </Button>
      </div>
      <Field
        label="Arrows"
        helpClassName="text-base"
        help="Participants get these arrows in the practice task. Choose the same arrows as in the studies that use this task, so participants practise with the arrows they will use."
      >
        {/* As in the study settings, "neutral" and "positive and negative" exclude each other. */}
        <Checkbox label="neutral" checked={!signed} onChange={() => setArrows({ positiveArrows: true, negativeArrows: false })} />
        <Checkbox label="positive and negative" checked={signed} onChange={(on) => setArrows({ positiveArrows: true, negativeArrows: on })} />
        <Checkbox label="double-headed" checked={settings.doubleHeadedArrows} onChange={(doubleHeadedArrows) => setArrows({ doubleHeadedArrows })} />
      </Field>
      <Field label="Arrow strength" helpClassName="text-base" help="Select to let participants choose an arrow strength of 1, 2 or 3. Otherwise every arrow has strength 1, or -1 for a negative arrow.">
        <Checkbox label="weighted arrows" checked={settings.weightedArrows} onChange={(weightedArrows) => setArrows({ weightedArrows })} />
      </Field>
      <Field label="Fixed icon" helpClassName="text-base" help="Optional. This icon is already on the canvas when the practice task starts and cannot be removed.">
        <Dropdown
          ariaLabel="Fixed icon of the practice task"
          label={task.fixedIcon.image.link ? (nameOf(task.fixedIcon.image.link) ?? "None") : "None"}
          items={[
            { key: "none", label: "None", onSelect: () => onChange((t) => ({ ...t, fixedIcon: { ...t.fixedIcon, name: "", image: { link: "" } } })) },
            ...mediaItems(choices(task.fixedIcon.name), folders, (m) =>
              onChange((t) => ({ ...renamed(t, t.fixedIcon.name, m.name), fixedIcon: { ...t.fixedIcon, name: m.name, image: { link: m.link } } })),
            ),
          ]}
        />
      </Field>
      <Field label="Fixed icon position" helpClassName="text-base" help="Where the fixed icon is when the practice task starts, as on the Mapping screens.">
        <Dropdown
          ariaLabel="Fixed icon position of the practice task"
          label={task.fixedIcon.position ?? PRACTICE_FIXED_ICON_POSITION}
          items={PRACTICE_POSITIONS.map((p) => ({ key: p, label: p, onSelect: () => onChange((t) => ({ ...t, fixedIcon: { ...t.fixedIcon, position: p } })) }))}
        />
      </Field>
      <div className={iconRow}>
        <Label className="col-span-5 font-bold text-heading">Image file</Label>
        <Label className="col-span-5 font-bold text-heading">Audio explanation (optional)</Label>
        <p className="col-span-10 text-base">
          Choose the images for this practice task from the images uploaded to your study. If you add an audio file, participants can play it to hear what the icon
          represents.
        </p>
      </div>
      {task.icons.map((icon, i) => (
        <div className={iconRow} key={i} aria-label={`Icon ${i + 1} of the practice task`} role="group">
          <div className="col-span-5">
            <Dropdown
              ariaLabel={`Image of practice icon ${i + 1}`}
              label={nameOf(icon.image.link) ?? "None"}
              items={mediaItems(choices(icon.name), folders, (m) => setIcon(i, { ...icon, image: { link: m.link }, name: m.name }))}
            />
          </div>
          <div className="col-span-5">
            <Dropdown
              ariaLabel={`Audio of practice icon ${i + 1}`}
              label={icon.audio ? (nameOf(icon.audio.link) ?? "None") : "None"}
              items={[
                { key: "none", label: "None", onSelect: () => setIcon(i, { name: icon.name, image: icon.image }) },
                ...mediaItems(audios, folders, (m) => setIcon(i, { ...icon, audio: { link: m.link } })),
              ]}
            />
          </div>
          <div className="col-span-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete practice icon ${i + 1}`}
              onClick={() => onChange((t) => ({ ...t, icons: t.icons.filter((_, j) => j !== i) }))}
            >
              <Icon icon={cancelIcon} className="size-6" />
            </Button>
          </div>
        </div>
      ))}
      <Section className="flex flex-col items-center gap-1 py-6">
        <Button type="button" size="sm" disabled={unused.length === 0} onClick={addIcon}>
          Add icon
        </Button>
        {images.length === 0 && <p className="text-base">Upload an image first; the practice task uses your own images.</p>}
        {images.length > 0 && unused.length === 0 && <p className="text-base">Every image is in use. Upload another image to add an icon.</p>}
      </Section>
      <Field label="Solution" helpClassName="text-base" help="Place the icons and draw the arrows of the solution, as participants do. Use the bin to remove an arrow or an icon.">
        <SolutionCanvas task={task} arrows={arrows} onChange={onChange} />
        {task.solution.some(([, , w]) => !arrowOffered(settings, w)) && (
          <p className="mt-2 text-sm text-destructive" role="alert">
            The solution has arrows that the chosen arrows don&apos;t offer, so they are not shown here. Choose those arrows again, or draw the solution again.
          </p>
        )}
      </Field>
      <Field label="Help image" helpClassName="text-base" help="Generated from the solution. Participants see it at the top right of the practice task, or at the top left with the fixed icon at the top right, and can enlarge it with a click.">
        <div
          className="w-[300px] rounded-md border bg-white [&_svg]:block [&_svg]:w-full"
          data-testid="practice-help-preview"
          dangerouslySetInnerHTML={{
            __html: practiceHelpSvg({
              icons: task.icons.map((i) => ({ name: i.name, image: i.image.link })),
              fixedIcon: task.fixedIcon.image.link,
              fixedIconName: task.fixedIcon.name,
              fixedIconPosition: task.fixedIcon.position,
              positions: task.positions,
              solution: task.solution,
              arrows,
            }),
          }}
        />
      </Field>
      {uploading && (
        <MediaUploadDialog
          folders={folders}
          onClose={() => setUploading(false)}
          onUploaded={(entry) => {
            onUploaded(entry);
            setUploading(false);
          }}
        />
      )}
    </article>
  );
}
