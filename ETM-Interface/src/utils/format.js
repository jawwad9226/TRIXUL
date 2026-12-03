// File: src/utils/format.js
// Purpose: Formats currency, time, and percentage values for the UI.
// Imports: none.
// Behavior: Shared text formatting stays consistent across screens.
export const currency = (value) => `₹${(Number(value) || 0).toFixed(2)}`;

export const timeLabel = (value) => {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    day: "2-digit",
    month: "short",
  }).format(date);
};

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const percentage = (value) => `${Math.round(value)}%`;
