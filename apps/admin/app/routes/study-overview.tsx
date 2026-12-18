import type { Study } from "@mtool/schemas";
import cloudDownloadIcon from "@material-symbols/svg-400/outlined/cloud_download-fill.svg";
import deleteForeverIcon from "@material-symbols/svg-400/outlined/delete_forever-fill.svg";
import editIcon from "@material-symbols/svg-400/outlined/edit-fill.svg";
import libraryAddIcon from "@material-symbols/svg-400/outlined/library_add-fill.svg";
import linkIcon from "@material-symbols/svg-400/outlined/link.svg";
import { Button } from "@mtool/ui/components/button";
import { Suspense, useState } from "react";
import { Await, Link, useRevalidator } from "react-router";
import { ActionButton } from "../components/action-button";
import { Container, Section, Title } from "../components/layout";
import { Modal } from "../components/modal";
import { dateString, dateTimeString, SortableTable } from "../components/sortable-table";
import { api, errorMessage, loadError } from "../lib/api";
import { sessionLines } from "../lib/sessions";
import { setError, setMessage } from "../lib/store";
import type { Route } from "./+types/study-overview";

// Not awaited, so the page shows a loading state until the studies arrive.
export function clientLoader() {
  return {
    studies: api.studies().catch((err: unknown) => {
      const message = loadError(err, "Sorry. Studies could not be retrieved.");
      if (message) setError(message);
      return [];
    }),
  };
}

export default function StudyOverview({ loaderData }: Route.ComponentProps) {
  return (
    <Section>
      <Container>
        <Title>Study Overview</Title>
        <Suspense fallback={<p className="py-12 text-center text-muted-foreground">Loading studies...</p>}>
          <Await resolve={loaderData.studies}>{(studies) => <Studies studies={studies} />}</Await>
        </Suspense>
      </Container>
    </Section>
  );
}

function Studies({ studies }: { studies: Study[] }) {
  const revalidator = useRevalidator();
  const [linkStudy, setLinkStudy] = useState<Study | null>(null);
  const [copied, setCopied] = useState(false);
  const [csvStudy, setCsvStudy] = useState<Study | null>(null);
  const [deleteStudy, setDeleteStudy] = useState<Study | null>(null);

  // The counts in the study list date from loading the page; sessions may have arrived since (#185).
  function openDownload(s: Study) {
    setCsvStudy(s);
    api
      .studies()
      .then((list) => {
        const fresh = list.find((x) => x.id === s.id);
        if (fresh) setCsvStudy((current) => (current?.id === s.id ? fresh : current));
      })
      .catch(() => undefined);
  }

  async function remove(study: Study) {
    setDeleteStudy(null);
    try {
      await api.deleteStudy(study.id);
      setMessage("Study successfully deleted!");
      await revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "Deletion failed!"));
    }
  }

  async function duplicate(study: Study) {
    try {
      await api.duplicateStudy(study.id);
      setMessage("Study successfully duplicated.");
      await revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "Error: Could not duplicate study."));
    }
  }

  // The participant app's host, taken from a participant link.
  const firstLink = studies[0]?.link;
  const offlineUrl = firstLink ? new URL("/offline", firstLink).href : undefined;

  const closeLink = () => {
    setCopied(false);
    setLinkStudy(null);
  };

  return (
    <>
      <SortableTable<Study>
        label="Study Overview"
        resizable
        rows={studies}
        rowKey={(s) => s.id}
        columns={[
          { name: "Name", value: (s) => s.settings.topic, sortable: true, minWidth: "120px" },
          { name: "Description", value: (s) => s.settings.description, sortable: true, minWidth: "120px" },
          { name: "Created at", value: (s) => dateString(s.createdAt), sortable: true, width: "175px" },
          { name: "Updated at", value: (s) => dateTimeString(s.updatedAt), sortValue: (s) => s.updatedAt, sortable: true, width: "190px" },
          {
            name: "Actions",
            // Room for all five buttons, now that two date columns share the width with Name and Description.
            width: "310px",
            pinned: true,
            cell: (s) => (
              <div className="flex -space-x-px">
                <ActionButton icon={editIcon} tooltip="Edit study" to={`/study/edit/${s.id}`} />
                <ActionButton icon={cloudDownloadIcon} tooltip="Download study data" onClick={() => openDownload(s)} />
                <ActionButton icon={linkIcon} tooltip="Get study link" onClick={() => setLinkStudy(s)} />
                <ActionButton icon={libraryAddIcon} tooltip="Duplicate study" onClick={() => void duplicate(s)} />
                <ActionButton icon={deleteForeverIcon} tooltip="Delete study" onClick={() => setDeleteStudy(s)} />
              </div>
            ),
          },
        ]}
      />
      <Section className="flex justify-center gap-4">
        <Button asChild>
          <Link to="/study/creation" prefetch="render">
            Add new study
          </Link>
        </Button>
        {offlineUrl && (
          <Button variant="outline" asChild>
            <a href={offlineUrl} target="_blank" rel="noreferrer">
              Go to offline participant app
            </a>
          </Button>
        )}
      </Section>

      {linkStudy && (
        <Modal
          title="Study link"
          onClose={closeLink}
          footer={
            <>
              <Button type="button" variant="outline" onClick={closeLink}>
                Close
              </Button>
              <Button
                type="button"
                variant={copied ? "success" : "info"}
                onClick={() => {
                  void navigator.clipboard?.writeText(linkStudy.link);
                  setCopied(true);
                }}
              >
                {copied ? "Link copied!" : "Copy link"}
              </Button>
            </>
          }
        >
          This is the link you can share with your participants:
          <div>
            <a href={linkStudy.link} id="study-link" target="_blank" rel="noopener noreferrer">
              {linkStudy.link}
            </a>
          </div>
        </Modal>
      )}

      {csvStudy && (
        <Modal
          title="Study download"
          onClose={() => setCsvStudy(null)}
          footer={
            <Button type="button" variant="outline" onClick={() => setCsvStudy(null)}>
              Close
            </Button>
          }
        >
          <p>
            <a href={api.csvLink(csvStudy.id)} download>
              Click on this link to download the study data
            </a>
          </p>
          <p>
            <a href={api.screenshotsLink(csvStudy.id)} download>
              Click on this link to download the screenshots
            </a>
          </p>
          {csvStudy.sessions && (
            <p id="study-sessions">
              {sessionLines(csvStudy.sessions).map((line, i) => (
                <span key={line}>
                  {i > 0 && <br />}
                  {line}
                </span>
              ))}
            </p>
          )}
        </Modal>
      )}

      {deleteStudy && (
        <Modal
          title="Study deletion"
          danger
          onClose={() => setDeleteStudy(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setDeleteStudy(null)}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={() => void remove(deleteStudy)}>
                Delete study
              </Button>
            </>
          }
        >
          <p>
            Study <strong>{deleteStudy.settings.topic}</strong> will be deleted. All the data related to the study will be erased.
          </p>
          <p>
            <strong className="text-destructive">Do you really want to proceed?</strong>
          </p>
        </Modal>
      )}
    </>
  );
}
