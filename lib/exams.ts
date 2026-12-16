import { randomUUID } from "node:crypto";
import { sql, ensureQuizScheduling, getQuizById, hasFullCourseAccessAsStudent, getAllowedQuizIdsForUserCourse } from "@/lib/db";
import { isQuizAvailable } from "@/lib/quiz-availability";
import { gradeExam, type ExamQuestion } from "@/lib/quiz-grading";
import type { DeleteExamResultsInput } from "@/lib/exam-results-input";

let schema: Promise<void> | undefined;
export function ensureExamSchema() {
  return schema ??= (async () => {
    await ensureQuizScheduling();
    await sql`ALTER TABLE "QuizAttempt" ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS question_snapshot JSONB,
      ADD COLUMN IF NOT EXISTS answers JSONB`;
    await sql`UPDATE "QuizAttempt" SET submitted_at = updated_at
      WHERE submitted_at IS NULL AND question_snapshot IS NULL AND total_questions > 0`;
    await sql`CREATE TABLE IF NOT EXISTS "QuizAllowance" (
      user_id TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
      quiz_id TEXT NOT NULL REFERENCES "Quiz"(id) ON DELETE CASCADE,
      allowed INT NOT NULL DEFAULT 1, started INT NOT NULL DEFAULT 0, PRIMARY KEY (user_id, quiz_id))`;
  })().catch(error => { schema = undefined; throw error; });
}

export async function studentCanAccessExam(userId: string, courseId: string, quizId: string) {
  return await hasFullCourseAccessAsStudent(userId, courseId) ||
    (await getAllowedQuizIdsForUserCourse(userId, courseId)).includes(quizId);
}

export async function loadStudentExam(userId: string, quizId: string) {
  const exam = await getQuizById(quizId);
  if (!exam?.course || !(exam.course.isPublished ?? exam.course.is_published)) return null;
  if (!await studentCanAccessExam(userId, String(exam.course.id), quizId)) return null;
  return exam;
}

export function examQuestions(exam: NonNullable<Awaited<ReturnType<typeof getQuizById>>>): ExamQuestion[] {
  return exam.questions.map(q => ({ id: String(q.id), type: String(q.type),
    questionText: String(q.questionText ?? q.question_text), options: q.options.map(o => ({
      id: String(o.id), text: String(o.text), isCorrect: (o.isCorrect ?? o.is_correct) === true,
    })) }));
}

export async function examState(userId: string, quizId: string) {
  await ensureExamSchema();
  const [state, attempts] = await Promise.all([
    sql`SELECT * FROM "QuizAllowance" WHERE user_id = ${userId} AND quiz_id = ${quizId}`,
    sql`SELECT * FROM "QuizAttempt" WHERE user_id = ${userId} AND quiz_id = ${quizId} ORDER BY created_at DESC, id DESC`,
  ]);
  for (const attempt of attempts) {
    if (!attempt.submitted_at && attempt.question_snapshot && attempt.deadline_at &&
      Date.now() > new Date(attempt.deadline_at).getTime() + 15000) {
      const result = await submitExam(userId, quizId, attempt.id, {});
      if (result) Object.assign(attempt, result);
    }
  }
  const active = attempts.find(a => !a.submitted_at && a.question_snapshot);
  return { canAttempt: Number(state[0]?.allowed ?? 1) > Number(state[0]?.started ?? attempts.length),
    active, latest: attempts[0], attempts };
}

export async function startExam(userId: string, quizId: string, exam: NonNullable<Awaited<ReturnType<typeof getQuizById>>>) {
  await ensureExamSchema();
  if (!isQuizAvailable(exam.quiz)) return null;
  const questions = examQuestions(exam);
  const minutes = Number(exam.quiz.timeLimitMinutes ?? exam.quiz.time_limit_minutes) || 0;
  const closing = exam.quiz.expiresAt ?? exam.quiz.expires_at;
  const deadline = Math.min(minutes > 0 ? Date.now() + minutes * 60000 : Infinity,
    closing ? new Date(String(closing)).getTime() : Infinity);
  const id = `c${randomUUID().replaceAll("-", "").slice(0, 22)}`;
  // Lock the allowance in a separate statement so concurrent requests see committed attempts.
  const results = await sql.transaction([
    sql`INSERT INTO "QuizAllowance" (user_id, quiz_id, started)
      SELECT ${userId}, ${quizId}, COUNT(*)::int FROM "QuizAttempt" WHERE user_id = ${userId} AND quiz_id = ${quizId}
      ON CONFLICT DO NOTHING`,
    sql`SELECT 1 FROM "QuizAllowance" WHERE user_id = ${userId} AND quiz_id = ${quizId} FOR UPDATE`,
    sql`WITH permit AS (
      UPDATE "QuizAllowance" SET started = started + 1 WHERE user_id = ${userId} AND quiz_id = ${quizId}
        AND started < allowed AND NOT EXISTS (SELECT 1 FROM "QuizAttempt" WHERE user_id = ${userId}
          AND quiz_id = ${quizId} AND submitted_at IS NULL AND question_snapshot IS NOT NULL)
      RETURNING user_id
    ) INSERT INTO "QuizAttempt" (id, user_id, quiz_id, score, total_questions, question_snapshot, deadline_at, updated_at)
      SELECT ${id}, ${userId}, ${quizId}, 0, 0, ${JSON.stringify(questions)}::jsonb,
        ${Number.isFinite(deadline) ? new Date(deadline).toISOString() : null}::timestamptz, NOW() FROM permit RETURNING *`,
    sql`SELECT * FROM "QuizAttempt" WHERE user_id = ${userId} AND quiz_id = ${quizId}
      AND submitted_at IS NULL AND question_snapshot IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
  ]);
  return results[2][0] ?? results[3][0] ?? null;
}

export async function submitExam(userId: string, quizId: string, attemptId: string, answers: Record<string, string>) {
  await ensureExamSchema();
  const rows = await sql`SELECT * FROM "QuizAttempt" WHERE id = ${attemptId} AND user_id = ${userId} AND quiz_id = ${quizId}`;
  const attempt = rows[0];
  if (!attempt?.question_snapshot) return null;
  if (attempt.submitted_at) return attempt;
  // A small transport grace covers the timer's automatic submission.
  const accepted = attempt.deadline_at && Date.now() > new Date(attempt.deadline_at).getTime() + 15000 ? {} : answers;
  const grade = gradeExam(attempt.question_snapshot as ExamQuestion[], accepted);
  await sql`UPDATE "QuizAttempt" SET score = ${grade.score}, total_questions = ${grade.totalQuestions},
    answers = ${JSON.stringify(accepted)}::jsonb, submitted_at = NOW(), updated_at = NOW()
    WHERE id = ${attemptId} AND user_id = ${userId} AND quiz_id = ${quizId} AND submitted_at IS NULL`;
  return (await sql`SELECT * FROM "QuizAttempt" WHERE id = ${attemptId} AND user_id = ${userId}`)[0];
}

export async function reopenExam(userId: string, quizId: string) {
  await ensureExamSchema();
  await sql.transaction([
    sql`INSERT INTO "QuizAllowance" (user_id, quiz_id, started)
      SELECT ${userId}, ${quizId}, COUNT(*)::int FROM "QuizAttempt" WHERE user_id = ${userId} AND quiz_id = ${quizId}
      ON CONFLICT DO NOTHING`,
    sql`SELECT 1 FROM "QuizAllowance" WHERE user_id = ${userId} AND quiz_id = ${quizId} FOR UPDATE`,
    // Closing an abandoned attempt preserves its history and permits exactly one new attempt.
    sql`UPDATE "QuizAttempt" SET submitted_at = NOW(), updated_at = NOW(),
      total_questions = CASE WHEN question_snapshot IS NULL THEN total_questions ELSE
        (SELECT COUNT(*)::int FROM jsonb_array_elements(question_snapshot) question
          WHERE question->>'type' <> 'ESSAY') END
      WHERE user_id = ${userId} AND quiz_id = ${quizId} AND submitted_at IS NULL`,
    sql`UPDATE "QuizAllowance" SET allowed = GREATEST(allowed, started + 1)
      WHERE user_id = ${userId} AND quiz_id = ${quizId}`,
  ]);
}

export async function deleteExamResults(input: DeleteExamResultsInput) {
  await ensureExamSchema();
  const all = "all" in input;
  const ids = "ids" in input ? input.ids : [];
  const student = "student" in input ? input.student : "";
  const quiz = "quiz" in input ? input.quiz : "";
  const results = await sql.transaction([
    // Preserve consumed attempts, including legacy records without an allowance.
    // Deleting a grade must not silently grant the student another attempt.
    sql`INSERT INTO "QuizAllowance" (user_id, quiz_id, started)
      SELECT a.user_id, a.quiz_id, COUNT(*)::int FROM "QuizAttempt" a
      WHERE EXISTS (
        SELECT 1 FROM "QuizAttempt" target JOIN "User" u ON u.id = target.user_id
        JOIN "Quiz" q ON q.id = target.quiz_id
        WHERE target.user_id = a.user_id AND target.quiz_id = a.quiz_id
          AND (target.id = ANY(${ids}::text[]) OR (${all} AND
            (u.name ILIKE ${"%" + student + "%"} OR u.email ILIKE ${"%" + student + "%"})
            AND q.title ILIKE ${"%" + quiz + "%"}))
      ) GROUP BY a.user_id, a.quiz_id ON CONFLICT DO NOTHING`,
    sql`DELETE FROM "QuizAttempt" a USING "User" u, "Quiz" q
      WHERE u.id = a.user_id AND q.id = a.quiz_id
        AND (a.id = ANY(${ids}::text[]) OR (${all} AND
          (u.name ILIKE ${"%" + student + "%"} OR u.email ILIKE ${"%" + student + "%"})
          AND q.title ILIKE ${"%" + quiz + "%"})) RETURNING a.id`,
  ]);
  return results[1].length;
}

export async function studentExams(userId: string) {
  await ensureExamSchema();
  const courses = await sql`SELECT DISTINCT c.id FROM "Course" c JOIN "Quiz" q ON q.course_id = c.id WHERE c.is_published = true`;
  const exams = await Promise.all(courses.map(async c => {
    const full = await hasFullCourseAccessAsStudent(userId, c.id);
    const allowed = full ? [] : await getAllowedQuizIdsForUserCourse(userId, c.id);
    const rows = await sql`SELECT q.*, c.title AS course_title, c.slug AS course_slug FROM "Quiz" q
      JOIN "Course" c ON c.id = q.course_id WHERE c.id = ${c.id} ORDER BY q."order"`;
    return Promise.all(rows.filter(q => full || allowed.includes(q.id)).map(async q => ({
      id: String(q.id), title: String(q.title), course_title: String(q.course_title),
      course_slug: String(q.course_slug ?? ""), course_id: String(q.course_id),
      time_limit_minutes: q.time_limit_minutes == null ? null : Number(q.time_limit_minutes),
      state: await examState(userId, q.id), available: isQuizAvailable(q),
    })));
  }));
  return exams.flat();
}

