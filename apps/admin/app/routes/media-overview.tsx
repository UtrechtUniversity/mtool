import type { MediaEntry, MediaFolder } from "@mtool/schemas";
import cancelIcon from "@material-symbols/svg-400/outlined/cancel.svg";
import createFolderIcon from "@material-symbols/svg-400/outlined/create_new_folder.svg";
import moveIcon from "@material-symbols/svg-400/outlined/drive_file_move.svg";
import editIcon from "@material-symbols/svg-400/outlined/edit.svg";
import folderIcon from "@material-symbols/svg-400/outlined/folder.svg";
import folderOpenIcon from "@material-symbols/svg-400/outlined/folder_open.svg";
import searchIcon from "@material-symbols/svg-400/outlined/search.svg";
import visibilityIcon from "@material-symbols/svg-400/outlined/visibility-fill.svg";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Input } from "@mtool/ui/components/input";
import { Label } from "@mtool/ui/components/label";
import { cn } from "@mtool/ui/lib/utils";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link, useRevalidator, useSearchParams } from "react-router";
import { Container, Section, Title } from "../components/layout";
import { childFolders, FolderPicker, folderLabel, ROOT_NAME } from "../components/media-folders";
import { Modal } from "../components/modal";
import { dateString, SortableTable } from "../components/sortable-table";
import { api, errorMessage, loadError } from "../lib/api";
import { setError, setMessage } from "../lib/store";
import type { Route } from "./+types/media-overview";

export async function clientLoader() {
  try {
    const [media, folders] = await Promise.all([api.media(), api.folders()]);
    return { media, folders };
  } catch (err) {
    const message = loadError(err, "Sorry. Media could not be retrieved.");
    if (message) setError(message);
    return { media: [] as MediaEntry[], folders: [] as MediaFolder[] };
  }
}

// The search of Surya's Media overview (`matches-filter?` in media/overview_events.cljs).
const matches = (m: MediaEntry, term: string) => [m.name, m.filename, m.note, m.type].some((v) => v.toLowerCase().includes(term));

const MEDIA_DRAG = "application/x-mtool-media";
const FOLDER_DRAG = "application/x-mtool-folder";

function Preview({ media }: { media: MediaEntry | null }) {
  const player = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);

  if (!media) return <p>You can preview your media by clicking the eye button in the overview.</p>;

  const toggle = () => {
    const el = player.current;
    if (!el) return;
    if (playing) el.pause();
    else void el.play();
    setPlaying(!playing);
  };
  const button = (
    <Button type="button" className="mt-2" onClick={toggle}>
      {playing ? "Pause" : "Play"}
    </Button>
  );

  switch (media.type) {
    case "image":
      return (
        <div>
          <p>
            Showing <strong>{media.filename}</strong>
          </p>
          <img src={media.link} alt={media.name} style={{ maxHeight: "100px", width: "auto", height: "auto" }} />
        </div>
      );
    case "audio":
      return (
        <div>
          <p>
            File: <strong>{media.filename}</strong>
          </p>
          <audio key={media.id} ref={(el) => void (player.current = el)} src={media.link} onEnded={() => setPlaying(false)} />
          {button}
        </div>
      );
    case "video":
      return (
        <div>
          <div>
            <p>
              File <strong>{media.filename}</strong>
            </p>
            {/* A frame and the browser's controls, so a video that starts white visibly plays (#232). */}
            <video
              key={media.id}
              ref={(el) => void (player.current = el)}
              src={media.link}
              width={320}
              height={240}
              controls
              className="rounded-md border border-border bg-black"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
            />
          </div>
          {button}
        </div>
      );
  }
}

type FolderDialog = { folder: MediaFolder | null; name: string };

export default function MediaOverview({ loaderData }: Route.ComponentProps) {
  const { media, folders } = loaderData;
  const [preview, setPreview] = useState<MediaEntry | null>(null);
  const revalidator = useRevalidator();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<MediaEntry | null>(null);
  const [newName, setNewName] = useState("");
  const [folderDialog, setFolderDialog] = useState<FolderDialog | null>(null);
  const [deleteFolder, setDeleteFolder] = useState<MediaFolder | null>(null);
  // The folder a dragged file or folder is over: its id, or "" for the top level.
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const requested = params.get("folder");
  const current = folders.find((f) => f.id === requested) ?? null;
  const open = (id: string | null) => setParams(id ? { folder: id } : {});
  const folderOf = (m: MediaEntry) => (folders.some((f) => f.id === m.folderId) ? m.folderId : null);
  const term = search.trim().toLowerCase();
  // A search looks in all folders.
  const rows = term ? media.filter((m) => matches(m, term)) : media.filter((m) => folderOf(m) === (current?.id ?? null));

  async function run(action: () => Promise<unknown>, success: string, failure: string) {
    try {
      await action();
      setMessage(success);
      await revalidator.revalidate();
      return true;
    } catch (err) {
      setError(errorMessage(err, failure));
      return false;
    }
  }

  async function rename(row: MediaEntry, name: string) {
    if (!name.trim()) return setError("Error: Please enter a name.");
    try {
      const entry = await api.updateMedia(row.id, { name });
      setRenaming(null);
      if (preview?.id === row.id) setPreview(entry);
      setMessage("Media successfully renamed!");
      await revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "Error: Could not rename media."));
    }
  }

  async function remove(row: MediaEntry) {
    try {
      await api.deleteMedia(row.id);
      if (preview?.id === row.id) setPreview(null);
      setMessage(" Successfully deleted file!");
      await revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "Could not delete file! Currently in use in study."));
    }
  }

  const moveMedia = (id: string, folderId: string | null) =>
    run(() => api.updateMedia(id, { folderId }), `Media moved to ${folderLabel(folders, folderId)}.`, "Error: Could not move media.");
  const moveFolder = (id: string, parentId: string | null) =>
    id === parentId ? Promise.resolve(false) : run(() => api.updateFolder(id, { parentId }), `Folder moved to ${folderLabel(folders, parentId)}.`, "Error: Could not move folder.");

  async function saveFolder({ folder, name }: FolderDialog) {
    if (!name.trim()) return setError("Error: Please enter a name.");
    const done = folder
      ? await run(() => api.updateFolder(folder.id, { name }), "Folder successfully renamed!", "Error: Could not rename folder.")
      : await run(() => api.createFolder(name, current?.id ?? null), "Folder successfully created!", "Error: Could not create folder.");
    if (done) setFolderDialog(null);
  }

  async function removeFolder(folder: MediaFolder) {
    setDeleteFolder(null);
    if (await run(() => api.deleteFolder(folder.id), "Folder deleted. Its files and folders moved up a level.", "Error: Could not delete folder.")) {
      open(folder.parentId);
    }
  }

  // Files and folders are dropped on a folder in the tree; the "Move to" menus do the same without a mouse.
  const dropProps = (folderId: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(MEDIA_DRAG) && !e.dataTransfer.types.includes(FOLDER_DRAG)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropTarget(folderId ?? "");
    },
    onDragLeave: () => setDropTarget((t) => (t === (folderId ?? "") ? null : t)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDropTarget(null);
      const mediaId = e.dataTransfer.getData(MEDIA_DRAG);
      const movedFolderId = e.dataTransfer.getData(FOLDER_DRAG);
      if (mediaId) void moveMedia(mediaId, folderId);
      else if (movedFolderId) void moveFolder(movedFolderId, folderId);
    },
  });

  const folderButton = (id: string | null, children: ReactNode, depth: number) => (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        "w-full justify-start font-normal",
        (current?.id ?? null) === id && "bg-accent font-semibold",
        dropTarget === (id ?? "") && "ring-2 ring-primary",
      )}
      style={{ paddingLeft: `${0.5 + depth}rem` }}
      aria-current={(current?.id ?? null) === id ? "true" : undefined}
      onClick={() => open(id)}
      {...dropProps(id)}
      {...(id && {
        draggable: true,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.setData(FOLDER_DRAG, id);
          e.dataTransfer.effectAllowed = "move";
        },
      })}
    >
      {children}
    </Button>
  );

  const tree = (parentId: string | null, depth: number): ReactNode => {
    const children = childFolders(folders, parentId);
    if (children.length === 0) return null;
    return (
      <ul>
        {children.map((f) => (
          <li key={f.id}>
            {folderButton(
              f.id,
              <>
                <Icon icon={current?.id === f.id ? folderOpenIcon : folderIcon} className="size-5" />
                <span className="truncate">{f.name}</span>
              </>,
              depth,
            )}
            {tree(f.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <Container>
      <Section>
        <Title>Media Preview</Title>
        <Preview key={preview?.id ?? "none"} media={preview} />
      </Section>
      <Section>
        <Title>Media Overview</Title>
        <div className="relative mb-4">
          <Icon icon={searchIcon} className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 opacity-50" />
          <Input
            type="search"
            aria-label="Search media"
            placeholder="Search media files..."
            className="pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="grid gap-6 md:grid-cols-[12rem_minmax(0,1fr)]">
          <nav aria-label="Media folders" className="flex flex-col gap-2">
            <ul>
              <li>
                {folderButton(
                  null,
                  <>
                    <Icon icon={current ? folderIcon : folderOpenIcon} className="size-5" />
                    <span className="truncate">{ROOT_NAME}</span>
                  </>,
                  0,
                )}
                {tree(null, 1)}
              </li>
            </ul>
            <Button type="button" variant="outline" size="sm" onClick={() => setFolderDialog({ folder: null, name: "" })}>
              <Icon icon={createFolderIcon} />
              New folder
            </Button>
            <p className="text-xs">Drag files and folders onto a folder to move them.</p>
          </nav>
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="mr-auto font-semibold text-heading">{term ? "Search results in all folders" : folderLabel(folders, current?.id ?? null)}</p>
              {current && !term && (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={() => setFolderDialog({ folder: current, name: current.name })}>
                    Rename folder
                  </Button>
                  <FolderPicker ariaLabel="Move folder" label="Move folder" size="sm" folders={folders} exclude={current.id} onSelect={(id) => void moveFolder(current.id, id)} />
                  <Button type="button" variant="outline" size="sm" onClick={() => setDeleteFolder(current)}>
                    Delete folder
                  </Button>
                </>
              )}
            </div>
            <SortableTable<MediaEntry>
              label="Media Overview"
              resizable
              rows={rows}
              rowKey={(m) => m.id}
              rowProps={(m) => ({
                draggable: true,
                className: "cursor-grab",
                onDragStart: (e) => {
                  e.dataTransfer.setData(MEDIA_DRAG, m.id);
                  e.dataTransfer.effectAllowed = "move";
                },
              })}
              columns={[
                { name: "File name", value: (m) => m.filename, sortable: true },
                { name: "Name", value: (m) => m.name, sortable: true },
                { name: "Type", value: (m) => m.type, sortable: true, width: "80px" },
                { name: "Note", value: (m) => m.note, width: "100px" },
                { name: "Added at", value: (m) => dateString(m.addedAt), width: "140px" },
                // Also in search results, which come from all folders (#278).
                { name: "Folder", value: (m) => folderLabel(folders, folderOf(m)), sortable: true, width: "120px" },
                {
                  name: "",
                  // One column for the four buttons, so File name and Name keep the most room next to the folders (#201).
                  width: "160px",
                  pinned: true,
                  cell: (m) => (
                    <div className="flex">
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Preview ${m.name}`} onClick={() => setPreview(m)}>
                        <Icon icon={visibilityIcon} className="size-6" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Rename ${m.name}`}
                        onClick={() => {
                          setNewName(m.name);
                          setRenaming(m);
                        }}
                      >
                        <Icon icon={editIcon} className="size-6" />
                      </Button>
                      <FolderPicker
                        ariaLabel={`Move ${m.name}`}
                        label={<Icon icon={moveIcon} className="size-6" />}
                        size="icon-sm"
                        folders={folders}
                        onSelect={(id) => void moveMedia(m.id, id)}
                      />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete ${m.name}`} onClick={() => void remove(m)}>
                        <Icon icon={cancelIcon} className="size-6" />
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </div>
      </Section>
      <Section className="flex justify-center">
        <Button asChild>
          <Link to={current ? `/media/upload?folder=${current.id}` : "/media/upload"}>Upload media</Link>
        </Button>
      </Section>

      {renaming && (
        <Modal
          title="Rename media"
          onClose={() => setRenaming(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
              <Button type="submit" form="rename-media">
                Rename
              </Button>
            </>
          }
        >
          <form
            id="rename-media"
            onSubmit={(e) => {
              e.preventDefault();
              void rename(renaming, newName);
            }}
          >
            <Label htmlFor="media-name" className="mb-2 block font-bold text-heading">
              Name
            </Label>
            <Input id="media-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <p className="mt-1 text-xs">
              File <strong>{renaming.filename}</strong>. Studies that use this file keep working.
            </p>
          </form>
        </Modal>
      )}

      {deleteFolder && (
        <Modal
          title="Folder deletion"
          danger
          onClose={() => setDeleteFolder(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setDeleteFolder(null)}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={() => void removeFolder(deleteFolder)}>
                Delete folder
              </Button>
            </>
          }
        >
          <p>
            Folder <strong>{deleteFolder.name}</strong> will be deleted. Its files and folders move up to {folderLabel(folders, deleteFolder.parentId)}.
          </p>
          <p>
            <strong className="text-destructive">Do you really want to proceed?</strong>
          </p>
        </Modal>
      )}

      {folderDialog && (
        <Modal
          title={folderDialog.folder ? "Rename folder" : "New folder"}
          onClose={() => setFolderDialog(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setFolderDialog(null)}>
                Cancel
              </Button>
              <Button type="submit" form="media-folder">
                {folderDialog.folder ? "Rename" : "Create folder"}
              </Button>
            </>
          }
        >
          <form
            id="media-folder"
            onSubmit={(e) => {
              e.preventDefault();
              void saveFolder(folderDialog);
            }}
          >
            <Label htmlFor="folder-name" className="mb-2 block font-bold text-heading">
              Folder name
            </Label>
            <Input id="folder-name" maxLength={100} value={folderDialog.name} onChange={(e) => setFolderDialog({ ...folderDialog, name: e.target.value })} />
            {!folderDialog.folder && <p className="mt-1 text-xs">In {folderLabel(folders, current?.id ?? null)}.</p>}
          </form>
        </Modal>
      )}
    </Container>
  );
}
