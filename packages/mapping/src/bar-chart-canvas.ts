import { BUTTON_LABELS, type ButtonLabelTexts, type ParticipantBarChart } from "@mtool/schemas";
import { FabricImage, FabricText, Point, Polygon, Rect, type Canvas, type FabricObject } from "fabric";
import { axisOutline, axisSettings, barChartPanelLayout, canvasSettings, type AxisSettings, type ButtonName, type ButtonPlaces, type CanvasSettings, type XY } from "./geometry.ts";
import { addButtons, createPanelCanvas, isTouch, layoutPanels, loadImage, placeButtons, sizeImage, type ButtonLabel } from "./mapping-canvas.ts";

// The bar chart screen of the reference version (participant/barChartScreen.js), on fabric 7.

export interface BarChartCanvasOptions {
  width: number;
  height: number;
  barChart: ParticipantBarChart;
  showPrevious: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onReplay: () => void;
  /** Called whenever the bars change. */
  onChange?: () => void;
  /** Called with the replay button, for its hover label as on a Mapping screen, whenever it moves or the mouse enters or leaves it (#368). */
  onButtonLabels?: (labels: ButtonLabel[]) => void;
  /** The texts of the labels (#300); absent: the defaults. */
  buttonLabels?: ButtonLabelTexts;
}

export class BarChartCanvas {
  readonly canvas: Canvas;
  private readonly panels: Rect[];
  private cs: CanvasSettings;
  private ax: AxisSettings;
  private readonly nBars: number;
  private readonly maxIcons: number;
  private axes: FabricObject[] = [];
  private buttons = new Map<ButtonName, FabricImage>();
  private replayHovered = false;
  private readonly b: ParticipantBarChart;
  /** Per bar: the next free position, counted from yStart as in the reference version. */
  private readonly bars: number[];
  private readonly icons = new Map<string, FabricImage>();
  private readonly o: BarChartCanvasOptions;
  readonly ready: Promise<void>;

  constructor(el: HTMLCanvasElement, o: BarChartCanvasOptions) {
    this.o = o;
    this.b = o.barChart;
    this.cs = canvasSettings(o.width, o.height);
    this.nBars = 1 + Math.floor((this.b.xEnd - this.b.xStart) / this.b.xStepSize);
    this.maxIcons = (this.b.yEnd - this.b.yStart) / this.b.yStepSize;
    this.bars = new Array<number>(this.nBars).fill(this.b.yStart);
    this.ax = axisSettings(this.cs, this.nBars, this.maxIcons);
    ({ canvas: this.canvas, panels: this.panels } = createPanelCanvas(el, this.cs, (p) => void this.onEmptyClick(p)));
    this.ready = this.setup();
  }

  private async setup() {
    const o = this.o;
    this.drawAxes();
    this.buttons = await addButtons(this.canvas, this.buttonPlaces(), {
      next: () => o.onNext(),
      replay: () => o.onReplay(),
      previous: () => o.onPrevious(),
    });
    const replay = this.buttons.get("replay")!;
    // Not on touch, as on a Mapping screen.
    replay.on("mouseover", (e) => {
      if (!isTouch(e.e)) this.hoverReplay(true);
    });
    replay.on("mouseout", () => this.hoverReplay(false));
    this.canvas.requestRenderAll();
    this.emitButtonLabels();
  }

  private hoverReplay(hovered: boolean) {
    if (hovered === this.replayHovered) return;
    this.replayHovered = hovered;
    this.emitButtonLabels();
  }

  private emitButtonLabels() {
    const box = this.buttons.get("replay")!.getBoundingRect();
    const label = (this.o.buttonLabels ?? BUTTON_LABELS).replay;
    this.o.onButtonLabels?.([{ key: "replay", label, left: box.left, top: box.top, w: box.width, h: box.height, hovered: this.replayHovered }]);
  }

  /** Does what a click on a button of `onButtonLabels` does, for the keyboard. */
  press(key: string) {
    if (key === "replay") this.o.onReplay();
  }

  private buttonPlaces(): ButtonPlaces {
    const { cs, o } = this;
    const size = cs.buttonSize;
    const panel = barChartPanelLayout(cs);
    return {
      next: { size, at: { x: cs.centerRightSide, y: cs.h - size / 2 } },
      replay: { size: panel.iconSize, at: panel.replay },
      ...(o.showPrevious ? { previous: { size, at: { x: cs.centerLeftSide, y: size / 2 } } } : {}),
    };
  }

  /** Lays the screen out again for a new window size, keeping the placed icons. */
  async resize(width: number, height: number) {
    await this.ready;
    this.cs = canvasSettings(width, height);
    this.ax = axisSettings(this.cs, this.nBars, this.maxIcons);
    this.canvas.setDimensions({ width, height });
    layoutPanels(this.panels, this.cs);
    this.canvas.remove(...this.axes);
    this.drawAxes();
    placeButtons(this.buttons, this.buttonPlaces());
    for (const [key, icon] of this.icons) {
      const [bar, pos] = key.split(":").map(Number) as [number, number];
      sizeImage(icon, this.ax.iconSize);
      icon.set({ left: this.ax.iconXCenters[bar]!, top: this.ax.iconYCenters[pos - this.b.yStart]! + 0.5 * bar });
      icon.setCoords();
      this.canvas.bringObjectToFront(icon);
    }
    this.canvas.requestRenderAll();
    this.emitButtonLabels();
  }

  private drawAxes() {
    const { cs, ax, b } = this;
    this.axes = [];
    const add = (...objects: FabricObject[]) => {
      this.axes.push(...objects);
      this.canvas.add(...objects);
    };
    const text = (value: string, left: number, top: number, originX: "left" | "center" | "right", originY: "top" | "center" | "bottom", fontSize = 18) =>
      new FabricText(value, { left, top, originX, originY, fontSize, selectable: false, evented: false });

    const title = text(b.title, cs.mappingCenterX, ax.titleSpaceY / 2, "center", "center", 40);
    // A long title would run over the icons at the top of the right panel (#368).
    title.scale(Math.min(1, (cs.availableWidth * 0.96) / title.width));
    add(title);
    add(this.axis(ax.w, 0), this.axis(ax.h, -90));

    this.bars.forEach((_, i) => {
      const x = ax.iconXCenters[i]!;
      add(
        new Rect({ left: x, top: ax.zeroPos.y, width: ax.tickWidth, height: ax.tickLength, fill: "black", originX: "center", originY: "top", selectable: false, evented: false }),
      );
      const label = new FabricText(String(b.xStart + i * b.xStepSize), {
        left: x,
        top: ax.zeroPos.y + ax.tickLength + 2,
        originX: "center",
        originY: "top",
        fontSize: 18,
        selectable: false,
        hoverCursor: "pointer",
      });
      label.on("mousedown", () => this.onLabel(i));
      add(label);
    });
    add(text(b.xTitle, ax.zeroPos.x + ax.w + ax.axisHeadSize, ax.zeroPos.y + ax.iconSize / 2, "left", "bottom"));

    for (let i = 0; i <= this.maxIcons; i++) {
      const y = ax.zeroPos.y - i * ax.iconSize;
      add(
        new Rect({ left: ax.zeroPos.x - ax.tickLength, top: y, width: ax.tickLength, height: ax.tickWidth, fill: "black", originX: "left", originY: "center", selectable: false, evented: false }),
        text(String(b.yStart + i * b.yStepSize), ax.zeroPos.x - ax.iconSize / 2, y, "center", "center"),
      );
    }
    add(text(b.yTitle, ax.zeroPos.x - ax.iconSize / 4, ax.zeroPos.y - ax.h, "right", "bottom"));
  }

  private axis(length: number, rotation: number) {
    return new Polygon(axisOutline(this.ax, length, rotation), { fill: "black", strokeWidth: 0, selectable: false, evented: false });
  }

  private key = (bar: number, pos: number) => `${bar}:${pos}`;

  /** Clicking the next free spot above a bar adds an icon there. */
  private async onEmptyClick(p: XY) {
    const { ax, b } = this;
    for (let i = 0; i < ax.iconXCenters.length; i++) {
      const x = ax.iconXCenters[i]!;
      const pos = this.bars[i]!;
      const y = ax.iconYCenters[pos - b.yStart];
      if (y !== undefined && Math.abs(p.x - x) < ax.iconSize / 2 && Math.abs(p.y - y) < ax.iconSize / 2) {
        await this.addIcon(i);
        break;
      }
    }
  }

  private async addIcon(bar: number) {
    const { ax, b } = this;
    const pos = this.bars[bar]!;
    const x = ax.iconXCenters[bar]!;
    const y = ax.iconYCenters[pos - b.yStart]!;
    this.bars[bar] = pos + 1;
    this.o.onChange?.();
    const icon = await loadImage(b.image, ax.iconSize, { x, y: y + 0.5 * bar });
    icon.on("mousedown", () => this.onIcon(bar, pos));
    this.icons.set(this.key(bar, pos), icon);
    this.canvas.add(icon);
    this.canvas.requestRenderAll();
  }

  /** Per bar the next free position, to put the bars back after a reload (#183). */
  snapshot(): number[] {
    return [...this.bars];
  }

  async restore(bars: number[]) {
    await this.ready;
    if (bars.length !== this.nBars) return;
    // Progress saved before #186 can hold a bar one step above yEnd; such a value was the bug, so it comes back as yEnd.
    const top = this.b.yStart + this.maxIcons;
    for (let i = 0; i < bars.length; i++) {
      const target = Math.min(bars[i]!, top);
      while (this.bars[i]! < target) await this.addIcon(i);
    }
  }

  private removeTop(bar: number) {
    const pos = this.bars[bar]! - 1;
    const icon = this.icons.get(this.key(bar, pos));
    if (icon) this.canvas.remove(icon);
    this.icons.delete(this.key(bar, pos));
    this.bars[bar] = pos;
    this.canvas.requestRenderAll();
    this.o.onChange?.();
  }

  // The reference version removed the top icon when the icon below it was clicked
  // (`onBarChartIconClicked`, an off-by-one); here clicking the top icon itself removes it.
  private onIcon(bar: number, pos: number) {
    if (pos === this.bars[bar]! - 1) this.removeTop(bar);
  }

  /** Clicking the X label of a bar with a single icon removes it (`onLabelClicked`). */
  private onLabel(bar: number) {
    if (this.bars[bar]! - this.b.yStart === 1) this.removeTop(bar);
  }

  /** [x, y] per bar (`getBarMapping`). */
  result(): [number, number][] {
    const b = this.b;
    return this.bars.map((pos, i) => [b.xStart + i * b.xStepSize, b.yStart + (pos - b.yStart) * b.yStepSize]);
  }

  /** For tests: the canvas position of the next free spot of a bar. */
  nextSpot(bar: number): Point | null {
    const y = this.ax.iconYCenters[this.bars[bar]! - this.b.yStart];
    return y === undefined ? null : new Point(this.ax.iconXCenters[bar]!, y);
  }

  dispose() {
    void this.canvas.dispose();
  }
}
