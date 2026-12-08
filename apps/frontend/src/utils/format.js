export const formatDateFromEpoch = (epochTime) => {
  if (epochTime === undefined || epochTime === null || epochTime === "") return "";
  const date = new Date(Number(epochTime));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
};

/** "2024-01-31T10:00" (datetime-local) -> epoch millis, or null if empty/invalid. */
export const toEpochMillis = (dateString) => {
  if (!dateString) return null;
  const time = new Date(dateString).getTime();
  return Number.isNaN(time) ? null : time;
};

/**
 * Validates a money amount typed by the user.
 * Returns the normalised string (e.g. "100.50") or null if it is not a positive
 * number with at most 2 decimals.
 */
export const parseAmount = (value) => {
  const text = String(value === undefined || value === null ? "" : value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  if (!(amount > 0)) return null;
  return text;
};
