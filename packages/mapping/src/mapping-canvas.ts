import { BUTTON_LABELS, customIconNameError, type ButtonLabelTexts, type MappingLayout, type ParticipantIcon, type PlaceIcons } from "@mtool/schemas";
import { Canvas, FabricImage, FabricText, Group, Point, Polygon, Rect, Textbox, util, type FabricObject, type TPointerEvent, type TPointerEventInfo } from "fabric";
import {
  ARROW_LABEL_FONT_SIZE,
  arrowButtonShape,
  arrowLabel,
  arrowLabelCenter,
  arrowName,
  arrowOutline,
  arrowSettings,
  backInLeftPanel,
  canvasSettings,
  clampView,
  clearOfLeftPanel,
  connectionGeometry,
  distance,
  factorSettings,
  fixedIconPlace,
  freeSpot,
  fromView,
  LARGE_CANVAS,
  leftPanelDivider,
  mappingButtonPlaces,
  NO_ZOOM,
  outsideMappingArea,
  underZoomButtons,
  panelRects,
  practiceHelpSize,
  relativeToMappingArea,
  rightPanelLayout,
  rotateAround,
  toView,
  ZOOM_STEP,
  zoomAt,
  type ArrowFlags,
  type ArrowSettings,
  type ButtonName,
  type ButtonPlaces,
  type CanvasSettings,
  type FactorSettings,
  type FixedPosition,
  type MappingType,
  type View,
  type XY,
} from "./geometry.ts";
import { ARROW_COLOR, BUTTON_IMAGES, fixedIconName, HIGHLIGHT_COLOR, PRACTICE_SOLUTION_IMAGE } from "./practice.ts";

// The Mapping screen and Practice task of the reference version
// (participant/mappingScreen.js and canvasCommon.js), on fabric 7.

export interface MappingCanvasOptions {
  width: number;
  height: number;
  mappingType: MappingType;
  icons: ParticipantIcon[];
  /** The place in the left panel of each icon, by index; absent for the order of `icons`. Snapshots keep the order of `icons`. */
  panelOrder?: readonly number[];
  /** Image of the fixed icon, "" for none. */
  fixedIcon: string;
  fixedIconName: string;
  /** Absent for a Practice task without a chosen position; see `fixedIconPlace`. */
  fixedIconPosition?: FixedPosition;
  /** The fixed icon can be moved on the canvas, as in the Practice task. */
  fixedIconMovable?: boolean;
  /** Image of the start icon (#36), "" or absent for none. With it the fixed icon is the end point. */
  startIcon?: string;
  startIconName?: string;
  startIconPosition?: FixedPosition;
  startIconMovable?: boolean;
  /** Image of the center icon (#365), "" or absent for none. It is neither start nor end. */
  centerIcon?: string;
  centerIconName?: string;
  centerIconPosition?: FixedPosition;
  centerIconMovable?: boolean;
  /** Refuses arrows into the start icon or out of the end icon; see `pathError`. */
  directionCheck?: boolean;
  /** Called when the participant draws an arrow that the direction check refuses. */
  onDirectionError?: () => void;
  /** A Practice task the researcher composed: the study's arrows and no fixed solution image (#26). */
  ownPractice?: boolean;
  arrows: ArrowFlags;
  showPrevious: boolean;
  /** Whether the page puts a Task reminder button next to replay (#243); see `rightPanelLayout`. */
  reminderButton?: boolean;
  /** Whether the page puts a FAQ button after question (#29); see `rightPanelLayout`. */
  faqButton?: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onReplay: () => void;
  /** Called whenever the drawn arrows change. */
  onChange?: () => void;
  /** Called whenever an icon moves. */
  onMove?: () => void;
  /** Called with the icons that have a label whenever they move or the mouse enters or leaves one. */
  onIconLabels?: (labels: IconLabel[]) => void;
  /** Called with the buttons of the right panel drawn on the canvas whenever they move or the mouse enters or leaves one (#244). */
  onButtonLabels?: (labels: ButtonLabel[]) => void;
  /** The texts of those labels (#300); absent: the defaults. */
  buttonLabels?: ButtonLabelTexts;
  /** The participant can add and name concepts (#25); the left panel then keeps a row free for the box to do so. */
  customIcons?: boolean;
  /** Called with that row, in CSS pixels on the canvas, whenever the screen is laid out. */
  onNewConceptBox?: (box: Box) => void;
  /** Called with the zoom of the drawing area (#37) when the screen is ready and whenever it changes. */
  onZoom?: (view: View) => void;
  /** Off: the mouse wheel does not zoom (#242); a pinch on a touchpad or tablet and the buttons still do. Default on. */
  wheelZoom?: boolean;
  /** How icons go from the left panel onto the canvas (#28) and back (#356): dragged, or clicked and then a spot clicked. Absent: both, as in the Practice task editor. */
  placeIcons?: PlaceIcons;
  /** The page shows the zoom buttons (`zoomButtonPlaces`) over the drawing area, so icons are not placed under them (#242). */
  zoomButtons?: boolean;
  /** The canvas is `LARGE_CANVAS` times the drawing area, which shows at 100% as before, so the participant can zoom out (#304). */
  largeCanvas?: boolean;
  playAudio: (src: string) => void;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A drawn model that can be put back on a new canvas: per icon its place on the canvas (null while
 * in the left panel), the concepts the participant added, and the arrows by index in the icons
 * followed by the added concepts, since icon names need not be unique (#183).
 */
export interface MappingSnapshot {
  width: number;
  height: number;
  icons: (XY | null)[];
  custom?: ({ name: string } & XY)[];
  connections: [number, number, number][];
}

/** An icon with a label or badge: its centre and size in CSS pixels on the canvas, and whether the mouse is over it. */
export interface IconLabel {
  /** The researcher's label, "" for none. */
  label: string;
  /** Marks the start and end icon (#36). */
  badge?: "Start" | "End";
  x: number;
  y: number;
  w: number;
  h: number;
  hovered: boolean;
}

/** A button of the right panel drawn on the canvas (#244): its box in CSS pixels on the canvas, and whether the mouse is over it. */
export interface ButtonLabel {
  /** What `press` takes. */
  key: string;
  label: string;
  left: number;
  top: number;
  w: number;
  h: number;
  hovered: boolean;
}

interface Factor {
  name: string;
  label: string;
  fixed: boolean;
  /** The start icon, also `fixed`; the fixed icon that is neither start nor `center` is the end icon (#36). */
  start: boolean;
  /** The center icon (#365), also `fixed`. */
  center?: boolean;
  /** Added by the participant: a box with its name instead of an image, always on the canvas. */
  custom: boolean;
  audio: string;
  image: FabricImage | Group;
  home: XY;
  /** Where it is, unzoomed; `image` shows it at the zoom of the drawing area. */
  at: XY;
  /** On the canvas rather than in the left panel; on the larger canvas (#304) a place left of the panel's edge can be either. */
  placed: boolean;
}

// A concept the participant added is drawn at this size and scaled to the icon size.
const CONCEPT_SIZE = 100;
const CONCEPT_PADDING = 8;

/** A neutral box with the name of a concept the participant added, the size of the other icons. */
function conceptObject(name: string, size: number, at: XY): Group {
  const inner = CONCEPT_SIZE - 2 * CONCEPT_PADDING;
  const box = new Rect({ left: 0, top: 0, width: CONCEPT_SIZE, height: CONCEPT_SIZE, rx: 8, ry: 8, fill: "#ffffff", stroke: "#333333", strokeWidth: 2, originX: "center", originY: "center" });
  const text = new Textbox(name, { left: 0, top: 0, width: inner, fontSize: 22, fontFamily: "Roboto, sans-serif", textAlign: "center", originX: "center", originY: "center" });
  const fits = () => text.width <= inner && text.height <= inner;
  const shrink = (min: number) => {
    while (text.fontSize > min && !fits()) {
      text.set({ fontSize: text.fontSize - 1, width: inner });
      text.initDimensions();
    }
  };
  // The font shrinks until the name fits; a word too long even then (it widens the text box) is broken anywhere.
  shrink(12);
  if (!fits()) {
    text.set({ splitByGrapheme: true, fontSize: 22, width: inner });
    text.initDimensions();
    shrink(6);
  }
  const group = new Group([box, text], { selectable: false, hasControls: false, hoverCursor: "pointer" });
  group.set({ originX: "center", originY: "center", left: at.x, top: at.y });
  group.scale(size / CONCEPT_SIZE);
  group.setCoords();
  return group;
}

interface Connection {
  from: Factor;
  to: Factor;
  weight: number;
  object: Group;
}

type Selection = { kind: "factor"; factor: Factor } | { kind: "connection"; connection: Connection } | { kind: "arrowButton"; weight: number } | { kind: "question" } | { kind: "bin" };

type ArrowDrawing = { state: "notStarted" } | { state: "typeSelected"; weight: number } | { state: "tailPositioned"; weight: number; from: Factor };

/** An icon pressed and possibly being dragged: where the press started and where the icon was. */
type Drag = { factor: Factor; start: XY; from: XY; fromPlaced: boolean; moved: boolean };

// fabric ignores clip paths when it looks for the object under the pointer, so the part of a zoomed
// icon or arrow hidden behind a panel would still take the clicks meant for the panel.
class ClippingCanvas extends Canvas {
  override _checkTarget(obj: FabricObject, pointer: Point): boolean {
    const clip = obj.clipPath;
    if (clip?.absolutePositioned && !clip.containsPoint(pointer)) return false;
    return super._checkTarget(obj, pointer);
  }
}

/** Common setup of both canvases (`setupCanvas` and `divideCanvas`). */
export function createPanelCanvas(el: HTMLCanvasElement, cs: CanvasSettings, onEmptyClick: (p: XY, e: TPointerEvent) => void): { canvas: Canvas; panels: Rect[] } {
  const canvas = new ClippingCanvas(el, { width: cs.w, height: cs.h, selection: false, hoverCursor: "default", renderOnAddRemove: false });
  canvas.on("mouse:down", (e: TPointerEventInfo) => {
    if (!e.target) onEmptyClick({ x: e.scenePoint.x, y: e.scenePoint.y }, e.e);
  });
  const panels = panelRects(cs).map(
    ({ fill }) => new Rect({ left: 0, top: 0, width: 0, height: 0, fill, originX: "left", originY: "top", selectable: false, evented: false, strokeWidth: 0 }),
  );
  layoutPanels(panels, cs);
  canvas.add(...panels);
  return { canvas, panels };
}

/** The side panels and their dividers always span the full height at the left and right edge. */
export function layoutPanels(panels: Rect[], cs: CanvasSettings) {
  const bounds = panelRects(cs);
  panels.forEach((rect, i) => {
    const { left, width } = bounds[i]!;
    rect.set({ left, width, height: cs.h });
    rect.setCoords();
  });
}

export function sizeImage(image: FabricImage, size: number) {
  image.scale(size / Math.max(image.height, image.width));
}

/** The image of an icon, or a box with its name when the image can't be loaded, never a broken image (#36). */
async function iconObject(url: string, name: string, size: number, at: XY): Promise<FabricImage | Group> {
  try {
    return await loadImage(url, size, at);
  } catch {
    return conceptObject(name, size, at);
  }
}

// Preloaded images are downloaded and decoded once, so a screen whose images were preloaded opens
// without waiting for the network (#69). A failed download is tried again the next time. Only
// preloaded images are kept: in the admin app a file uploaded again under the same name has the
// same link, and a kept image would show the old file.
const images = new Map<string, Promise<HTMLImageElement>>();

const download = (url: string) =>
  util.loadImage(url, { crossOrigin: "anonymous" }).then(async (img) => {
    await img.decode().catch(() => undefined);
    return img;
  });

/** Starts downloading images that a later screen shows. */
export function preloadImages(urls: string[]) {
  for (const url of [...Object.values(BUTTON_IMAGES), ...urls]) {
    if (!url || images.has(url)) continue;
    const element = download(url);
    element.catch(() => images.delete(url));
    images.set(url, element);
  }
}

const fabricImage = async (url: string) => new FabricImage(await (images.get(url) ?? download(url)));

export async function loadImage(url: string, size: number, at: XY): Promise<FabricImage> {
  const image = await fabricImage(url);
  sizeImage(image, size);
  image.set({ left: at.x, top: at.y, originX: "center", originY: "center", selectable: false, hasControls: false, hoverCursor: "pointer" });
  return image;
}

export function placeButton(image: FabricImage, size: number, at: XY) {
  image.scaleToHeight(size);
  image.scaleToWidth(size);
  image.set({ left: at.x, top: at.y });
  image.setCoords();
}

export async function addButton(canvas: Canvas, name: ButtonName, size: number, at: XY, onClick: () => void): Promise<FabricImage> {
  const image = await fabricImage(BUTTON_IMAGES[name]);
  image.set({ originX: "center", originY: "center", selectable: false, hoverCursor: "pointer" });
  placeButton(image, size, at);
  image.on("mousedown", onClick);
  canvas.add(image);
  return image;
}

/** Adds the buttons in `places`, keyed by name. */
export async function addButtons(canvas: Canvas, places: ButtonPlaces, handlers: Partial<Record<ButtonName, () => void>>) {
  const buttons = new Map<ButtonName, FabricImage>();
  await Promise.all(
    (Object.keys(places) as ButtonName[]).map(async (name) => {
      const { size, at } = places[name]!;
      buttons.set(name, await addButton(canvas, name, size, at, handlers[name] ?? (() => {})));
    }),
  );
  return buttons;
}

export function placeButtons(buttons: Map<ButtonName, FabricImage>, places: ButtonPlaces) {
  for (const [name, image] of buttons) {
    const place = places[name];
    if (place) placeButton(image, place.size, place.at);
  }
}

/** The left panel, the right panel or the drawing area between them, whichever holds `x`; a highlight stays inside it. */
function highlightArea(cs: CanvasSettings, x: number) {
  const rightPanel = cs.w - cs.rightSideWidth;
  if (x < cs.leftSideWidth) return { left: 0, right: cs.leftSideWidth };
  if (x > rightPanel) return { left: rightPanel, right: cs.w };
  return { left: cs.leftSideWidth + cs.borderWidth, right: rightPanel - cs.borderWidth };
}

/** A filled arrow polygon pointing right from `start`, with its "+"/"-" label above it. */
function arrowParts(start: XY, length: number, headSize: number, lineWidth: number, weight: number, label: string, tip = 0.7, scale = 1): FabricObject[] {
  const parts: FabricObject[] = [new Polygon(arrowOutline(start, length, headSize, lineWidth, weight, tip), { fill: ARROW_COLOR, strokeWidth: 0 })];
  if (label) {
    const at = arrowLabelCenter(start, length, lineWidth, scale);
    parts.push(new FabricText(label, { left: at.x, top: at.y, originX: "center", originY: "center", fontSize: ARROW_LABEL_FONT_SIZE * scale }));
  }
  return parts;
}

/** An arrow rotated by `angle` around `start`; its tip reaches the end of `length`, so it ends at the edge of the icon it points to. */
function arrowObject(start: XY, length: number, headSize: number, lineWidth: number, weight: number, label: string, angle: number): Group {
  const group = new Group(arrowParts(start, length, headSize, lineWidth, weight, label, 1), { selectable: false, hasControls: false, hoverCursor: "pointer" });
  if (angle !== 0) {
    // Rotating around the centre and moving the centre is the same as rotating around `start`.
    const center = group.getCenterPoint();
    const rotated = rotateAround(center, start, angle);
    group.set({ angle });
    group.setPositionByOrigin(new Point(rotated.x, rotated.y), "center", "center");
  }
  group.setCoords();
  return group;
}

// How far the pointer may move before a click becomes a drag.
const DRAG_DISTANCE = 8;

export const isTouch = (e: TPointerEvent) => ("pointerType" in e ? e.pointerType === "touch" : "touches" in e);

const zoomSteps = (zoom: number) => Math.log(zoom) / Math.log(ZOOM_STEP);

export class MappingCanvas {
  readonly canvas: Canvas;
  private readonly panels: Rect[];
  // The soft borders in the right panel between the function buttons and the arrow buttons, and above the Next hand, and in the left panel below the Previous hand (#399).
  private readonly dividers = [0, 1, 2].map(() => new Rect({ height: 1, originX: "left", originY: "top", selectable: false, evented: false, strokeWidth: 0 }));
  private cs: CanvasSettings;
  private fs: FactorSettings;
  private as: ArrowSettings;
  // The icons, then the fixed icon, then the start icon, then the concepts the participant added.
  private readonly factors: Factor[] = [];
  private connections: Connection[] = [];
  private readonly arrowButtons = new Map<number, Group>();
  private buttons = new Map<ButtonName, FabricImage>();
  private practiceImage: FabricImage | null = null;
  private practiceBorder: Rect | null = null;
  private highlight: Rect | null = null;
  private selection: Selection | null = null;
  private drawing: ArrowDrawing = { state: "notStarted" };
  private drag: Drag | null = null;
  private audioCue = false;
  private blockUI = false;
  private blockBin = false;
  // Works around double events on iOS, as in the reference version.
  private disabledFactor: Factor | null = null;
  private hoveredFactor: Factor | null = null;
  private hoveredButton: string | null = null;
  private view: View = NO_ZOOM;
  // Hides what a zoom pushes over the panels.
  private readonly clip = new Rect({ originX: "left", originY: "top", absolutePositioned: true });
  private panFrom: { at: XY; view: View } | null = null;
  // An empty click that waits for the release, so a drag or pinch that starts there doesn't also place the selected icon.
  private pendingClick: XY | null = null;
  private readonly touches = new Map<number, XY>();
  private pinch: { distance: number; middle: XY } | null = null;
  private readonly o: MappingCanvasOptions;
  readonly ready: Promise<void>;

  constructor(el: HTMLCanvasElement, o: MappingCanvasOptions) {
    this.o = o;
    this.cs = canvasSettings(o.width, o.height);
    this.fs = factorSettings(this.cs, o.mappingType, o.icons.length, !!o.customIcons, o.ownPractice);
    this.as = arrowSettings(this.cs, o.mappingType, o.arrows, o.ownPractice, o.reminderButton, o.faqButton);
    ({ canvas: this.canvas, panels: this.panels } = createPanelCanvas(el, this.cs, (p, e) => this.onEmptyDown(p, e)));
    this.placeDividers();
    this.canvas.add(...(o.showPrevious ? this.dividers : this.dividers.slice(0, 2)));
    if (this.fs.newConceptBox) o.onNewConceptBox?.(this.fs.newConceptBox);
    this.canvas.on("mouse:move", (e) => this.onDragMove(e.scenePoint));
    this.canvas.on("mouse:up", (e) => this.onDragEnd(e.scenePoint));
    this.placeClip();
    this.listenForZoom();
    this.ready = this.setup();
  }

  private async setup() {
    const { fs, o } = this;
    this.as.used.forEach((weight, i) => this.addArrowButton(weight, this.as.positions[i]!));

    const fixedAt = fixedIconPlace(fs, o.fixedIconPosition);
    const startAt = fs.fixedFactorPositions[this.startPosition()];
    const centerAt = fs.fixedFactorPositions[this.centerPosition()];
    const images = await Promise.all([
      ...o.icons.map((icon, i) => iconObject(icon.image, icon.name, fs.iconSize, this.panelPosition(i))),
      o.fixedIcon ? iconObject(o.fixedIcon, o.fixedIconName, fs.iconSize, fixedAt) : null,
      o.startIcon ? iconObject(o.startIcon, this.startName(), fs.iconSize, startAt) : null,
      o.centerIcon ? iconObject(o.centerIcon, this.centerName(), fs.iconSize, centerAt) : null,
    ]);
    o.icons.forEach((icon, i) =>
      this.addFactor({ name: icon.name, label: icon.label ?? "", fixed: false, start: false, custom: false, audio: icon.audio, image: images[i]!, home: this.panelPosition(i) }),
    );
    const fixedImage = images[o.icons.length];
    if (fixedImage) this.addFactor({ name: o.fixedIconName, label: "", fixed: true, start: false, custom: false, audio: "", image: fixedImage, home: fixedAt });
    const startImage = images[o.icons.length + 1];
    if (startImage) this.addFactor({ name: this.startName(), label: "", fixed: true, start: true, custom: false, audio: "", image: startImage, home: startAt });
    const centerImage = images[o.icons.length + 2];
    if (centerImage) this.addFactor({ name: this.centerName(), label: "", fixed: true, start: false, center: true, custom: false, audio: "", image: centerImage, home: centerAt });

    this.buttons = await addButtons(this.canvas, this.buttonPlaces(), {
      question: () => this.onQuestion(),
      previous: () => o.onPrevious(),
      replay: () => o.onReplay(),
      next: () => o.onNext(),
      bin: () => this.onBin(),
    });
    for (const name of ["replay", "question", "bin", "next"] as const) {
      const button = this.buttons.get(name);
      if (button) this.labelOnHover(button, name);
    }

    if (o.mappingType === "practiceMapping" && !o.ownPractice) {
      this.practiceImage = await fabricImage(PRACTICE_SOLUTION_IMAGE);
      this.practiceImage.set({ originX: "center", originY: "center", opacity: 0.5, selectable: false, evented: false });
      // As the border of the help image of an own Practice task (`.practice-help`) (#442).
      this.practiceBorder = new Rect({ originX: "center", originY: "center", fill: "", stroke: "#bbbbbb", strokeWidth: 1, opacity: 0.85, selectable: false, evented: false });
      this.placePracticeImage();
      this.canvas.add(this.practiceImage, this.practiceBorder);
    }
    this.canvas.requestRenderAll();
    this.emitIconLabels();
    this.emitButtonLabels();
    o.onZoom?.(this.view);
  }

  private buttonPlaces(): ButtonPlaces {
    return mappingButtonPlaces(this.cs, this.o.showPrevious, this.o.reminderButton, this.o.faqButton);
  }

  private placeDividers() {
    const panel = rightPanelLayout(this.cs, this.o.reminderButton, this.o.faqButton);
    [panel.divider, panel.handDivider, leftPanelDivider(this.cs)].forEach(({ left, top, width, color }, i) => {
      this.dividers[i]!.set({ left, top, width, fill: color });
      this.dividers[i]!.setCoords();
    });
  }

  private panelPosition(i: number): XY {
    return this.fs.initialFactorPositions[this.o.panelOrder?.[i] ?? i]!;
  }

  private startPosition(): FixedPosition {
    return this.o.startIconPosition ?? "left-center";
  }

  private startName() {
    return this.o.startIconName || fixedIconName(this.o.startIcon ?? "");
  }

  private centerPosition(): FixedPosition {
    return this.o.centerIconPosition ?? "center";
  }

  private centerName() {
    return this.o.centerIconName || fixedIconName(this.o.centerIcon ?? "");
  }

  /** Fixed on the drawing area like the icons, so it zooms and moves with it (#303). */
  private placePracticeImage() {
    const { cs, practiceImage: image, practiceBorder: border, view } = this;
    if (!image || !border) return;
    const { width, height } = practiceHelpSize(cs);
    image.scale(Math.min((width - 2) / image.width, (height - 2) / image.height) * view.zoom);
    const at = toView(cs, view, {
      x: cs.w - cs.rightSideWidth - cs.practiceImageMargin - width / 2,
      y: cs.practiceImageMargin + height / 2,
    });
    // The border is 1 px at every zoom and inside the size, as in CSS.
    border.set({ width: width * view.zoom - 1, height: height * view.zoom - 1 });
    for (const object of [image, border]) {
      object.set({ left: at.x, top: at.y, clipPath: this.reachesPanels ? this.clip : undefined });
      object.setCoords();
    }
  }

  /**
   * Lays the screen out again for a new window size. Icons on the canvas keep their relative
   * position in the area between the panels; icons in the left panel go to their new place there.
   */
  async resize(width: number, height: number) {
    await this.ready;
    this.cancelDrag();
    const old = this.cs;
    const moved = this.factors.map((f) => f.custom || (this.isOnCanvas(f) && (f.at.x !== f.home.x || f.at.y !== f.home.y)));
    this.reset();
    this.cs = canvasSettings(width, height);
    this.fs = factorSettings(this.cs, this.o.mappingType, this.o.icons.length, !!this.o.customIcons, this.o.ownPractice);
    this.as = arrowSettings(this.cs, this.o.mappingType, this.o.arrows, this.o.ownPractice, this.o.reminderButton, this.o.faqButton);
    const { cs, fs, as } = this;
    if (fs.newConceptBox) this.o.onNewConceptBox?.(fs.newConceptBox);
    this.view = clampView(cs, { zoom: this.view.zoom, x: (this.view.x * cs.availableWidth) / old.availableWidth, y: (this.view.y * cs.h) / old.h }, this.scale);

    this.canvas.setDimensions({ width, height });
    layoutPanels(this.panels, cs);
    this.placeDividers();
    this.placeClip();
    for (const button of this.arrowButtons.values()) this.canvas.remove(button);
    this.arrowButtons.clear();
    as.used.forEach((weight, i) => this.addArrowButton(weight, as.positions[i]!));
    placeButtons(this.buttons, this.buttonPlaces());
    this.placePracticeImage();

    this.factors.forEach((f, i) => {
      if (f.fixed) f.home = fixedIconPlace(fs, f.start ? this.startPosition() : f.center ? this.centerPosition() : this.o.fixedIconPosition);
      else if (!f.custom) f.home = this.panelPosition(i);
      f.at = moved[i] ? { x: cs.leftSideWidth + ((f.at.x - old.leftSideWidth) * cs.availableWidth) / old.availableWidth, y: (f.at.y * cs.h) / old.h } : f.home;
      this.placeFactor(f);
    });
    for (const c of this.connections) {
      this.canvas.remove(c.object);
      c.object = this.connectionObject(c.from, c.to, c.weight);
      c.object.on("mousedown", () => this.onConnection(c));
      this.canvas.add(c.object);
    }
    this.canvas.requestRenderAll();
    this.emitIconLabels();
    this.emitButtonLabels();
    this.o.onZoom?.(this.view);
  }

  private addArrowButton(weight: number, pos: XY) {
    const { as } = this;
    const { start, length } = arrowButtonShape(as, weight, pos);
    const k = as.buttonScale;
    const parts = arrowParts(start, length, as.headSize * k, as.lineWidth[weight]! * k, weight, arrowLabel(weight, as.used), 1, k);
    const hitArea = new Rect({
      left: pos.x,
      top: pos.y,
      width: as.length + 2 * as.buttonMargin,
      height: as.buttonHeight,
      originX: "center",
      originY: "center",
      fill: "transparent",
      strokeWidth: 0,
    });
    const button = new Group([hitArea, ...parts], { selectable: false, hoverCursor: "pointer" });
    button.on("mousedown", () => this.onArrowButton(weight));
    this.labelOnHover(button, `arrow${weight}`);
    this.arrowButtons.set(weight, button);
    this.canvas.add(button);
  }

  private addFactor(icon: Omit<Factor, "at" | "placed">) {
    const f: Factor = { ...icon, at: { x: icon.image.left, y: icon.image.top }, placed: icon.fixed || icon.custom };
    this.placeFactor(f);
    this.factors.push(f);
    // A union of fabric classes has no single `on` overload, so the handlers go through FabricObject.
    const target: FabricObject = f.image;
    target.on("mousedown", (e) => {
      this.startDrag(f, e.scenePoint);
      this.onFactor(f);
    });
    // Not on touch, so a tooltip never covers the icons while dragging on a tablet.
    target.on("mouseover", (e) => {
      if (isTouch(e.e)) return;
      this.hoveredFactor = f;
      this.emitIconLabels();
    });
    target.on("mouseout", () => {
      if (this.hoveredFactor !== f) return;
      this.hoveredFactor = null;
      this.emitIconLabels();
    });
    this.canvas.add(f.image);
  }

  private emitIconLabels() {
    this.o.onIconLabels?.(
      this.factors
        .map((f) => ({ f, badge: this.badgeOf(f) }))
        .filter(({ f, badge }) => (f.label || badge) && (!this.isOnCanvas(f) || this.inDrawingArea({ x: f.image.left, y: f.image.top })))
        .map(({ f, badge }) => ({ label: f.label, ...(badge ? { badge } : {}), x: f.image.left, y: f.image.top, w: f.image.getScaledWidth(), h: f.image.getScaledHeight(), hovered: f === this.hoveredFactor })),
    );
  }

  // Not on touch, as for the icons.
  private labelOnHover(target: FabricObject, key: string) {
    target.on("mouseover", (e) => {
      if (isTouch(e.e)) return;
      this.hoveredButton = key;
      this.emitButtonLabels();
    });
    target.on("mouseout", () => {
      if (this.hoveredButton !== key) return;
      this.hoveredButton = null;
      this.emitButtonLabels();
    });
  }

  private emitButtonLabels() {
    const texts = this.o.buttonLabels ?? BUTTON_LABELS;
    const named: [string, string, FabricObject | undefined][] = [
      ["replay", texts.replay, this.buttons.get("replay")],
      ["question", texts.question, this.buttons.get("question")],
      ["bin", texts.bin, this.buttons.get("bin")],
      ...this.as.used.map((w): [string, string, FabricObject | undefined] => [`arrow${w}`, arrowName(w, this.as.used, texts), this.arrowButtons.get(w)]),
      ["next", "Next", this.buttons.get("next")],
    ];
    this.o.onButtonLabels?.(
      named.flatMap(([key, label, object]) => {
        if (!object) return [];
        const box = object.getBoundingRect();
        return [{ key, label, left: box.left, top: box.top, w: box.width, h: box.height, hovered: key === this.hoveredButton }];
      }),
    );
  }

  /** Does what a click on a button of `onButtonLabels` does, for the keyboard. */
  press(key: string) {
    if (key.startsWith("arrow")) this.onArrowButton(Number(key.slice("arrow".length)));
    else if (key === "replay") this.o.onReplay();
    else if (key === "question") this.onQuestion();
    else if (key === "bin") this.onBin();
    else if (key === "next") this.o.onNext();
  }

  // Highlight -----------------------------------------------------------

  private drawHighlight(target: FabricObject, selection: Selection) {
    this.removeHighlight();
    const box = target.getBoundingRect();
    // The margin grows with the line height of the left panel, so with few icons it reached over the bin and the
    // neighbouring icons: an arrow button's clickable area already fills its slot in height (its highlight still
    // spans the panel), the question button and the bin stay within the gap around their row, clear of the icons
    // next to them, and an icon in the left panel keeps its highlight in its own column.
    const m = selection.kind === "question" || selection.kind === "bin" ? Math.min(this.fs.highlightMargin, this.cs.buttonSize / 8) : this.fs.highlightMargin;
    const my = selection.kind === "arrowButton" ? 0 : m;
    // A zoomed icon or arrow can reach over a panel, but its highlight stays in the drawing area.
    const inDrawingArea = selection.kind === "connection" || (selection.kind === "factor" && this.isOnCanvas(selection.factor));
    const centerX = target.getCenterPoint().x;
    const column = this.cs.leftSideWidth / 3;
    const area =
      selection.kind === "factor" && !inDrawingArea && centerX < this.cs.leftSideWidth
        ? { left: Math.floor(centerX / column) * column, right: (Math.floor(centerX / column) + 1) * column }
        : highlightArea(this.cs, inDrawingArea ? this.cs.mappingCenterX : centerX);
    const left = Math.max(area.left, box.left - m / 2);
    const top = Math.max(0, box.top - my / 2);
    this.highlight = new Rect({
      left,
      top,
      width: Math.max(0, Math.min(area.right, box.left + box.width + m / 2) - left),
      height: Math.max(0, Math.min(this.cs.h, box.top + box.height + my / 2) - top),
      clipPath: inDrawingArea && this.reachesPanels ? this.clip : undefined,
      originX: "left",
      originY: "top",
      fill: HIGHLIGHT_COLOR,
      strokeWidth: 0,
      selectable: false,
      evented: false,
    });
    this.canvas.add(this.highlight);
    this.canvas.bringObjectToFront(target);
    this.selection = selection;
    this.canvas.requestRenderAll();
  }

  private removeHighlight() {
    if (this.highlight) this.canvas.remove(this.highlight);
    this.highlight = null;
    this.selection = null;
    this.canvas.requestRenderAll();
  }

  /** Clears selections and arrow drawing; called when the screen is shown (`resetUIstate`). */
  reset() {
    this.removeHighlight();
    this.drawing = { state: "notStarted" };
    this.audioCue = false;
  }

  // Interaction ---------------------------------------------------------

  /** With the mouse and nothing to move an empty click acts at once, as in the reference version; otherwise or by touch it acts on release. */
  private onEmptyDown(p: XY, e: TPointerEvent) {
    if (!this.canPan(this.view) && !isTouch(e)) this.onEmptyClick(p);
    else this.pendingClick = p;
  }

  private onEmptyClick(shown: XY) {
    // Clicking beside the icons cancels a started arrow (#28), and the chosen arrow with it, so nothing stays highlighted (#409).
    if (this.drawing.state === "tailPositioned") return this.reset();
    if (this.drawing.state !== "notStarted") return;
    const selected = this.selection;
    this.removeHighlight();
    if (selected?.kind === "factor" && this.isOnCanvas(selected.factor) && this.canPutBack(selected.factor, shown, "click")) {
      this.removeFactor(selected.factor);
      this.disableFactorForShortTime(selected.factor);
      return;
    }
    // Icons on the canvas move by dragging only (#28), so a click beside a selected one just cancels it (#264).
    if (selected?.kind !== "factor" || this.isOnCanvas(selected.factor) || !this.canMove(selected.factor) || !this.canLeavePanel(selected.factor, "click")) return;
    const p = this.dropPlace(selected.factor, shown, false);
    if (p) {
      this.moveFactor(selected.factor, p, true);
      this.redrawConnections(selected.factor);
      this.o.onChange?.();
    }
    this.disableFactorForShortTime(selected.factor);
  }

  // Dragging an icon (#15), or clicking it and then a spot on the canvas as in the reference version, takes it out of
  // the left panel; the study chooses one of them (#28). Icons on the canvas are only dragged (#264), and go back in
  // the left panel the way they came out of it (#356).

  private canLeavePanel(f: Factor, way: PlaceIcons) {
    return this.isOnCanvas(f) || (this.o.placeIcons ?? way) === way;
  }

  private canPutBack(f: Factor, shown: XY, way: PlaceIcons) {
    return !f.fixed && (this.o.placeIcons ?? way) === way && backInLeftPanel(this.cs, this.fs.iconSize, shown);
  }

  private startDrag(f: Factor, p: XY) {
    if (this.drawing.state !== "notStarted" || this.audioCue || this.selection?.kind === "bin" || !this.canMove(f) || !this.canLeavePanel(f, "drag")) return;
    this.drag = { factor: f, start: { x: p.x, y: p.y }, from: f.at, fromPlaced: f.placed, moved: false };
  }

  private onDragMove(shown: XY) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved) {
      if (distance(shown, d.start) < DRAG_DISTANCE) return;
      d.moved = true;
      this.removeHighlight();
    }
    this.moveFactor(d.factor, this.unzoomed(shown), this.inDrawingArea(shown));
    this.redrawConnections(d.factor);
  }

  /** Puts a dragged icon back before a resize, whose coordinates `from` would no longer match. */
  private cancelDrag() {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    this.moveFactor(d.factor, d.from, d.fromPlaced);
    this.redrawConnections(d.factor);
  }

  /** Places a dragged icon where it is released, or puts it back where it came from when it may not go there; released over the left panel it goes back in there. */
  private onDragEnd(shown: XY) {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    if (d.fromPlaced && this.canPutBack(d.factor, shown, "drag")) return this.removeFactor(d.factor);
    const p = this.dropPlace(d.factor, shown, true);
    this.moveFactor(d.factor, p ?? d.from, p ? true : d.fromPlaced);
    this.redrawConnections(d.factor);
    this.removeHighlight();
    if (p) this.o.onChange?.();
  }

  private onFactor(f: Factor) {
    if (this.disabledFactor === f) return;
    if (this.selection?.kind === "bin") {
      this.reset();
      if (this.isOnCanvas(f) && !f.fixed) {
        this.removeFactor(f);
        this.disableFactorForShortTime(f);
        return;
      }
    }
    // With dragging chosen, an icon in the left panel is not selected: its highlight would suggest that a click on the canvas places it.
    if (!this.audioCue && !this.canLeavePanel(f, "click")) return;
    if (this.selection?.kind === "factor" && this.selection.factor === f) this.removeHighlight();
    else this.drawHighlight(f.image, { kind: "factor", factor: f });

    if (this.audioCue && !f.fixed) {
      if (f.audio) {
        this.o.playAudio(f.audio);
        setTimeout(() => this.removeHighlight(), 1000);
      }
      this.audioCue = false;
      return;
    }

    if (this.isOnCanvas(f)) {
      if (this.drawing.state === "typeSelected") {
        this.drawing = { state: "tailPositioned", weight: this.drawing.weight, from: f };
      } else if (this.drawing.state === "tailPositioned") {
        if (this.drawing.from === f) {
          this.undoArrowStart(this.drawing.weight);
        } else if (this.wrongDirection(this.drawing.from, f, this.drawing.weight)) {
          this.reset();
          this.o.onDirectionError?.();
        } else {
          this.addConnection(this.drawing.from, f, this.drawing.weight);
          this.reset();
        }
      }
    }
    this.disableFactorForShortTime(f);
  }

  private undoArrowStart(weight: number) {
    this.drawing = { state: "typeSelected", weight };
    this.drawHighlight(this.arrowButtons.get(weight)!, { kind: "arrowButton", weight });
  }

  private onArrowButton(weight: number) {
    if (this.blockUI) return;
    if (this.drawing.state === "notStarted" || this.drawing.weight !== weight) {
      this.reset();
      this.drawing = { state: "typeSelected", weight };
      this.drawHighlight(this.arrowButtons.get(weight)!, { kind: "arrowButton", weight });
    } else {
      this.reset();
    }
    this.blockUI = true;
    setTimeout(() => (this.blockUI = false), 500);
  }

  private onConnection(c: Connection) {
    if (this.selection?.kind === "bin") {
      this.removeConnection(c);
      this.reset();
    } else if (this.selection?.kind === "connection" && this.selection.connection === c) this.removeHighlight();
    else this.drawHighlight(c.object, { kind: "connection", connection: c });
  }

  private onQuestion() {
    this.reset();
    this.audioCue = true;
    const question = this.buttons.get("question");
    if (question) this.drawHighlight(question, { kind: "question" });
  }

  /** The icon or arrow clicked after the bin is removed (#204); clicking the bin again cancels that. */
  private onBin() {
    if (this.blockBin) return;
    // Works around double events on iOS, as for the arrow buttons; also when cancelling, or the duplicate turns it on again.
    this.blockBin = true;
    setTimeout(() => (this.blockBin = false), 500);
    const cancel = this.selection?.kind === "bin";
    this.reset();
    const bin = this.buttons.get("bin");
    if (cancel || !bin) return;
    this.drawHighlight(bin, { kind: "bin" });
  }

  /** Puts an icon back in the left panel without its arrows; an added concept is deleted. */
  private removeFactor(f: Factor) {
    if (f.custom) return this.removeCustomIcon(f);
    for (const c of this.connectionsOf(f)) this.removeConnection(c);
    this.moveFactor(f, f.home, false);
    // Removing the arrows reports a change too, but while the icon is not back yet, and an icon can have none (#356).
    this.o.onChange?.();
  }

  /**
   * Adds a concept the participant named to the drawing area, at a free place near its centre.
   * Returns why it can't be added, or null.
   */
  addCustomIcon(name: string): string | null {
    const error = customIconNameError(name, this.factors.map((f) => f.name));
    if (error) return error;
    const taken = this.factors.filter((f) => this.isOnCanvas(f)).map((f) => f.at);
    this.placeCustomIcon(name.trim(), freeSpot(this.cs, this.fs.iconSize, this.fs.minIconDistance, taken));
    this.o.onChange?.();
    return null;
  }

  private placeCustomIcon(name: string, at: XY) {
    this.removeHighlight();
    this.addFactor({ name, label: "", fixed: false, start: false, custom: true, audio: "", image: conceptObject(name, this.fs.iconSize, at), home: at });
    this.canvas.requestRenderAll();
  }

  private removeCustomIcon(f: Factor) {
    for (const c of this.connectionsOf(f)) this.removeConnection(c);
    this.canvas.remove(f.image);
    this.factors.splice(this.factors.indexOf(f), 1);
    if (this.hoveredFactor === f) this.hoveredFactor = null;
    this.canvas.requestRenderAll();
    this.o.onChange?.();
  }

  // Zoom (#37) ------------------------------------------------------------

  // The buttons go to the next power of ZOOM_STEP, so they come back to exactly 100% from the lowest zoom (#304).
  zoomIn() {
    this.zoomAround(ZOOM_STEP ** (Math.floor(zoomSteps(this.view.zoom) + 1e-9) + 1));
  }

  zoomOut() {
    this.zoomAround(ZOOM_STEP ** (Math.ceil(zoomSteps(this.view.zoom) - 1e-9) - 1));
  }

  resetZoom() {
    this.setView(NO_ZOOM);
  }

  private zoomAround(zoom: number, at: XY = { x: this.cs.mappingCenterX, y: this.cs.h / 2 }) {
    this.setView(zoomAt(this.cs, this.view, zoom, at, this.scale));
  }

  private get scale() {
    return this.o.largeCanvas ? LARGE_CANVAS : 1;
  }

  /** Whether more of the canvas than shows at `v` can be moved into view. */
  private canPan(v: View) {
    return this.scale * v.zoom > 1;
  }

  /** Whether the drawing area shows other than at 100% and in the middle. */
  private get viewMoved() {
    return this.view.zoom !== 1 || this.view.x !== 0 || this.view.y !== 0;
  }

  /** Whether what is on the drawing area can reach over the panels: on the larger canvas also at 100% in the middle (#304). */
  private get reachesPanels() {
    return this.viewMoved || this.scale > 1;
  }

  private setView(v: View) {
    this.view = clampView(this.cs, v, this.scale);
    for (const f of this.factors) this.placeFactor(f);
    this.placePracticeImage();
    this.redrawConnections();
    const s = this.selection;
    const target = s?.kind === "factor" ? s.factor.image : s?.kind === "connection" ? s.connection.object : null;
    if (s && target) this.drawHighlight(target, s);
    this.canvas.requestRenderAll();
    this.emitIconLabels();
    this.o.onZoom?.(this.view);
  }

  /** Zooms with the mouse wheel or a pinch on a touchpad, and with a pinch on a touch screen; dragging the empty drawing area moves it. */
  private listenForZoom() {
    const { canvas } = this;
    canvas.on("mouse:wheel", ({ e }) => {
      const at = canvas.getViewportPoint(e);
      if (!this.inDrawingArea(at)) return;
      // Browsers report a pinch on a touchpad as the wheel with Ctrl held.
      if (this.o.wheelZoom === false && !e.ctrlKey) return;
      e.preventDefault();
      // Firefox may scroll by lines instead of pixels.
      const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY;
      this.zoomAround(this.view.zoom * ZOOM_STEP ** (-pixels / 100), at);
    });
    canvas.on("mouse:down", ({ e, target }) => {
      const at = canvas.getViewportPoint(e);
      if (!target && !this.pinch && this.inDrawingArea(at)) this.panFrom = { at, view: this.view };
    });
    canvas.on("mouse:move", ({ e }) => {
      const at = canvas.getViewportPoint(e);
      if (this.pendingClick) {
        if (distance(at, this.pendingClick) <= DRAG_DISTANCE) return;
        this.pendingClick = null;
      }
      if (!this.panFrom || this.pinch) return;
      const { view } = this.panFrom;
      if (this.canPan(view)) this.setView({ ...view, x: view.x + at.x - this.panFrom.at.x, y: view.y + at.y - this.panFrom.at.y });
    });
    canvas.on("mouse:up", () => {
      const click = this.pendingClick;
      this.pendingClick = null;
      this.panFrom = null;
      if (click && !this.pinch) this.onEmptyClick(click);
    });

    const el = canvas.upperCanvasEl;
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      this.touches.set(e.pointerId, canvas.getViewportPoint(e));
      if (this.touches.size === 2) {
        this.panFrom = null;
        this.pendingClick = null;
        this.cancelDrag();
        this.pinch = this.pinchNow();
      }
    });
    el.addEventListener("pointermove", (e) => {
      if (!this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, canvas.getViewportPoint(e));
      if (!this.pinch || this.touches.size !== 2) return;
      const now = this.pinchNow();
      const v = zoomAt(this.cs, this.view, (this.view.zoom * now.distance) / this.pinch.distance, this.pinch.middle, this.scale);
      this.setView({ ...v, x: v.x + now.middle.x - this.pinch.middle.x, y: v.y + now.middle.y - this.pinch.middle.y });
      this.pinch = now;
    });
    const lift = (e: PointerEvent) => {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
    };
    el.addEventListener("pointerup", lift);
    el.addEventListener("pointercancel", lift);
  }

  private pinchNow() {
    const [a, b] = [...this.touches.values()] as [XY, XY];
    return { distance: Math.max(1, distance(a, b)), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }

  /** Shows an icon at its place at the zoom of the drawing area; icons in the left panel are not zoomed. */
  private placeFactor(f: Factor) {
    const onCanvas = this.isOnCanvas(f);
    const zoomed = onCanvas && this.reachesPanels;
    const size = this.fs.iconSize * (onCanvas ? this.view.zoom : 1);
    if (f.image instanceof FabricImage) sizeImage(f.image, size);
    else f.image.scale(size / CONCEPT_SIZE);
    const p = onCanvas ? toView(this.cs, this.view, f.at) : f.at;
    f.image.set({ left: p.x, top: p.y, clipPath: zoomed ? this.clip : undefined });
    f.image.setCoords();
  }

  /** The size of an icon, unzoomed. */
  private sizeOf(f: Factor) {
    const zoom = this.isOnCanvas(f) ? this.view.zoom : 1;
    return { w: f.image.getScaledWidth() / zoom, h: f.image.getScaledHeight() / zoom };
  }

  private inDrawingArea(p: XY) {
    return p.x > this.cs.leftSideWidth && p.x < this.cs.w - this.cs.rightSideWidth && p.y >= 0 && p.y <= this.cs.h;
  }

  private placeClip() {
    const { cs } = this;
    this.clip.set({ left: cs.leftSideWidth + cs.borderWidth, top: 0, width: cs.availableWidth - 2 * cs.borderWidth, height: cs.h });
    this.clip.setCoords();
  }

  // Helpers -------------------------------------------------------------

  private canMove(f: Factor) {
    if (!f.fixed) return true;
    return !!(f.start ? this.o.startIconMovable : f.center ? this.o.centerIconMovable : this.o.fixedIconMovable);
  }

  /** With a start icon, the start and end icon are marked as such; an end icon alone and the center icon stay as they were. */
  private badgeOf(f: Factor): IconLabel["badge"] {
    if (!f.fixed || f.center || !this.startFactor) return undefined;
    return f.start ? "Start" : "End";
  }

  private get startFactor() {
    return this.factors.find((f) => f.start);
  }

  private get endFactor() {
    return this.factors.find((f) => f.fixed && !f.start && !f.center);
  }

  /** With the direction check, no arrow points into the start icon or away from the end icon; a double-headed arrow does both. */
  private wrongDirection(from: Factor, to: Factor, weight: number) {
    if (!this.o.directionCheck) return false;
    const start = this.startFactor;
    const end = this.endFactor;
    const touches = (f: Factor | undefined) => !!f && (f === from || f === to);
    if (weight === 0) return touches(start) || touches(end);
    return to === start || from === end;
  }

  /**
   * With the direction check and both a start and an end icon: true when no path of arrows leads from
   * the start icon to the end icon, so the participant can't continue yet (Surya's check on Continue).
   */
  pathMissing(): boolean {
    const start = this.startFactor;
    const end = this.endFactor;
    if (!this.o.directionCheck || !start || !end) return false;
    const reached = new Set<Factor>([start]);
    const queue = [start];
    while (queue.length) {
      const f = queue.shift()!;
      for (const c of this.connections) {
        const next = c.from === f ? c.to : c.weight === 0 && c.to === f ? c.from : null;
        if (next && !reached.has(next)) {
          reached.add(next);
          queue.push(next);
        }
      }
    }
    return !reached.has(end);
  }

  /**
   * Where `f` released at `shown` goes, or null when it may not go there: clear of the left panel on the screen, where
   * the panel is not zoomed but the icon is (#265). When that place is taken, the released point itself, as before.
   */
  private dropPlace(f: Factor, shown: XY, dragged: boolean): XY | null {
    const clear = clearOfLeftPanel(this.cs, this.fs.iconSize * this.view.zoom, shown);
    // On the larger canvas (#304) the panels cover part of it, so a place is only taken from the drawing area on the screen.
    const places = [clear, shown].filter((p) => this.inDrawingArea(p)).map((p) => fromView(this.cs, this.view, p));
    return places.find((p) => this.canPlace(f, p, dragged)) ?? null;
  }

  /** A point on the screen as a point of the unzoomed drawing area; the panels are not zoomed. */
  private unzoomed(shown: XY): XY {
    return this.inDrawingArea(shown) ? fromView(this.cs, this.view, shown) : { x: shown.x, y: shown.y };
  }

  /** Whether `f` may go to `p`; a dragged icon is under the pointer itself, so it doesn't count as too close. */
  private canPlace(f: Factor, p: XY, dragged: boolean) {
    const tooClose = this.factors.some((o) => !(dragged && o === f) && distance(p, o.at) < this.fs.minIconDistance);
    // Regular icons keep the reference check on their centre; the practice target is new and stays fully off the left panel.
    const overLeftPanel = f.fixed && toView(this.cs, this.view, p).x - (this.fs.iconSize * this.view.zoom) / 2 < this.cs.leftSideWidth;
    const underButtons = !!this.o.zoomButtons && underZoomButtons(this.cs, this.fs.iconSize, this.view, p);
    // On the larger canvas (#304) an icon also shows within the drawing area, so at 100% the edges are where they were.
    const offScreen = this.scale > 1 && outsideMappingArea(this.cs, this.fs.iconSize * this.view.zoom, toView(this.cs, this.view, p));
    return !tooClose && !overLeftPanel && !underButtons && !offScreen && !outsideMappingArea(this.cs, this.fs.iconSize, p, this.scale);
  }

  private isOnCanvas(f: Factor) {
    return f.placed;
  }

  // The reference version waited 1 s, which swallowed a second click meant to drop the highlight (#264). fabric already
  // ignores the mouse events a browser sends after a touch, so this only needs to catch an event repeated for one press.
  private disableFactorForShortTime(f: Factor) {
    this.disabledFactor = f;
    setTimeout(() => {
      if (this.disabledFactor === f) this.disabledFactor = null;
    }, 300);
  }

  private moveFactor(f: Factor, p: XY, placed: boolean) {
    f.at = p;
    f.placed = placed;
    this.placeFactor(f);
    this.canvas.bringObjectToFront(f.image);
    this.canvas.requestRenderAll();
    this.emitIconLabels();
    this.o.onMove?.();
  }

  private connectionsOf(f: Factor) {
    return this.connections.filter((c) => c.from === f || c.to === f);
  }

  private addConnection(from: Factor, to: Factor, weight: number) {
    if (from === to) return;
    // The reference version stacked a second arrow between the same icons exactly on top of the
    // first, so the participant could not see it and it was exported twice (#65).
    for (const c of this.connections) {
      if ((c.from === from && c.to === to) || (weight === 0 && c.weight === 0 && c.from === to && c.to === from)) this.removeConnection(c);
    }
    const object = this.connectionObject(from, to, weight);
    const c: Connection = { from, to, weight, object };
    object.on("mousedown", () => this.onConnection(c));
    this.connections.push(c);
    this.canvas.add(object);
    this.canvas.requestRenderAll();
    this.o.onChange?.();
  }

  private connectionObject(from: Factor, to: Factor, weight: number) {
    const { as } = this;
    const half = (f: Factor) => ({ x: this.sizeOf(f).w / 2, y: this.sizeOf(f).h / 2 });
    const g = connectionGeometry(from.at, to.at, half(from), half(to), as.margin, as.minLength);
    const arrow = arrowObject(g.start, g.length, as.headSize, as.lineWidth[weight]!, weight, arrowLabel(weight, as.used), g.angle);
    if (!this.reachesPanels) return arrow;
    const center = toView(this.cs, this.view, arrow.getCenterPoint());
    arrow.scale(this.view.zoom);
    arrow.setPositionByOrigin(new Point(center.x, center.y), "center", "center");
    arrow.set({ clipPath: this.clip });
    arrow.setCoords();
    return arrow;
  }

  private removeConnection(c: Connection) {
    this.canvas.remove(c.object);
    this.connections = this.connections.filter((x) => x !== c);
    this.canvas.requestRenderAll();
    this.o.onChange?.();
  }

  private redrawConnections(f?: Factor) {
    for (const c of f ? this.connectionsOf(f) : this.connections) {
      this.canvas.remove(c.object);
      // An icon dragged right over the other end has no direction to draw the arrow in; it comes back once they separate.
      if (c.from.image.left === c.to.image.left && c.from.image.top === c.to.image.top) continue;
      c.object = this.connectionObject(c.from, c.to, c.weight);
      c.object.on("mousedown", () => this.onConnection(c));
      this.canvas.add(c.object);
    }
    this.canvas.requestRenderAll();
  }

  /** The drawn arrows as [from, to, weight] (`getConnectionArrays`). */
  result(): [string, string, number][] {
    return this.connections.map((c) => [c.from.name, c.to.name, c.weight]);
  }

  /** Names of the icons the participant placed on the canvas; the fixed icons are always there. */
  placedIcons(): string[] {
    return this.factors.filter((f) => !f.fixed && this.isOnCanvas(f)).map((f) => f.name);
  }

  /** Names of the concepts the participant added. */
  customIcons(): string[] {
    return this.factors.filter((f) => f.custom).map((f) => f.name);
  }

  /** Where the icons are, so the screen can be drawn again for the screenshots. */
  layout(): MappingLayout {
    return {
      width: this.cs.w,
      height: this.cs.h,
      icons: this.factors.map((f) => ({
        name: f.name,
        fixed: f.fixed,
        ...(f.start ? { start: true } : {}),
        ...(f.center ? { center: true } : {}),
        ...(f.custom ? { custom: true } : {}),
        placed: this.isOnCanvas(f),
        ...f.at,
        ...this.sizeOf(f),
      })),
    };
  }

  snapshot(): MappingSnapshot {
    const index = new Map(this.factors.map((f, i) => [f, i]));
    const custom = this.factors.filter((f) => f.custom);
    return {
      width: this.cs.w,
      height: this.cs.h,
      icons: this.factors.filter((f) => !f.custom).map((f) => (this.isOnCanvas(f) ? { ...f.at } : null)),
      ...(custom.length ? { custom: custom.map((f) => ({ name: f.name, ...f.at })) } : {}),
      connections: this.connections.map((c) => [index.get(c.from)!, index.get(c.to)!, c.weight]),
    };
  }

  /** Puts a snapshot back, scaled to this window like `resize`; ignored when the icons no longer match. */
  async restore(s: MappingSnapshot) {
    await this.ready;
    if (s.icons.length !== this.factors.length) return;
    const old = canvasSettings(s.width, s.height);
    const { cs } = this;
    const scaled = (p: XY) => ({ x: cs.leftSideWidth + ((p.x - old.leftSideWidth) * cs.availableWidth) / old.availableWidth, y: (p.y * cs.h) / old.h });
    this.factors.forEach((f, i) => {
      const p = s.icons[i];
      if (p) this.moveFactor(f, scaled(p), true);
    });
    for (const c of s.custom ?? []) this.placeCustomIcon(c.name, scaled(c));
    for (const [from, to, weight] of s.connections) {
      const a = this.factors[from];
      const b = this.factors[to];
      if (a && b && this.isOnCanvas(a) && this.isOnCanvas(b) && this.as.used.includes(weight)) this.addConnection(a, b, weight);
    }
  }

  /** Where the fixed icon is, relative to the drawing area, or undefined without one. */
  fixedIconResult(): XY | undefined {
    const f = this.endFactor;
    return f && relativeToMappingArea(this.cs, f.at);
  }

  dispose() {
    void this.canvas.dispose();
  }
}
