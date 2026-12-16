// Runs the actual attempt SQL in an isolated, temporary PostgreSQL schema.
// EXAM_TEST_DATABASE_URL can override DATABASE_URL. No application rows are touched.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { neon } from "@neondatabase/serverless";

const connection = process.env.EXAM_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!connection) throw new Error("Set EXAM_TEST_DATABASE_URL or DATABASE_URL");
const base = neon(connection);
const schema = "exam_test_" + randomUUID().replaceAll("-", "");
if (!/^exam_test_[a-f0-9]{32}$/.test(schema)) throw new Error("Invalid test schema");
const sql = (strings, ...values) => {
  const parts = strings.map(part => part.replace(/"(User|Quiz|QuizAttempt|QuizAllowance)"/g, `"${schema}"."$1"`));
  parts.raw = parts;
  return base(parts, ...values);
};
sql.transaction = queries => base.transaction(queries);
globalThis.examTestSql = sql;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/db") return { url: "exam-test:db", shortCircuit: true };
    if (specifier.startsWith("@/")) return { url: pathToFileURL(resolve(specifier.slice(2) + ".ts")).href, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "exam-test:db") return { format: "module", shortCircuit: true, source: `
      export const sql = globalThis.examTestSql;
      export async function ensureQuizScheduling() {}
      export async function getQuizById() { return null; }
      export async function hasFullCourseAccessAsStudent() { return false; }
      export async function getAllowedQuizIdsForUserCourse() { return []; }
    ` };
    return next(url, context);
  },
});

try {
  await base(`CREATE SCHEMA "${schema}"`);
  await sql`CREATE TABLE "User" (id TEXT PRIMARY KEY, name TEXT, email TEXT)`;
  await sql`CREATE TABLE "Quiz" (id TEXT PRIMARY KEY, title TEXT)`;
  await sql`CREATE TABLE "QuizAttempt" (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES "User"(id),
    quiz_id TEXT NOT NULL REFERENCES "Quiz"(id), score INT NOT NULL, total_questions INT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`;
  await sql`INSERT INTO "User" (id, name, email) VALUES ('student', 'Student', 'student@example.test'), ('other', 'Other', 'other@example.test')`;
  await sql`INSERT INTO "Quiz" (id, title) VALUES ('exam', 'Exam'), ('second', 'Second'), ('legacy', 'Legacy'), ('timed', 'Timed')`;
  const { startExam, submitExam, reopenExam, examState, deleteExamResults } = await import("../lib/exams.ts");
  const question = { id: "q", type: "TRUE_FALSE", questionText: "True?", options: [
    { id: "yes", text: "Yes", isCorrect: true }, { id: "no", text: "No", isCorrect: false },
  ] };
  const exam = { quiz: { isActive: true }, course: { id: "course" }, questions: [question] };

  const starts = await Promise.all(Array.from({ length: 5 }, () => startExam("student", "exam", exam)));
  assert.equal(new Set(starts.map(a => a.id)).size, 1, "concurrent starts must resume one attempt");
  const attempt = starts[0];
  assert.equal((await sql`SELECT * FROM "QuizAttempt" WHERE quiz_id = 'exam'`).length, 1);
  assert.equal(await submitExam("other", "exam", attempt.id, { q: "yes" }), null, "another student cannot submit");
  const result = await submitExam("student", "exam", attempt.id, { q: "yes" });
  assert.equal(result.score, 1);
  assert.equal(result.total_questions, 1);
  assert.equal((await submitExam("student", "exam", attempt.id, { q: "no" })).score, 1, "submitted result is immutable");
  assert.equal(await startExam("student", "exam", exam), null, "second attempt is blocked");
  const abandoned = await startExam("student", "second", exam);
  assert.ok(abandoned, "a different exam has its own allowance");
  await reopenExam("student", "second");
  const abandonedResult = (await sql`SELECT * FROM "QuizAttempt" WHERE id = ${abandoned.id}`)[0];
  assert.ok(abandonedResult.submitted_at);
  assert.equal(abandonedResult.total_questions, 1, "closed abandoned attempts retain the correct denominator");
  assert.ok(await startExam("student", "second", exam), "abandoned attempt can be reopened");
  await Promise.all([reopenExam("student", "exam"), reopenExam("student", "exam")]);
  const retake = await startExam("student", "exam", exam);
  assert.ok(retake);
  assert.notEqual(retake.id, attempt.id);
  await submitExam("student", "exam", retake.id, { q: "no" });
  assert.equal(await startExam("student", "exam", exam), null, "reopening grants exactly one extra attempt");
  assert.equal((await sql`SELECT * FROM "QuizAttempt" WHERE quiz_id = 'exam'`).length, 2, "old result is retained");

  await sql`INSERT INTO "QuizAttempt" (id, user_id, quiz_id, score, total_questions) VALUES ('old', 'student', 'legacy', 1, 1)`;
  assert.equal(await startExam("student", "legacy", exam), null, "legacy attempts are consumed");
  const timed = await startExam("student", "timed", exam);
  await sql`UPDATE "QuizAttempt" SET deadline_at = NOW() - INTERVAL '1 minute' WHERE id = ${timed.id}`;
  const resumed = await startExam("student", "timed", { ...exam, quiz: { isActive: true, timeLimitMinutes: 30 } });
  assert.equal(resumed.id, timed.id);
  assert.ok(new Date(resumed.deadline_at).getTime() < Date.now(), "resuming does not reset the timer");
  assert.equal((await submitExam("student", "timed", timed.id, { q: "yes" })).score, 0, "late answers cannot earn marks");
  assert.equal((await examState("student", "exam")).canAttempt, false);

  assert.equal(await deleteExamResults({ ids: [attempt.id] }), 1, "individual deletion removes one result");
  assert.equal((await sql`SELECT * FROM "QuizAttempt" WHERE id = ${retake.id}`).length, 1, "other results remain");
  assert.equal(await deleteExamResults({ ids: [retake.id, timed.id] }), 2, "bulk selection deletes selected results");
  assert.equal(await startExam("student", "exam", exam), null, "deletion does not grant another attempt");
  await sql`INSERT INTO "QuizAttempt" (id, user_id, quiz_id, score, total_questions) VALUES ('untracked', 'other', 'legacy', 1, 1)`;
  assert.equal(await deleteExamResults({ all: true, student: 'other@example.test', quiz: 'Legacy' }), 1, "delete all respects both filters");
  assert.equal((await examState("other", "legacy")).canAttempt, false, "deleting legacy results preserves consumed attempts");
  assert.ok((await sql`SELECT * FROM "QuizAttempt"`).length > 0, "filtered deletion preserves other students' results");
  assert.equal(await deleteExamResults({ all: true, student: 'Nobody', quiz: '' }), 0, "an unmatched filter deletes nothing");
  const remaining = (await sql`SELECT * FROM "QuizAttempt"`).length;
  assert.equal(await deleteExamResults({ all: true, student: '', quiz: '' }), remaining, "unfiltered delete all removes every result");
  assert.equal((await sql`SELECT * FROM "QuizAttempt"`).length, 0);
  assert.equal(await startExam("student", "exam", exam), null, "delete all retains attempt restrictions");
  console.log("Passed: attempt limits, ownership, grading, deadlines, retakes, individual/bulk/filtered/all deletion, and preserved attempt limits.");
} finally {
  await base(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  delete globalThis.examTestSql;
}
