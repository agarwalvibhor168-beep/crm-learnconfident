export type ActionResult = { error?: string; message?: string };

export function friendlyError(e: { code?: string; message: string }): string {
  if (e.code === "42501" || /row-level security|permission denied/i.test(e.message)) return "You don't have permission to do that.";
  if (e.code === "23505") return "A record with the same unique value (e.g. email or phone) already exists.";
  if (e.code === "23503") return "A related record does not exist or is still in use.";
  if (e.code === "23514") return "A value is outside the allowed range: " + e.message;
  return e.message;
}
