function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

export function renderTextWithLinks(text) {
  const escaped = escapeHtml(String(text ?? ''));
  return escaped.replace(/https?:\/\/[^\s<]+/gi, (matchedUrl) => {
    let url = matchedUrl;
    let trailing = '';
    while (/[.,!?;:]$/.test(url) || (/[)\]}]$/.test(url) && !url.includes('('))) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trailing}`;
  });
}

function renderInlineText(text) {
  const tokenPattern = /\*\*(.+?)\*\*|\*([^*\n]+)\*|(https?:\/\/[^\s<]+)/gi;
  const parts = [];
  let lastIndex = 0;
  let match = tokenPattern.exec(text);

  while (match) {
    parts.push(escapeHtml(text.slice(lastIndex, match.index)));
    if (match[1] !== undefined) {
      parts.push(`<strong>${renderInlineText(match[1])}</strong>`);
    } else if (match[2] !== undefined) {
      parts.push(`<em>${renderInlineText(match[2])}</em>`);
    } else {
      parts.push(renderTextWithLinks(match[0]));
    }

    lastIndex = tokenPattern.lastIndex;
    match = tokenPattern.exec(text);
  }

  parts.push(escapeHtml(text.slice(lastIndex)));
  return parts.join('');
}

function splitTableRow(line) {
  let value = String(line ?? '').trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1);

  const cells = [];
  let cell = '';
  let escaped = false;
  for (const character of value) {
    if (character === '|' && !escaped) {
      cells.push(cell.trim().replace(/\\\|/g, '|'));
      cell = '';
      continue;
    }
    if (character === '\\' && !escaped) {
      escaped = true;
      cell += character;
      continue;
    }
    escaped = false;
    cell += character;
  }
  cells.push(cell.trim().replace(/\\\|/g, '|'));
  return cells;
}

function tableAlignment(delimiter) {
  const value = String(delimiter ?? '').trim();
  if (!/^:?-{3,}:?$/.test(value)) return '';
  if (value.startsWith(':') && value.endsWith(':')) return 'center';
  if (value.endsWith(':')) return 'right';
  if (value.startsWith(':')) return 'left';
  return '';
}

function isTableDelimiter(line) {
  const cells = splitTableRow(line);
  return cells.length > 1 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
}

function tableCellClass(alignment) {
  return alignment ? ` class="rich-table-align-${alignment}"` : '';
}

function renderTable(headerLine, delimiterLine, bodyLines) {
  const headers = splitTableRow(headerLine);
  const alignments = splitTableRow(delimiterLine).map(tableAlignment);
  const renderCells = (cells, tagName) => cells.map((cell, index) => (
    `<${tagName}${tableCellClass(alignments[index] || '')}>${renderInlineText(cell)}</${tagName}>`
  )).join('');
  const body = bodyLines.map((line) => {
    const cells = splitTableRow(line);
    return `<tr>${renderCells(headers.map((_, index) => cells[index] ?? ''), 'td')}</tr>`;
  }).join('');

  return `<div class="rich-table-scroll"><table><thead><tr>${renderCells(headers, 'th')}</tr></thead>${body ? `<tbody>${body}</tbody>` : ''}</table></div>`;
}

const headingPattern = /^###\s+(.+)$/;

export function renderRichTextHtml(text) {
  const blocks = [];
  const lines = String(text ?? '').split(/\r?\n/);
  let paragraphLines = [];
  let listType = '';
  let listItems = [];
  let codeLines = null;

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    blocks.push(`<p>${paragraphLines.map(renderInlineText).join('<br>')}</p>`);
    paragraphLines = [];
  };
  const flushList = () => {
    if (!listType || listItems.length === 0) return;
    blocks.push(`<${listType}>${listItems.map((item) => `<li>${renderInlineText(item)}</li>`).join('')}</${listType}>`);
    listType = '';
    listItems = [];
  };
  const flushCode = () => {
    if (!codeLines) return;
    blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
    codeLines = null;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s*```/.test(line)) {
      flushParagraph();
      flushList();
      if (codeLines) flushCode();
      else codeLines = [];
      continue;
    }
    if (codeLines) {
      codeLines.push(line);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      flushList();
      blocks.push(`<blockquote>${renderInlineText(quote[1])}</blockquote>`);
      continue;
    }

    if (line.includes('|') && isTableDelimiter(lines[index + 1])) {
      flushParagraph();
      flushList();
      const bodyLines = [];
      const delimiterLine = lines[index + 1];
      index += 2;
      while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
        bodyLines.push(lines[index]);
        index += 1;
      }
      index -= 1;
      blocks.push(renderTable(line, delimiterLine, bodyLines));
      continue;
    }

    const heading = line.match(headingPattern);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push(`<h3>${renderInlineText(heading[1])}</h3>`);
      continue;
    }

    const unorderedItem = line.match(/^\s*[-*]\s+(.+)$/);
    const orderedItem = line.match(/^\s*\d+\.\s+(.+)$/);
    const nextListType = unorderedItem ? 'ul' : orderedItem ? 'ol' : '';
    if (nextListType) {
      flushParagraph();
      if (listType && listType !== nextListType) flushList();
      listType = nextListType;
      listItems.push((unorderedItem || orderedItem)[1]);
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();
  flushCode();
  return blocks.join('');
}

function previewInlineText(text) {
  return renderTextWithLinks(String(text ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[img\s+\d+\]/gi, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1'));
}

// The Log list uses a compact, line-oriented preview. In particular, tables
// are flattened to readable rows so a clipped preview never exposes raw table
// delimiters or Markdown syntax.
export function renderRichTextPreviewHtml(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const previewLines = [];
  let inCodeBlock = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (/^\s*```/.test(line)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (!line) continue;

    if (!inCodeBlock && line.includes('|') && isTableDelimiter(lines[index + 1] ?? '')) {
      previewLines.push(splitTableRow(line).join(' · '));
      index += 1;
      while (index + 1 < lines.length && lines[index + 1].trim() && lines[index + 1].includes('|')) {
        index += 1;
        previewLines.push(splitTableRow(lines[index]).join(' · '));
      }
      continue;
    }

    const normalizedLine = line
      .replace(/^#{3,4}\s+/, '')
      .replace(/^[-*+]\s+/, '• ')
      .replace(/^>\s?/, '› ');
    previewLines.push(normalizedLine);
  }

  return previewLines
    .map(previewInlineText)
    .filter((line) => line.replace(/<[^>]*>/g, '').trim())
    .join('<br>');
}

export function renderRichTextEditorHtml(text) {
  let orderedIndex = 0;
  let inCodeBlock = false;
  const lines = String(text ?? '').split(/\r?\n/);
  return lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inCodeBlock = !inCodeBlock;
      return '<p class="entry-rich-editor-line entry-rich-blank-line" data-rich-blank-line><br></p>';
    }
    if (!line.trim()) {
      orderedIndex = 0;
      return '<p class="entry-rich-editor-line entry-rich-blank-line" data-rich-blank-line><br></p>';
    }

    let format = 'normal';
    let content = line;
    if (inCodeBlock) {
      format = 'code';
    }
    const unorderedItem = line.match(/^\s*[-*]\s+(.+)$/);
    const orderedItem = line.match(/^\s*\d+\.\s+(.+)$/);
    const quote = line.match(/^\s*>\s?(.*)$/);

    if (format === 'code') {
      orderedIndex = 0;
    } else if (unorderedItem) {
      format = 'bullet';
      content = unorderedItem[1];
    } else if (orderedItem) {
      format = 'numbered';
      content = orderedItem[1];
    } else if (quote) {
      format = 'quote';
      content = quote[1];
    }

    const numberAttribute = format === 'numbered'
      ? ` data-rich-number="${++orderedIndex}"`
      : '';
    if (format !== 'numbered') orderedIndex = 0;
    const renderedContent = format === 'code' ? escapeHtml(content) : renderInlineText(content);
    return `<p class="entry-rich-editor-line" data-rich-line data-rich-format="${format}"${numberAttribute}>${renderedContent}</p>`;
  }).join('');
}

function serializeRichTextInline(node) {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.nodeType !== 1) return '';

  const tagName = node.tagName.toLowerCase();
  if (tagName === 'br') return '\n';

  const content = Array.from(node.childNodes).map(serializeRichTextInline).join('');
  if (tagName === 'strong' || tagName === 'b') {
    return node.parentElement?.closest('strong, b') ? content : `**${content}**`;
  }
  if (tagName === 'em' || tagName === 'i') {
    return node.parentElement?.closest('em, i') ? content : `*${content}*`;
  }
  return content;
}

function serializeRichTextBlock(node) {
  if (node.nodeType === 3) return node.nodeValue.trim() ? node.nodeValue : '';
  if (node.nodeType !== 1) return '';

  const tagName = node.tagName.toLowerCase();
  if (tagName === 'ul' || tagName === 'ol') {
    const items = Array.from(node.children)
      .filter((child) => child.tagName.toLowerCase() === 'li')
      .map((item, index) => {
        const prefix = tagName === 'ul' ? '- ' : `${index + 1}. `;
        return `${prefix}${serializeRichTextInline(item)}`;
      });
    return items.join('\n');
  }
  return serializeRichTextInline(node);
}

export function serializeRichTextEditor(element) {
  let orderedIndex = 0;
  let previousWasLine = false;
  let previousNodeFormat = '';
  return Array.from(element.childNodes).map((node, index) => {
    const isLine = node.nodeType === 1
      && (node.hasAttribute('data-rich-line') || node.hasAttribute('data-rich-blank-line'));
    const separator = index === 0
      ? ''
      : (isLine || previousWasLine ? '\n' : '\n\n');
    previousWasLine = isLine;
    if (node.nodeType === 1 && node.hasAttribute('data-rich-blank-line')) {
      orderedIndex = 0;
      previousNodeFormat = '';
      return separator;
    }

    const format = node.nodeType === 1 ? node.getAttribute('data-rich-format') : '';
    const content = node.nodeType === 1 && node.hasAttribute('data-rich-line')
      ? serializeRichTextInline(node)
      : serializeRichTextBlock(node);
    if (!content.trim()) {
      orderedIndex = 0;
      previousNodeFormat = '';
      return separator;
    }

    let serialized = content;
    const nextNode = element.childNodes[index + 1];
    const nextFormat = nextNode?.nodeType === 1 ? nextNode.getAttribute('data-rich-format') : '';
    if (format === 'code') {
      orderedIndex = 0;
      serialized = `${previousWasLine && previousNodeFormat === 'code' ? '' : '```\n'}${content}${nextFormat === 'code' ? '' : '\n```'}`;
    } else if (format === 'bullet') {
      orderedIndex = 0;
      serialized = `- ${content}`;
    } else if (format === 'numbered') {
      orderedIndex += 1;
      serialized = `${orderedIndex}. ${content}`;
    } else if (format === 'quote') {
      orderedIndex = 0;
      serialized = `> ${content}`;
    } else {
      orderedIndex = 0;
    }
    previousNodeFormat = format;
    return `${separator}${serialized}`;
  }).join('');
}

export function parseRichTextSegments(text, photos) {
  const rawText = String(text ?? '');
  const markers = /\[img\s+(\d+)\]/gi;
  const segments = [];
  let lastIndex = 0;
  let match = markers.exec(rawText);

  while (match) {
    const photoIndex = Number(match[1]) - 1;
    const photo = photos[photoIndex];
    const rawTextBeforeImage = rawText.slice(lastIndex, match.index);
    const textBeforeImage = photo
      ? rawTextBeforeImage.replace(
        segments[segments.length - 1]?.type === 'image'
          ? /^\s+$/
          : /[ \t]*(?:\r?\n[ \t]*)+$/,
        '',
      )
      : rawTextBeforeImage;

    if (textBeforeImage) segments.push({ type: 'text', text: textBeforeImage });
    if (photo) {
      segments.push({ type: 'image', photoIndex });
    } else {
      segments.push({ type: 'text', text: match[0] });
    }

    lastIndex = markers.lastIndex;
    if (photo) {
      const textAfterImage = rawText.slice(lastIndex);
      const leadingLineBreak = textAfterImage.match(/^[ \t]*(?:\r?\n[ \t]*)+/);
      if (leadingLineBreak) lastIndex += leadingLineBreak[0].length;
    }
    match = markers.exec(rawText);
  }

  const remainingText = rawText.slice(lastIndex);
  if (remainingText) segments.push({ type: 'text', text: remainingText });

  const referencedPhotoIndexes = new Set(
    segments
      .filter((segment) => segment.type === 'image')
      .map((segment) => segment.photoIndex),
  );
  photos.forEach((_, photoIndex) => {
    if (!referencedPhotoIndexes.has(photoIndex)) {
      segments.push({ type: 'image', photoIndex, unreferenced: true });
    }
  });

  return segments;
}
