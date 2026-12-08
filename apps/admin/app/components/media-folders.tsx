import { folderPath, type MediaEntry, type MediaFolder } from "@mtool/schemas";
import type { ReactNode } from "react";
import { Dropdown, type DropdownItem } from "./dropdown";

/** The name of the top level, for files and folders outside any folder. */
export const ROOT_NAME = "Media";

export const childFolders = (folders: MediaFolder[], parentId: string | null) =>
  folders.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

/** Whether folder `id` is `ancestorId` or lies somewhere inside it. */
export function isInside(folders: MediaFolder[], id: string | null, ancestorId: string): boolean {
  const seen = new Set<string>();
  for (let f = folders.find((x) => x.id === id); f && !seen.has(f.id); f = folders.find((x) => x.id === f!.parentId)) {
    if (f.id === ancestorId) return true;
    seen.add(f.id);
  }
  return false;
}

/** Menu items for a media picker: a submenu per folder that holds files, then the files outside folders. */
export function mediaItems(media: MediaEntry[], folders: MediaFolder[], onSelect: (m: MediaEntry) => void, parentId: string | null = null): DropdownItem[] {
  const known = new Set(folders.map((f) => f.id));
  const inFolder = (m: MediaEntry) => (m.folderId && known.has(m.folderId) ? m.folderId : null) === parentId;
  const subfolders = childFolders(folders, parentId)
    .map((f) => ({ key: f.id, label: f.name, items: mediaItems(media, folders, onSelect, f.id) }))
    .filter((f) => f.items.length > 0);
  const files = media.filter(inFolder).map((m) => ({ key: m.id, label: m.name, onSelect: () => onSelect(m) }));
  return [...subfolders, ...files];
}

/** A dropdown of the top level and all folders, for uploading into a folder or moving to one without dragging. */
export function FolderPicker({
  ariaLabel,
  label,
  folders,
  onSelect,
  exclude,
  size,
}: {
  ariaLabel: string;
  label: ReactNode;
  folders: MediaFolder[];
  onSelect: (folderId: string | null) => void;
  /** A folder that is moved: it and the folders inside it are left out. */
  exclude?: string;
  size?: "sm" | "icon-sm";
}) {
  const options = folders
    .filter((f) => !exclude || !isInside(folders, f.id, exclude))
    .map((f) => ({ id: f.id, path: `${ROOT_NAME} / ${folderPath(folders, f.id)}` }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  return (
    <Dropdown
      ariaLabel={ariaLabel}
      label={label}
      size={size}
      items={[{ key: "root", label: ROOT_NAME, onSelect: () => onSelect(null) }, ...options.map((o) => ({ key: o.id, label: o.path, onSelect: () => onSelect(o.id) }))]}
    />
  );
}

/** The folder path shown for a folder, starting at the top level. */
export const folderLabel = (folders: MediaFolder[], id: string | null) => (id && folders.some((f) => f.id === id) ? `${ROOT_NAME} / ${folderPath(folders, id)}` : ROOT_NAME);
