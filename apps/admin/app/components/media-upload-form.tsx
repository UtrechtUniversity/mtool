import { detectMediaType, MAX_FILE_SIZE_MB, UNSUPPORTED_MEDIA_MESSAGE, UPLOAD_ACCEPT, type MediaEntry, type MediaFolder } from "@mtool/schemas";
import uploadIcon from "@material-symbols/svg-400/outlined/upload.svg";
import { Icon } from "@mtool/ui/components/icon";
import { Input } from "@mtool/ui/components/input";
import { Progress } from "@mtool/ui/components/progress";
import { Textarea } from "@mtool/ui/components/textarea";
import { useState } from "react";
import { api, errorMessage } from "../lib/api";
import { Field } from "./fields";
import { FolderPicker, folderLabel } from "./media-folders";

export type UploadResult = { entry: MediaEntry } | { error: string | null };

/**
 * The fields of the upload page of the reference version (mtool_web/media/upload.cljs), without buttons,
 * so the page and the upload dialog of Study creation can place their own.
 */
export function useMediaUpload({ folders = [], folderId: initialFolderId = null }: { folders?: MediaFolder[]; folderId?: string | null } = {}) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [folderId, setFolderId] = useState<string | null>(initialFolderId);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  // Remounts the file input after an upload, so choosing the same file again works.
  const [fileInputKey, setFileInputKey] = useState(0);
  // The file chooser's filter can be switched off, so a file of any type can get here.
  const unsupported = !!file && !detectMediaType(file.name);

  async function upload(): Promise<UploadResult | null> {
    if (!file || unsupported || !name.trim()) return null;
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) return { error: `Media file is too large. Allowed are ${MAX_FILE_SIZE_MB} Mb.` };
    const form = new FormData();
    form.append("name", name.trim());
    form.append("note", note);
    if (folderId) form.append("folderId", folderId);
    form.append("file", file);
    setProgress(0);
    setBusy(true);
    try {
      const entry = await api.upload(form, (fraction) => setProgress(Math.round(fraction * 100)));
      setFile(null);
      setName("");
      setNote("");
      setFileInputKey((k) => k + 1);
      return { entry };
    } catch (err) {
      return { error: errorMessage(err, "Upload failed!") };
    } finally {
      setBusy(false);
    }
  }

  const fields = (
    <>
      <Field
        label="File"
        help={`Required and the maximum file size allowed is ${MAX_FILE_SIZE_MB} MB. Please make sure that the files can be used in the browser. We recommend .mp4 for videos, .mp3 for audio, and .png for images.`}
      >
        <label className="inline-flex cursor-pointer overflow-hidden rounded-md border text-sm shadow-xs">
          <input
            key={fileInputKey}
            className="sr-only"
            type="file"
            name="media"
            accept={UPLOAD_ACCEPT}
            aria-label="File"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <span className="flex h-9 items-center gap-2 bg-secondary px-4 text-secondary-foreground hover:bg-accent">
            <Icon icon={uploadIcon} />
            Choose a file…
          </span>
          {file && <span className="flex h-9 max-w-64 items-center truncate border-l px-4">{file.name}</span>}
        </label>
        {unsupported && (
          <p className="text-sm text-destructive" role="alert">
            {UNSUPPORTED_MEDIA_MESSAGE}
          </p>
        )}
      </Field>
      <Field label="Name" help="Required.">
        <Input type="text" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Note" help="Optional">
        <Textarea aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Field label="Folder" help="Optional. You can also move the file in Media overview later.">
        <FolderPicker ariaLabel="Folder" label={folderLabel(folders, folderId)} folders={folders} onSelect={setFolderId} />
      </Field>
      {busy && (
        <div className="mb-6 flex items-center gap-3">
          <Progress value={progress} aria-label="Upload progress" />
          <span className="w-12 shrink-0 text-right text-sm tabular-nums">{progress}%</span>
        </div>
      )}
    </>
  );

  return { fields, upload, busy, canUpload: !!file && !unsupported && !!name.trim() && !busy };
}
