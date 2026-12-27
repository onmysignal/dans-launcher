'use strict';

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDayLabel(value, now = new Date()) {
  const date = parseDate(value);
  if (!date) return 'unknown';
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays > 1 && diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatVersionLine({ version, releaseDate, lastPlayed, now = new Date() }) {
  const built = formatDayLabel(releaseDate, now);
  const played = lastPlayed ? formatDayLabel(lastPlayed, now) : 'never';
  return `Version ${version}, built ${built}. Last played ${played}.`;
}

module.exports = {
  parseDate,
  formatDayLabel,
  formatVersionLine,
};
