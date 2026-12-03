const pad = number => String(number).padStart(2, '0');

function fileDate(timestamp) {
  if (!Number.isFinite(timestamp)) return null;
  const local = new Date(timestamp);
  if (!Number.isFinite(local.getTime())) return null;
  const year = local.getFullYear();
  if (year < 1 || year > 9999) return null;
  const date = `${String(year).padStart(4, '0')}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`;
  const time = `${pad(local.getHours())}:${pad(local.getMinutes())}`;
  return { date, time, timestamp, fromExif: false };
}

function exifDate(value, offset) {
  const match = typeof value === 'string' && /^(\d{4}):(\d{2}):(\d{2})(?:\s+([01]\d|2[0-3]):([0-5]\d):([0-5]\d))?$/.exec(value.trim());
  if (!match || match[1] === '0000') return null;
  const [, year, month, day, hours, minutes, seconds] = match;
  const date = `${year}-${month}-${day}`;
  const calendar = new Date(date);
  if (!Number.isFinite(calendar.getTime()) || !calendar.toISOString().startsWith(date)) return null;
  const time = hours ? `${hours}:${minutes}` : '';
  const zone = typeof offset === 'string' && /^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(offset.trim()) ? offset.trim() : '';
  // Keep camera wall time for display. If no EXIF offset is given, compare it as local time.
  const timestamp = Date.parse(`${date}T${time || '00:00'}:${seconds || '00'}${zone}`);
  return { date, time, timestamp, fromExif: true };
}

const dateTags = [
  ['DateTimeOriginal', 'OffsetTimeOriginal'], ['CreateDate', 'OffsetTimeDigitized'], ['ModifyDate', 'OffsetTime'],
];

export async function readPhotoDetails(file) {
  const title = file.name.replace(/\.[^.]+$/, '').trim() || file.name;
  let oldest = fileDate(file.lastModified);
  try {
    const { default: exifr } = await import('exifr');
    const tags = await exifr.parse(file, { pick: dateTags.flat(), reviveValues: false });
    for (const [tag, zone] of dateTags) {
      const candidate = exifDate(tags?.[tag], tags?.[zone]);
      if (candidate && (!oldest || candidate.timestamp < oldest.timestamp ||
        (candidate.timestamp === oldest.timestamp && !oldest.fromExif))) oldest = candidate;
    }
  } catch {
    // Missing or unreadable metadata should not prevent importing the picture.
  }
  return { title, date: oldest?.date ?? '', time: oldest?.time ?? '', fromExif: oldest?.fromExif ?? false };
}
