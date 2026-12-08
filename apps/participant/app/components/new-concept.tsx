import addIcon from "@material-symbols/svg-400/outlined/add.svg";
import type { Box } from "@mtool/mapping";
import { CUSTOM_ICON_MAX_LENGTH } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Input } from "@mtool/ui/components/input";
import { useId, useState } from "react";

/**
 * The "Create New Concept" box at the top of the left panel (#25), over the row the canvas keeps
 * free for it. `onAdd` returns why the concept can't be added, or null.
 */
export function NewConcept({ box, onAdd }: { box: Box; onAdd: (name: string) => string | null }) {
  const id = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="new-concept"
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      onSubmit={(e) => {
        e.preventDefault();
        const message = onAdd(name);
        setError(message);
        if (!message) setName("");
      }}
    >
      <label htmlFor={id}>Create New Concept</label>
      <div className="flex gap-1">
        <Input
          id={id}
          value={name}
          maxLength={CUSTOM_ICON_MAX_LENGTH}
          placeholder="e.g. 'School'"
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-9 min-w-0 bg-white"
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <Button type="submit" size="icon" aria-label="Add concept" disabled={!name.trim()}>
          <Icon icon={addIcon} />
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="new-concept-error">
          {error}
        </p>
      )}
    </form>
  );
}
