import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureExamSchema } from "@/lib/exams";
import { getServerTranslator } from "@/lib/i18n/server";
import { ResultsTable } from "./ResultsTable";

export default async function ExamResultsPage({ searchParams }: { searchParams: Promise<{ student?: string; quiz?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!["ADMIN", "ASSISTANT_ADMIN"].includes(session.user.role)) redirect("/dashboard");
  await ensureExamSchema();
  const { student = "", quiz = "" } = await searchParams;
  const t = await getServerTranslator();
  const rows = await sql`SELECT a.id, a.user_id, a.quiz_id, a.score, a.total_questions, a.submitted_at, u.name, u.email, q.title, c.title AS course_title,
      COALESCE(p.allowed > p.started, false) AS retake_granted
    FROM "QuizAttempt" a JOIN "User" u ON u.id = a.user_id JOIN "Quiz" q ON q.id = a.quiz_id
    JOIN "Course" c ON c.id = q.course_id
    LEFT JOIN "QuizAllowance" p ON p.user_id = a.user_id AND p.quiz_id = a.quiz_id
    WHERE (u.name ILIKE ${"%" + student + "%"} OR u.email ILIKE ${"%" + student + "%"})
      AND q.title ILIKE ${"%" + quiz + "%"} ORDER BY u.name, q.title, a.created_at DESC`;
  return <div className="space-y-6">
    <h1 className="text-2xl font-bold">{t("examPages.adminResults")}</h1>
    <form className="flex flex-wrap gap-3">
      <input name="student" aria-label={t("examPages.studentSearch")} placeholder={t("examPages.studentSearch")} defaultValue={student} className="rounded border border-[var(--color-border)] px-3 py-2" />
      <input name="quiz" aria-label={t("examPages.examSearch")} placeholder={t("examPages.examSearch")} defaultValue={quiz} className="rounded border border-[var(--color-border)] px-3 py-2" />
      <button className="rounded bg-[var(--color-primary)] px-4 py-2 text-white">{t("examPages.search")}</button>
    </form>
    <ResultsTable key={JSON.stringify([student, quiz])} student={student} quiz={quiz} rows={rows.map(row => ({
      id: String(row.id), userId: String(row.user_id), quizId: String(row.quiz_id),
      name: String(row.name), email: String(row.email), title: String(row.title),
      courseTitle: String(row.course_title), score: Number(row.score), totalQuestions: Number(row.total_questions),
      submitted: !!row.submitted_at, retakeGranted: row.retake_granted === true,
    }))} />
  </div>;
}
