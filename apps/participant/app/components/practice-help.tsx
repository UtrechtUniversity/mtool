import zoomInIcon from "@material-symbols/svg-400/outlined/zoom_in.svg";
import { boxToView, canvasSettings, PRACTICE_HELP_WINDOW, practiceHelpSvg, type PracticeHelpOptions, type View } from "@mtool/mapping";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from "@mtool/ui/components/dialog";
import { useEffect, useState } from "react";

// Width to height of the help image (`practiceHelpSvg`): the drawing area of a `PRACTICE_HELP_WINDOW`.
const ASPECT = canvasSettings(PRACTICE_HELP_WINDOW.width, PRACTICE_HELP_WINDOW.height).availableWidth / PRACTICE_HELP_WINDOW.height;
// The enlarge button (`.practice-help-enlarge`) with its margin.
const ENLARGE_SPACE = 36;

/**
 * The help image of a Practice task the researcher composed (#26), at the top right of the drawing
 * area like the image of the default task. It is 40% of the drawing area wide, so it scales with the canvas (#305).
 * Like that image it lets clicks through to the canvas, so icons can be placed under it; its corner button enlarges it.
 * `left`: at the top left instead, so it doesn't cover a fixed icon at the top right (#270).
 * It is fixed on the drawing area: it zooms and moves with `view`, the zoom of the canvas (#303).
 * Its arrows are as thick next to the icons as on the canvas in this window (#367).
 */
export function PracticeHelpImage({ help, buttonClass, left = false, view }: { help: Omit<PracticeHelpOptions, "window">; buttonClass: string; left?: boolean; view: View }) {
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const resize = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const cs = canvasSettings(win.w, win.h);
  const svg = practiceHelpSvg({ ...help, window: { width: win.w, height: win.h } });
  const width = cs.availableWidth * 0.4;
  const height = width / ASPECT;
  const x = left ? cs.leftSideWidth + cs.practiceImageMargin : cs.w - cs.rightSideWidth - cs.practiceImageMargin - width;
  const shown = boxToView(cs, view, { x, y: cs.practiceImageMargin, width, height });
  // Like the canvas, hides what a zoom pushes over the panels.
  const area = { left: cs.leftSideWidth + cs.borderWidth, width: cs.availableWidth - 2 * cs.borderWidth };
  // The enlarge button stays in the corner of the part of the image in view, so one click still enlarges it zoomed in.
  const hiddenRight = Math.max(0, shown.x + shown.width - (area.left + area.width));
  const hiddenBottom = Math.max(0, shown.y + shown.height - cs.h);
  const inView = { width: shown.width - hiddenRight - Math.max(0, area.left - shown.x), height: shown.height - hiddenBottom - Math.max(0, -shown.y) };
  const enlargeable = inView.width >= ENLARGE_SPACE && inView.height >= ENLARGE_SPACE;
  return (
    <>
      <div className="practice-help-area" style={{ left: area.left, width: area.width, height: cs.h }}>
        <div className="practice-help" style={{ left: shown.x - area.left, top: shown.y, width: shown.width, height: shown.height }}>
          <div className="practice-help-image" data-testid="practice-help-image" dangerouslySetInnerHTML={{ __html: svg }} />
          {enlargeable && (
            <button
              type="button"
              className="practice-help-enlarge"
              aria-label="Enlarge the help image"
              style={{ right: 2 + hiddenRight, bottom: 2 + hiddenBottom }}
              onClick={() => setOpen(true)}
            >
              <Icon icon={zoomInIcon} className="size-full" />
            </button>
          )}
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} showCloseButton={false} className="sm:max-w-[90vw]">
          <DialogTitle className="sr-only">Help image</DialogTitle>
          <div className="practice-help-large" data-testid="practice-help-large" dangerouslySetInnerHTML={{ __html: svg }} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" className={buttonClass}>
                Close
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
