import type { PracticeTaskEntry } from "@mtool/schemas";
import deleteForeverIcon from "@material-symbols/svg-400/outlined/delete_forever-fill.svg";
import editIcon from "@material-symbols/svg-400/outlined/edit-fill.svg";
import libraryAddIcon from "@material-symbols/svg-400/outlined/library_add-fill.svg";
import { Button } from "@mtool/ui/components/button";
import { Suspense, useState } from "react";
import { Await, Link, useRevalidator } from "react-router";
import { ActionButton } from "../components/action-button";
import { Container, InfoBox, Section, Title } from "../components/layout";
import { Modal } from "../components/modal";
import { dateString, SortableTable } from "../components/sortable-table";
import { api, errorMessage, loadError } from "../lib/api";
import { setError, setMessage } from "../lib/store";
import type { Route } from "./+types/practice-overview";

// Not awaited, so the page shows a loading state until the practice tasks arrive.
export function clientLoader() {
  return {
    tasks: api.practiceTasks().catch((err: unknown) => {
      const message = loadError(err, "Sorry. Practice tasks could not be retrieved.");
      if (message) setError(message);
      return [];
    }),
  };
}

export default function PracticeOverview({ loaderData }: Route.ComponentProps) {
  return (
    <Section>
      <Container>
        <Title>Practice Task Overview</Title>
        <InfoBox>
          A practice task can be used in several studies: choose it under &quot;Practice task&quot; in Study creation. Changes to a practice task apply to every study
          that uses it.
        </InfoBox>
        <Suspense fallback={<p className="py-12 text-center text-muted-foreground">Loading practice tasks...</p>}>
          <Await resolve={loaderData.tasks}>{(tasks) => <Tasks tasks={tasks} />}</Await>
        </Suspense>
      </Container>
    </Section>
  );
}

function Tasks({ tasks }: { tasks: PracticeTaskEntry[] }) {
  const revalidator = useRevalidator();
  const [deleteTask, setDeleteTask] = useState<PracticeTaskEntry | null>(null);

  async function remove(task: PracticeTaskEntry) {
    setDeleteTask(null);
    try {
      await api.deletePracticeTask(task.id);
      setMessage("Practice task successfully deleted!");
      await revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "Deletion failed!"));
    }
  }

  async function duplicate(task: PracticeTaskEntry) {
    try {
      await api.duplicatePracticeTask(task.id);
      setMessage("Practice task successfully duplicated.");
      await revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "Error: Could not duplicate practice task."));
    }
  }

  return (
    <>
      <SortableTable<PracticeTaskEntry>
        label="Practice Task Overview"
        rows={tasks}
        rowKey={(t) => t.id}
        empty='No practice tasks yet. Click "Add new practice task" to create one.'
        columns={[
          { name: "Name", value: (t) => t.name, sortable: true },
          { name: "Used in", value: (t) => t.studies.map((s) => s.topic).join(", "), sortable: true },
          { name: "Created at", value: (t) => dateString(t.createdAt), sortable: true, width: "175px" },
          {
            name: "Actions",
            cell: (t) => (
              <div className="flex -space-x-px">
                <ActionButton icon={editIcon} tooltip="Edit practice task" to={`/practice/edit/${t.id}`} />
                <ActionButton icon={libraryAddIcon} tooltip="Duplicate practice task" onClick={() => void duplicate(t)} />
                <ActionButton
                  icon={deleteForeverIcon}
                  tooltip="Delete practice task"
                  onClick={() => setDeleteTask(t)}
                  reason={t.studies.length ? `Can't be deleted: used in ${t.studies.map((s) => `"${s.topic}"`).join(", ")}. Choose another practice task in these studies first.` : undefined}
                />
              </div>
            ),
          },
        ]}
      />
      <Section className="flex justify-center gap-4">
        <Button asChild>
          <Link to="/practice/creation">Add new practice task</Link>
        </Button>
      </Section>

      {deleteTask && (
        <Modal
          title="Practice task deletion"
          danger
          onClose={() => setDeleteTask(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setDeleteTask(null)}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={() => void remove(deleteTask)}>
                Delete practice task
              </Button>
            </>
          }
        >
          <p>
            Practice task <strong>{deleteTask.name}</strong> will be deleted.
          </p>
          <p>
            <strong className="text-destructive">Do you really want to proceed?</strong>
          </p>
        </Modal>
      )}
    </>
  );
}
