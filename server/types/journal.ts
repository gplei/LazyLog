export type JournalTag = {
  id: number;
  name: string;
  pin: boolean;
};

export type JournalEntry = {
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  id: number;
  entry_date: string;
  raw_text: string;
  created_at: string;
  pin: boolean;
  deleted: boolean;
  updated_at_iso: string;
  cover_photo_path: string | null;
  cover_thumbnail_path: string | null;
  tags?: string[];
};

export type JournalPhoto = {
  id: number;
  entry_id: number;
  file_path: string;
  thumbnail_path: string;
  pin: boolean;
  sort_order: number;
  is_cover: boolean;
};

export type JournalEntryDetail = Omit<JournalEntry, 'tags'> & {
  photos: JournalPhoto[];
  tags: JournalTag[];
};
