const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

export function formatEntryDate(dateValue) {
  const date = String(dateValue ?? '');
  const parsedDate = new Date(`${date}T00:00:00Z`);

  if (!date || Number.isNaN(parsedDate.getTime())) return date;
  const [year, month, day] = date.split('-');
  return `${month}/${day}/${year} ${weekdayFormatter.format(parsedDate)}`;
}

export function formatShortDate(dateValue) {
  const date = String(dateValue ?? '');
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[2]}/${match[3]}/${match[1]}` : date;
}
