import { unzipSync } from '/vendor/fflate.js';

const MAX_ARCHIVE_BYTES = 25 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_ENTRY_BYTES = 12 * 1024 * 1024;
const MAX_LOG_BYTES = 2 * 1024 * 1024;
const MAX_FILE_COUNT = 100;
const MAX_COMPRESSION_RATIO = 200;
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const IMAGE_MIME_TYPES = {
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.webp': 'image/webp',
};

function readUint16(view, offset) {
  return view.getUint16(offset, true);
}

function readUint32(view, offset) {
  return view.getUint32(offset, true);
}

function decodeFileName(bytes, utf8) {
  try {
    return new TextDecoder(utf8 ? 'utf-8' : 'iso-8859-1', { fatal: utf8 }).decode(bytes);
  } catch {
    throw new Error('ZIP contains a filename that is not valid UTF-8.');
  }
}

function normalizeArchivePath(value) {
  const pathValue = String(value).replace(/\\/g, '/');
  if (!pathValue || pathValue.startsWith('/') || /^[A-Za-z]:/.test(pathValue)) {
    throw new Error(`ZIP path is not relative: ${value}`);
  }

  const segments = pathValue.split('/').filter(Boolean);
  if (segments.some((segment) => segment === '.' || segment === '..' || segment.includes('\0'))) {
    throw new Error(`ZIP path is unsafe: ${value}`);
  }
  return segments.join('/');
}

function findEndOfCentralDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimumOffset = Math.max(0, bytes.byteLength - 22 - 65535);
  for (let offset = bytes.byteLength - 22; offset >= minimumOffset; offset -= 1) {
    if (readUint32(view, offset) === EOCD_SIGNATURE) return offset;
  }
  throw new Error('The selected file is not a valid ZIP archive.');
}

function readArchiveManifest(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEndOfCentralDirectory(bytes);
  const diskNumber = readUint16(view, eocdOffset + 4);
  const centralDirectoryDisk = readUint16(view, eocdOffset + 6);
  const entriesOnDisk = readUint16(view, eocdOffset + 8);
  const entryCount = readUint16(view, eocdOffset + 10);
  const centralDirectorySize = readUint32(view, eocdOffset + 12);
  const centralDirectoryOffset = readUint32(view, eocdOffset + 16);
  const commentLength = readUint16(view, eocdOffset + 20);

  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount) {
    throw new Error('Multi-disk ZIP archives are not supported.');
  }
  if (entryCount === 0 || entryCount > MAX_FILE_COUNT) {
    throw new Error(`ZIP must contain between 1 and ${MAX_FILE_COUNT} files.`);
  }
  if (entryCount === 0xffff || centralDirectorySize === 0xffffffff || centralDirectoryOffset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported.');
  }
  if (eocdOffset + 22 + commentLength !== bytes.byteLength
    || centralDirectoryOffset + centralDirectorySize > bytes.byteLength) {
    throw new Error('ZIP central directory is invalid.');
  }

  const manifest = [];
  const names = new Set();
  let offset = centralDirectoryOffset;
  let totalUncompressedBytes = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.byteLength || readUint32(view, offset) !== CENTRAL_DIRECTORY_SIGNATURE) {
      throw new Error('ZIP contains an invalid central directory entry.');
    }

    const flags = readUint16(view, offset + 8);
    const compression = readUint16(view, offset + 10);
    const compressedSize = readUint32(view, offset + 20);
    const uncompressedSize = readUint32(view, offset + 24);
    const nameLength = readUint16(view, offset + 28);
    const extraLength = readUint16(view, offset + 30);
    const commentSize = readUint16(view, offset + 32);
    const externalAttributes = readUint32(view, offset + 38);
    const localHeaderOffset = readUint32(view, offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd + extraLength + commentSize > bytes.byteLength) {
      throw new Error('ZIP contains a truncated filename or metadata field.');
    }

    const rawName = decodeFileName(bytes.subarray(nameStart, nameEnd), (flags & 0x800) !== 0);
    const name = normalizeArchivePath(rawName);
    const isDirectory = rawName.endsWith('/');
    if (!name || names.has(name)) throw new Error(`ZIP contains a duplicate path: ${rawName}`);
    names.add(name);
    if (flags & 0x1) throw new Error(`Encrypted ZIP entries are not supported: ${name}`);
    if (compression !== 0 && compression !== 8) {
      throw new Error(`Unsupported compression method for ZIP entry: ${name}`);
    }
    if (localHeaderOffset >= bytes.byteLength) throw new Error(`Invalid local header for ZIP entry: ${name}`);
    if (!isDirectory && uncompressedSize > MAX_ENTRY_BYTES) {
      throw new Error(`ZIP entry is too large: ${name}`);
    }
    if (!isDirectory && compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO) {
      throw new Error(`ZIP entry has an unsafe compression ratio: ${name}`);
    }

    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
      throw new Error(`ZIP expands beyond the ${MAX_UNCOMPRESSED_BYTES / (1024 * 1024)} MB limit.`);
    }
    // Unix symlink entries must not be followed or extracted.
    const unixMode = (externalAttributes >>> 16) & 0xf000;
    if (unixMode === 0xa000) throw new Error(`ZIP symlinks are not supported: ${name}`);

    const isMarkdown = !isDirectory && /\.md$/i.test(name);
    const isImageDirectoryEntry = name.startsWith('images/') || name.includes('/images/');
    if (!isDirectory && !isMarkdown && !isImageDirectoryEntry) {
      throw new Error(`Unexpected file in ZIP package: ${name}`);
    }
    manifest.push({ name, isDirectory, compression, compressedSize, uncompressedSize });
    offset = nameEnd + extraLength + commentSize;
  }

  return { manifest, totalUncompressedBytes };
}

function fileExtension(pathValue) {
  const dot = pathValue.lastIndexOf('.');
  return dot >= 0 ? pathValue.slice(dot).toLowerCase() : '';
}

function imageTypeForPath(pathValue) {
  return IMAGE_MIME_TYPES[fileExtension(pathValue)] || null;
}

function decodeUtf8(bytes, label) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${label} must be valid UTF-8 text.`);
  }
}

function parseYamlScalar(value) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).replaceAll(trimmed[0] === '"' ? '\\"' : "''", trimmed[0] === '"' ? '"' : "'");
  }
  return trimmed;
}

function parseYamlTagList(value, lines, startIndex) {
  const trimmed = value.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const contents = trimmed.slice(1, -1).trim();
    if (!contents) return [];
    return contents.split(',').map(parseYamlScalar);
  }
  if (trimmed) return [parseYamlScalar(trimmed)];

  const tags = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    if (!line.startsWith('-')) break;
    tags.push(parseYamlScalar(line.slice(1)));
  }
  return tags;
}

function isValidImportDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return parsed.toISOString().slice(0, 10) === value;
}

function parseOptionalFrontMatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return { markdown, date: null, tags: [] };

  const frontMatter = match[1];
  const lines = frontMatter.split(/\r?\n/);
  let date = null;
  const tags = [];
  for (let index = 0; index < lines.length; index += 1) {
    const dateLine = lines[index].match(/^\s*date\s*:\s*(.*)$/i);
    if (dateLine) {
      const parsedDate = parseYamlScalar(dateLine[1]);
      if (!isValidImportDate(parsedDate)) {
        throw new Error(`Invalid import date: ${parsedDate}. Use YYYY-MM-DD.`);
      }
      date = parsedDate;
    }
    const tagLine = lines[index].match(/^\s*tags\s*:\s*(.*)$/i);
    if (!tagLine) continue;
    tags.push(...parseYamlTagList(tagLine[1], lines, index));
    break;
  }

  return {
    markdown: markdown.slice(match[0].length),
    date,
    tags: [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))],
  };
}

function resolveArchiveReference(value, markdownPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    throw new Error(`Image reference is not valid URL encoding: ${value}`);
  }
  const normalized = normalizeArchivePath(decoded);
  const markdownDirectory = markdownPath.includes('/') ? markdownPath.slice(0, markdownPath.lastIndexOf('/')) : '';
  const archivePath = normalizeArchivePath(markdownDirectory ? `${markdownDirectory}/${normalized}` : normalized);
  const relativePath = archivePath.slice(markdownDirectory ? `${markdownDirectory}/`.length : 0);
  if (!relativePath.startsWith('images/')) {
    throw new Error(`Image reference must point inside the Markdown file's images/: ${value}`);
  }
  return archivePath;
}

function resolvePlaceholderImagePath(number, markdownPath, imagePaths) {
  const markdownDirectory = markdownPath.includes('/') ? markdownPath.slice(0, markdownPath.lastIndexOf('/')) : '';
  const prefix = `${markdownDirectory ? `${markdownDirectory}/` : ''}images/img${number}`;
  const matches = [...imagePaths].filter((pathValue) => pathValue.startsWith(`${prefix}.`) && imageTypeForPath(pathValue));
  if (matches.length > 1) {
    throw new Error(`Image placeholder [img ${number}] matches multiple image files: ${matches.join(', ')}`);
  }
  return matches[0] || null;
}

function extractImageReferences(markdown, markdownPath, imagePaths) {
  const references = [];
  const byPath = new Map();
  const addReference = (pathValue) => {
    let reference = byPath.get(pathValue);
    if (!reference) {
      reference = { path: pathValue, number: references.length + 1 };
      references.push(reference);
      byPath.set(pathValue, reference);
    }
    return `[img ${reference.number}]`;
  };
  const withPlaceholders = markdown.replace(/\[img\s+(\d+)\]/gi, (match, rawNumber) => {
    const pathValue = resolvePlaceholderImagePath(Number(rawNumber), markdownPath, imagePaths);
    return pathValue ? addReference(pathValue) : match;
  });
  const imagePattern = /!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
  const convertedMarkdown = withPlaceholders.replace(imagePattern, (match, rawSource) => {
    const source = rawSource.startsWith('<') && rawSource.endsWith('>')
      ? rawSource.slice(1, -1)
      : rawSource;
    if (/^(?:[A-Za-z][A-Za-z\d+.-]*:|\/\/)/.test(source)) {
      throw new Error(`External image URLs are not allowed: ${source}`);
    }
    const pathValue = resolveArchiveReference(source, markdownPath);
    return addReference(pathValue);
  });
  return { convertedMarkdown, references };
}

function createFile(bytes, pathValue) {
  const type = imageTypeForPath(pathValue);
  if (!type) throw new Error(`Unsupported image type: ${pathValue}`);
  const fileName = pathValue.split('/').pop() || 'image';
  return new File([bytes], fileName, { type, lastModified: Date.now() });
}

export async function importLogZip(file) {
  if (!(file instanceof File) || !/\.zip$/i.test(file.name)) {
    throw new Error('Choose a ZIP file containing one or more Markdown files.');
  }
  if (file.size > MAX_ARCHIVE_BYTES) {
    throw new Error(`ZIP file is too large. The limit is ${MAX_ARCHIVE_BYTES / (1024 * 1024)} MB.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const { manifest, totalUncompressedBytes } = readArchiveManifest(bytes);
  const markdownManifests = manifest.filter((item) => !item.isDirectory && /\.md$/i.test(item.name));
  if (markdownManifests.length === 0) throw new Error('ZIP package must contain at least one Markdown file.');
  const markdownFiles = unzipSync(bytes, {
    filter: (entry) => markdownManifests.some((item) => item.name === entry.name),
  });
  const imagePaths = new Set(manifest.filter((item) => !item.isDirectory).map((item) => item.name));
  const entries = [];
  let referencedImageCount = 0;

  for (const markdownManifest of markdownManifests) {
    if (markdownManifest.uncompressedSize > MAX_LOG_BYTES) {
      throw new Error(`${markdownManifest.name} is too large. The limit is ${MAX_LOG_BYTES / (1024 * 1024)} MB.`);
    }
    const markdownBytes = markdownFiles[markdownManifest.name];
    if (!markdownBytes) throw new Error(`Unable to read ${markdownManifest.name} from the ZIP package.`);
    const markdown = decodeUtf8(markdownBytes, markdownManifest.name);
    const { markdown: bodyMarkdown, date, tags } = parseOptionalFrontMatter(markdown);
    const { convertedMarkdown, references } = extractImageReferences(bodyMarkdown, markdownManifest.name, imagePaths);
    const missing = references.filter((reference) => !imagePaths.has(reference.path));
    if (missing.length > 0) {
      throw new Error(`Missing image file(s) referenced by ${markdownManifest.name}: ${missing.map((reference) => reference.path).join(', ')}`);
    }
    const unsupported = references.filter((reference) => !imageTypeForPath(reference.path));
    if (unsupported.length > 0) {
      throw new Error(`Unsupported image file type(s) referenced by ${markdownManifest.name}: ${unsupported.map((reference) => reference.path).join(', ')}`);
    }
    const referencedPaths = new Set(references.map((reference) => reference.path));
    const imageFiles = unzipSync(bytes, {
      filter: (entry) => referencedPaths.has(entry.name),
    });
    const attachments = references.map((reference) => {
      const imageBytes = imageFiles[reference.path];
      if (!imageBytes) throw new Error(`Unable to read image file: ${reference.path}`);
      return createFile(imageBytes, reference.path);
    });
    referencedImageCount += references.length;
    entries.push({ name: markdownManifest.name, markdown: convertedMarkdown, date, tags, attachments });
  }

  return { entries, referencedImageCount, totalUncompressedBytes };
}
