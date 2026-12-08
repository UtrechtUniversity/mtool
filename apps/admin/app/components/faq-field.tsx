import arrowDownIcon from "@material-symbols/svg-400/outlined/arrow_downward.svg";
import arrowUpIcon from "@material-symbols/svg-400/outlined/arrow_upward.svg";
import cancelIcon from "@material-symbols/svg-400/outlined/cancel.svg";
import type { FaqItem } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { useState } from "react";
import { Field, TextField } from "./fields";
import { RichTextField } from "./rich-text-field";

export type FaqUpdate = (f: (faq: FaqItem[]) => FaqItem[]) => void;

const move = <T,>(list: T[], from: number, to: number) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/**
 * The FAQ of a Mapping screen (#29). The answer editor keeps its first onChange until its label
 * changes, so the label has the position and every change goes through `onChange` by position.
 */
export function FaqField({ screen, faq, showWarning, onChange }: { screen: number; faq: FaqItem[]; showWarning: boolean; onChange: FaqUpdate }) {
  // Keys that move with their item, so a moved answer editor keeps its text.
  const [keys, setKeys] = useState(() => faq.map(() => crypto.randomUUID()));
  const itemKeys = keys.length === faq.length ? keys : faq.map((_, i) => keys[i] ?? String(i));
  const set = (i: number, patch: Partial<FaqItem>) => onChange((list) => list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const reorder = (from: number, to: number) => {
    setKeys((k) => move(k, from, to));
    onChange((list) => move(list, from, to));
  };

  return (
    <Field label="FAQ" help="Optional. Questions and answers participants can open with a FAQ button on the screen.">
      {faq.map((f, i) => (
        <div key={itemKeys[i]} role="group" aria-label={`FAQ ${i + 1} of Mapping Screen ${screen}`} className="mb-4 rounded-md border bg-background px-4 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold text-heading">FAQ {i + 1}</span>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move FAQ ${i + 1} up`} disabled={i === 0} onClick={() => reorder(i, i - 1)}>
                <Icon icon={arrowUpIcon} className="size-5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move FAQ ${i + 1} down`} disabled={i === faq.length - 1} onClick={() => reorder(i, i + 1)}>
                <Icon icon={arrowDownIcon} className="size-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete FAQ ${i + 1}`}
                onClick={() => {
                  setKeys((k) => k.filter((_, j) => j !== i));
                  onChange((list) => list.filter((_, j) => j !== i));
                }}
              >
                <Icon icon={cancelIcon} className="size-5" />
              </Button>
            </div>
          </div>
          <TextField label={`Question ${i + 1}`} required showWarning={showWarning} value={f.question} onChange={(question) => set(i, { question })} />
          <RichTextField label={`Answer ${i + 1}`} required showWarning={showWarning} value={f.answer} onChange={(answer) => set(i, { answer })} />
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        onClick={() => {
          setKeys((k) => [...k, crypto.randomUUID()]);
          onChange((list) => [...list, { question: "", answer: "" }]);
        }}
      >
        Add FAQ
      </Button>
    </Field>
  );
}
