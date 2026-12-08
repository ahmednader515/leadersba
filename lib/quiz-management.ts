import { randomUUID } from "node:crypto";
import type { QuizInput } from "@/lib/quiz-input";
import { sql, ensureQuizScheduling } from "@/lib/db";

const newId = () => `c${randomUUID().replaceAll("-", "").slice(0, 22)}`;

/** Save the quiz and its questions atomically; keep the quiz ID and attempt history. */
export async function saveManagedQuiz(data: QuizInput, existingId?: string) {
  await ensureQuizScheduling();
  const id = existingId ?? newId();
  const questions = data.questions.map((q, index) => ({
    id: newId(), type: q.type, question_text: q.questionText, order: index,
    options: q.type === "ESSAY" ? [] : q.options.map(o => ({ id: newId(), text: o.text, is_correct: o.isCorrect })),
  }));
  await sql.transaction([
    existingId
      ? sql`UPDATE "Quiz" SET title = ${data.title}, course_id = ${data.courseId},
          "order" = CASE WHEN course_id = ${data.courseId} THEN "order" ELSE
            (SELECT COALESCE(MAX(n), -1) + 1 FROM (
              SELECT "order" AS n FROM "Lesson" WHERE course_id = ${data.courseId}
              UNION ALL SELECT "order" FROM "Quiz" WHERE course_id = ${data.courseId}
            ) content) END,
          time_limit_minutes = ${data.timeLimitMinutes}, is_active = ${data.isActive},
          expires_at = ${data.expiresAt}, updated_at = NOW() WHERE id = ${id}`
      : sql`INSERT INTO "Quiz" (id, title, course_id, "order", time_limit_minutes, is_active, expires_at)
          SELECT ${id}, ${data.title}, ${data.courseId}, COALESCE(MAX(n), -1) + 1,
            ${data.timeLimitMinutes}, ${data.isActive}, ${data.expiresAt}::timestamptz
          FROM (SELECT "order" AS n FROM "Lesson" WHERE course_id = ${data.courseId}
            UNION ALL SELECT "order" FROM "Quiz" WHERE course_id = ${data.courseId}) content`,
    sql`DELETE FROM "QuestionOption" WHERE question_id IN (SELECT id FROM "Question" WHERE quiz_id = ${id})`,
    sql`DELETE FROM "Question" WHERE quiz_id = ${id}`,
    sql`INSERT INTO "Question" (id, quiz_id, type, question_text, "order")
      SELECT q.id, ${id}, q.type, q.question_text, q."order"
      FROM jsonb_to_recordset(${JSON.stringify(questions)}::jsonb)
        AS q(id text, type text, question_text text, "order" int)`,
    sql`INSERT INTO "QuestionOption" (id, question_id, text, is_correct)
      SELECT o.id, q.id, o.text, o.is_correct
      FROM jsonb_to_recordset(${JSON.stringify(questions)}::jsonb) AS q(id text, options jsonb),
        LATERAL jsonb_to_recordset(q.options) AS o(id text, text text, is_correct boolean)`,
  ]);
  return id;
}
