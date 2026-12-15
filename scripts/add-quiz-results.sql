-- Preserve previous attempts and add per-student exam allowances.
ALTER TABLE "QuizAttempt" ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS question_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS answers JSONB;
UPDATE "QuizAttempt" SET submitted_at = updated_at
  WHERE submitted_at IS NULL AND question_snapshot IS NULL AND total_questions > 0;
CREATE TABLE IF NOT EXISTS "QuizAllowance" (
  user_id TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  quiz_id TEXT NOT NULL REFERENCES "Quiz"(id) ON DELETE CASCADE,
  allowed INT NOT NULL DEFAULT 1,
  started INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, quiz_id)
);
