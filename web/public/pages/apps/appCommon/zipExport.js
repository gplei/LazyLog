import { zipSync } from '/vendor/fflate.js';

function fileExtension(filePath, fallback = '.jpg') {
  const match = String(filePath ?? '').match(/\.[A-Za-z0-9]+(?:\?|$)/);
  return match ? match[0].split('?')[0].toLowerCase() : fallback;
}

function safeFolderName(entry) {
  const date = String(entry.entry_date ?? 'log').replace(/[^0-9-]/g, '');
  return `${date || 'log'}-${Number(entry.id) || 'entry'}`;
}

function yamlTagList(tags) {
  return JSON.stringify((Array.isArray(tags) ? tags : [])
    .map((tag) => typeof tag === 'string' ? tag : tag?.name)
    .filter((tag) => typeof tag === 'string' && tag.trim())
    .map((tag) => tag.trim()));
}

function markdownForEntry(entry) {
  const rawText = String(entry.raw_text ?? '');
  const photos = Array.isArray(entry.photos) ? entry.photos : [];
  const missingPlaceholders = photos
    .map((_, index) => index + 1)
    .filter((number) => !new RegExp(`\\[img\\s+${number}\\]`, 'i').test(rawText));
  const body = missingPlaceholders.length > 0
    ? `${rawText}${rawText.endsWith('\n') ? '' : '\n'}\n${missingPlaceholders.map((number) => `[img ${number}]`).join('\n')}`
    : rawText;

  return `---\ndate: ${entry.entry_date}\ntags: ${yamlTagList(entry.tags)}\n---\n${body}`;
}

async function imageBytes(photo) {
  const response = await fetch(photo.file_path, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Unable to download image ${photo.file_path}.`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function downloadEntriesAsZip(entries, fileName = 'lazylog-export.zip', onProgress = () => {}) {
  const files = {};
  const detailedEntries = Array.isArray(entries) ? entries : [];
  if (detailedEntries.length === 0) throw new Error('There are no Logs to export.');

  for (let entryIndex = 0; entryIndex < detailedEntries.length; entryIndex += 1) {
    const entry = detailedEntries[entryIndex];
    const folder = safeFolderName(entry);
    files[`${folder}/log.md`] = new TextEncoder().encode(markdownForEntry(entry));
    for (let photoIndex = 0; photoIndex < (entry.photos || []).length; photoIndex += 1) {
      const photo = entry.photos[photoIndex];
      const bytes = await imageBytes(photo);
      files[`${folder}/images/img${photoIndex + 1}${fileExtension(photo.file_path)}`] = bytes;
    }
    onProgress(entryIndex + 1, detailedEntries.length);
  }

  const archive = zipSync(files, { level: 6 });
  const blob = new Blob([archive], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
