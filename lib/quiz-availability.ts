/** The deadline is a closing time, stored as a UTC instant. */
export function isQuizAvailable(quiz: Record<string, unknown>, now = Date.now()): boolean {
  const active = quiz.isActive ?? quiz.is_active ?? true;
  const deadline = quiz.expiresAt ?? quiz.expires_at;
  return active === true && (deadline == null || new Date(String(deadline)).getTime() > now);
}
