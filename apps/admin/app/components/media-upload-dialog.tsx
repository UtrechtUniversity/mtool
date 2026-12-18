import type { MediaEntry, MediaFolder } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { useState } from "react";
import { useMediaUpload } from "./media-upload-form";
import { Modal } from "./modal";

/** Uploads media without leaving the page: in Study creation and in the Practice task editor (#357). */
export function MediaUploadDialog({ folders, onUploaded, onClose }: { folders: MediaFolder[]; onUploaded: (entry: MediaEntry) => void; onClose: () => void }) {
  const { fields, upload, busy, canUpload } = useMediaUpload({ folders });
  const [error, setUploadError] = useState<string | null>(null);
  // An upload cannot be aborted, so a dismissed dialog's result would close a newer one.
  const close = () => !busy && onClose();

  async function submit() {
    setUploadError(null);
    const result = await upload();
    if (!result) return;
    if ("error" in result) return setUploadError(result.error);
    onUploaded(result.entry);
  }

  return (
    <Modal
      title="New Media"
      onClose={close}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!canUpload} onClick={() => void submit()}>
            Upload media
          </Button>
        </>
      }
    >
      {/* The notification bar of the page is hidden behind the dialog. */}
      {error && (
        <div className="mb-4 rounded-md bg-destructive px-6 py-5 text-white" role="alert">
          {error}
        </div>
      )}
      {fields}
    </Modal>
  );
}
