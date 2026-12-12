export type DriveItemKind = "folder" | "file";

export interface CatalogItem {
  idx: number;
  secIdx: number;
  specIdx: number;
  catIdx: number;
  label: string;
  kind: DriveItemKind;
  driveId: string;
  url: string;
  messageId: number;
}

export interface CatalogSection {
  idx: number;
  specIdx: number;
  catIdx: number;
  title: string;
  messageIds: number[];
  itemIndices: number[];
}

export interface CatalogSpecialty {
  idx: number;
  catIdx: number;
  anchorId: number;
  title: string;
  indexLabel: string;
  sectionIndices: number[];
}

export interface CatalogCategory {
  idx: number;
  id: string;
  title: string;
  subtitle: string;
  specialtyIndices: number[];
}

export interface CatalogStats {
  categories: number;
  specialties: number;
  sections: number;
  items: number;
  uniqueDriveIds: number;
  rawDriveLinks: number;
}

export interface Catalog {
  version: number;
  generatedAt: string;
  source: string;
  stats: CatalogStats;
  categories: CatalogCategory[];
  specialties: CatalogSpecialty[];
  sections: CatalogSection[];
  items: CatalogItem[];
}

export interface DriveShortcutDetails {
  targetId: string;
  targetMimeType: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  webContentLink?: string;
  shortcutDetails?: DriveShortcutDetails;
}

export interface ResolvedDriveEntry {
  id: string;
  effectiveId: string;
  name: string;
  mimeType: string;
  effectiveMimeType: string;
  isFolder: boolean;
  isShortcut: boolean;
  sizeBytes: number | null;
  webViewLink: string;
}

export interface BreadcrumbNode {
  folderId: string;
  name: string;
  backRef?: string;
}
