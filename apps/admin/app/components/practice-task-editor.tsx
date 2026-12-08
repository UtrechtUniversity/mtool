import cancelIcon from "@material-symbols/svg-400/outlined/cancel.svg";
import { canvasSettings, MappingCanvas, practiceHelpSvg, relativeToMappingArea, type ArrowFlags, type MappingSnapshot } from "@mtool/mapping";
import type { MediaEntry, MediaFolder, PracticeTask } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Label } from "@mtool/ui/components/label";
import { useEffect, useRef, useState } from "react";
import { Dropdown } from "./dropdown";
import { Field } from "./fields";
import { mediaItems } from "./media-folders";
import { InfoBox, Section, Title } from "./layout";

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

/** Where the icons are and the drawn arrows, to store in the task. */
function drawingOf(canvas: MappingCanvas): Pick<PracticeTask, "positions" | "solution"> {
  const layout = canvas.layout();
  const cs = canvasSettings(layout.width, layout.height);
  const placed = layout.icons.filter((i) => i.fixed || i.x > cs.leftSideWidth);
  return { positions: Object.fromEntries(placed.map((i) => [i.name, relativeToMappingArea(cs, i)])), solution: canvas.result() };
}

/** The stored task as a snapshot of this canvas; arrows of icons no longer in the task are left out. */
function snapshotOf(t: PracticeTask, canvas: MappingCanvas): MappingSnapshot {
  const { width, height } = canvas.layout();
  const cs = canvasSettings(width, height);
  const names = factorNames(t);
  return {
    width,
    height,
    icons: names.map((n) => {
      const p = t.positions[n];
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
    const store = () => alive && update.current((t) => ({ ...t, ...drawingOf(canvas) }));
    const size = () => ({ width: el.clientWidth, height: Math.round((el.clientWidth * 9) / 16) });
    const canvas: MappingCanvas = new MappingCanvas(canvasEl, {
      ...size(),
      mappingType: "practiceMapping",
      icons: icons.map((i) => ({ name: i.name, image: i.image.link, audio: i.audio?.link ?? "" })),
      fixedIcon: fixedIcon.image.link,
      fixedIconName: fixedIcon.name,
      fixedIconPosition: "right-center",
      fixedIconMovable: true,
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
        if (snapshot.icons.length === canvas.layout().icons.length) {
          await canvas.restore(snapshot);
          store();
        }
        // Until then the stored solution can still replace what is drawn, so the e2e tests wait for this.
        if (alive) el.dataset.ready = "true";
      })
      .catch(() => alive && setFailed(true));
    const resize = () => void canvas.resize(size().width, size().height).catch(() => undefined);
    window.addEventListener("resize", resize);
    return () => {
      alive = false;
      window.removeEventListener("resize", resize);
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

/** Practice task editor (#26, #66): the icons, the fixed icon and the expected solution of a saved Practice task. */
export function PracticeTaskEditor({
  task,
  arrows,
  media,
  folders,
  onChange,
}: {
  task: PracticeTask;
  arrows: ArrowFlags;
  media: MediaEntry[];
  folders: MediaFolder[];
  onChange: TaskUpdate;
}) {
  const images = media.filter((m) => m.type === "image");
  const audios = media.filter((m) => m.type === "audio");
  const nameOf = (link: string) => media.find((m) => m.link === link)?.name;
  const setIcon = (i: number, icon: PracticeTask["icons"][number]) =>
    onChange((t) => ({ ...renamed(t, t.icons[i]?.name ?? "", icon.name), icons: t.icons.map((x, j) => (j === i ? icon : x)) }));
  // Icons are named after their image, so each image can be used once.
  const unused = images.filter((m) => !factorNames(task).includes(m.name));
  const addIcon = () =>
    onChange((t) => {
      const image = images.find((m) => !factorNames(t).includes(m.name));
      return image ? { ...t, icons: [...t.icons, { name: image.name, image: { link: image.link } }] } : t;
    });

  return (
    <article className="mb-6 rounded-md bg-secondary px-6 py-5" aria-label="Practice Task">
      <Title className="text-xl">Practice Task</Title>
      <InfoBox>
        Choose the icons from your images, put them on the canvas below and draw the solution. A study can only use the task when its arrow settings offer every
        arrow of the solution. Participants pass when they draw exactly
        these arrows, in the same direction and with the same strength; where they put the icons does not matter, and icons the solution doesn&apos;t use may stay
        in the left panel.
      </InfoBox>
      <Field label="Fixed icon?">
        <Dropdown
          ariaLabel="Fixed icon of the practice task"
          label={task.fixedIcon.image.link ? (nameOf(task.fixedIcon.image.link) ?? "None") : "None"}
          items={[
            { key: "none", label: "None", onSelect: () => onChange((t) => ({ ...t, fixedIcon: { name: "", image: { link: "" } } })) },
            ...mediaItems(images, folders, (m) => onChange((t) => ({ ...renamed(t, t.fixedIcon.name, m.name), fixedIcon: { name: m.name, image: { link: m.link } } }))),
          ]}
        />
      </Field>
      <div className={iconRow}>
        <Label className="col-span-5 font-bold text-heading">Image file</Label>
        <Label className="col-span-5 font-bold text-heading">Audio explanation (optional)</Label>
      </div>
      {task.icons.map((icon, i) => (
        <div className={iconRow} key={i} aria-label={`Icon ${i + 1} of the practice task`} role="group">
          <div className="col-span-5">
            <Dropdown
              ariaLabel={`Image of practice icon ${i + 1}`}
              label={nameOf(icon.image.link) ?? "None"}
              items={mediaItems(images, folders, (m) => setIcon(i, { ...icon, image: { link: m.link }, name: m.name }))}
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
        {images.length === 0 && <p className="text-xs">Upload an image first; the practice task uses your own images.</p>}
        {images.length > 0 && unused.length === 0 && <p className="text-xs">Every image is in use. Upload another image to add an icon.</p>}
      </Section>
      <Field label="Solution" help="Place the icons and draw the arrows of the solution, as participants do. Use the bin to remove an arrow or an icon.">
        <SolutionCanvas task={task} arrows={arrows} onChange={onChange} />
      </Field>
      <Field label="Help image" help="Generated from the solution. Participants see it at the top right of the practice task and can enlarge it with a click.">
        <div
          className="w-[300px] rounded-md border bg-white [&_svg]:block [&_svg]:w-full"
          data-testid="practice-help-preview"
          dangerouslySetInnerHTML={{
            __html: practiceHelpSvg({
              icons: task.icons.map((i) => ({ name: i.name, image: i.image.link })),
              fixedIcon: task.fixedIcon.image.link,
              fixedIconName: task.fixedIcon.name,
              positions: task.positions,
              solution: task.solution,
              arrows,
            }),
          }}
        />
      </Field>
    </article>
  );
}
