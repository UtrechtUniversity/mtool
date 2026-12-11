import type { MediaFolder } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { useNavigate } from "react-router";
import { useMediaUpload } from "../components/media-upload-form";
import { Container, Section, Title } from "../components/layout";
import { api } from "../lib/api";
import { setError, setMessage } from "../lib/store";
import type { Route } from "./+types/media-upload";

// Media overview links here with the folder it shows, so the upload lands there.
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const folders = await api.folders().catch(() => [] as MediaFolder[]);
  const folderId = new URL(request.url).searchParams.get("folder");
  return { folders, folderId: folders.some((f) => f.id === folderId) ? folderId : null };
}

// The upload page of the reference version (mtool_web/media/upload.cljs).
export default function MediaUpload({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const { fields, upload, canUpload } = useMediaUpload(loaderData);
  const overviewOf = (folderId: string | null) => (folderId ? `/media/overview?folder=${folderId}` : "/media/overview");

  async function submit() {
    const result = await upload();
    if (!result) return;
    if ("error" in result) setError(result.error);
    else {
      setMessage("File successfully uploaded!");
      navigate(overviewOf(result.entry.folderId));
    }
  }

  return (
    <Section>
      <Container>
        <Title>New Media</Title>
        {fields}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="destructive" onClick={() => navigate(overviewOf(loaderData.folderId))}>
            Cancel
          </Button>
          <Button type="button" disabled={!canUpload} onClick={() => void submit()}>
            Upload media
          </Button>
        </div>
      </Container>
    </Section>
  );
}
