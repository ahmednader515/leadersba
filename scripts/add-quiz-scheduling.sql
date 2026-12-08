-- Existing quizzes stay active and have no closing deadline.
-- The application also applies these columns automatically on first access.
ALTER TABLE "Quiz"
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS time_limit_minutes INT;
