import { ALL_ARROWS, newPracticeTask, practiceTaskError, practiceTaskName, type MediaEntry, type MediaFolder, type PracticeTask, type PracticeTaskEntry } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Field, TextField } from "../components/fields";
import { Container, Section, Title } from "../components/layout";
import { PracticeTaskEditor } from "../components/practice-task-editor";
import { api, errorMessage, loadError } from "../lib/api";
import { setError, setMessage } from "../lib/store";
import type { Route } from "./+types/practice-creation";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [media, folders] = await Promise.all([api.media().catch(() => [] as MediaEntry[]), api.folders().catch(() => [] as MediaFolder[])]);
  if (!params.id) return { media, folders, entry: null };
  try {
    return { media, folders, entry: await api.practiceTask(params.id) };
  } catch (err) {
    const message = loadError(err, "Error: Could not fetch practice task.");
    if (message) setError(message);
    return { media, folders, entry: null };
  }
}

/** The studies of the task that already have sessions, whose participants did the task as it was. */
function SessionsWarning({ entry }: { entry: PracticeTaskEntry }) {
  const started = entry.studies.filter((s) => s.sessions > 0);
  if (!started.length) return null;
  return (
    <div className="mb-6 rounded-md bg-warning px-6 py-5 text-warning-foreground" role="alert">
      This practice task is used in {started.length === 1 ? "a study that already has" : "studies that already have"} participant sessions:{" "}
      {started.map((s) => `"${s.topic}"`).join(", ")}. Changes apply to every study that uses it, also for participants who start later.
    </div>
  );
}

export default function PracticeCreation({ loaderData }: Route.ComponentProps) {
  const { folders, entry } = loaderData;
  const [media, setMedia] = useState<MediaEntry[]>(loaderData.media);
  const navigate = useNavigate();
  const [name, setName] = useState(entry?.name ?? "");
  const [task, setTask] = useState<PracticeTask>(entry?.task ?? newPracticeTask());
  const [showWarning, setShowWarning] = useState(false);

  async function save() {
    window.scrollTo(0, 0);
    const parsedName = practiceTaskName.safeParse(name);
    if (!parsedName.success) {
      setShowWarning(true);
      return setError("Please enter a name for the practice task.");
    }
    const taskError = practiceTaskError(ALL_ARROWS, task);
    if (taskError) return setError(taskError);
    try {
      if (entry) {
        await api.updatePracticeTask(entry.id, parsedName.data, task);
        setMessage("Practice task updated successfully.");
      } else {
        await api.createPracticeTask(parsedName.data, task);
        setMessage("Practice task created successfully.");
      }
      navigate("/practice/overview");
    } catch (err) {
      setError(errorMessage(err, entry ? "Error: Could not update practice task." : "Error: Could not create practice task."));
    }
  }

  return (
    <Section>
      <Container>
        <Title>{entry ? "Edit Practice Task" : "Create Practice Task"}</Title>
        {entry && <SessionsWarning entry={entry} />}
        <TextField label="Name" required showWarning={showWarning} value={name} onChange={setName} />
        {entry && entry.studies.length > 0 && (
          <Field label="Used in">
            <p className="text-sm">{entry.studies.map((s) => s.topic).join(", ")}</p>
          </Field>
        )}
        <PracticeTaskEditor
          task={task}
          media={media}
          folders={folders}
          onChange={(f) => setTask((t) => f(t))}
          onUploaded={(uploaded) => {
            setMedia((m) => [...m, uploaded]);
            // A Practice task has no video to choose.
            setMessage(`File successfully uploaded! "${uploaded.name}" can now be selected${uploaded.type === "video" ? " in Study creation" : ""}.`);
          }}
        />
        <Section className="flex justify-end gap-3 px-0">
          <Button type="button" variant="destructive" onClick={() => navigate("/practice/overview")}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()}>
            {entry ? "Update practice task" : "Create practice task"}
          </Button>
        </Section>
      </Container>
    </Section>
  );
}
