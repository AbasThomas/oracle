export function toIsoString(date: Date | string | null | undefined): string | null {
  if (date == null) return null;
  return date instanceof Date ? date.toISOString() : new Date(date).toISOString();
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function generateId(prefix = "id"): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
}
