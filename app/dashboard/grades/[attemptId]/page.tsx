import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ensureExamSchema } from "@/lib/exams";
import { sql } from "@/lib/db";
import { canManageCourse } from "@/lib/permissions";
import { getServerTranslator } from "@/lib/i18n/server";
import type { ExamQuestion } from "@/lib/quiz-grading";

export default async function ResultPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const { attemptId } = await params;
  await ensureExamSchema();
  const rows = await sql`SELECT a.*, q.title, c.title AS course_title, c.created_by_id, u.name AS student_name
    FROM "QuizAttempt" a JOIN "Quiz" q ON q.id = a.quiz_id JOIN "Course" c ON c.id = q.course_id
    JOIN "User" u ON u.id = a.user_id WHERE a.id = ${attemptId}`;
  const result = rows[0];
  if (!result || !result.submitted_at || (result.user_id !== session.user.id &&
    !canManageCourse(session.user.role, session.user.id, result.created_by_id))) notFound();
  const t = await getServerTranslator();
  const questions = (result.question_snapshot ?? []) as ExamQuestion[];
  const answers = (result.answers ?? {}) as Record<string, string>;
  return <div className="space-y-6">
    <h1 className="text-2xl font-bold">{t("examPages.result")}: {result.title}</h1>
    <p>{result.student_name} — {result.course_title}</p>
    <div className="rounded-[var(--radius-card)] border border-[var(--color-primary)] p-6">
      <p className="text-3xl font-bold">{result.total_questions > 0 ? `${result.score} / ${result.total_questions} (${Math.round(result.score / result.total_questions * 100)}%)` : t("examPages.pendingEssay")}</p>
      {questions.some(q => q.type === "ESSAY") && <p className="mt-3">{t("quiz.essayNotAutoCorrected")}</p>}
    </div>
    {questions.map((q, index) => <article key={q.id} className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] p-6">
      <h2 className="font-semibold">{index + 1}. {q.questionText}</h2>
      <p>{t("examPages.yourAnswer")}: {q.type === "ESSAY" ? answers[q.id] || t("examPages.unanswered") : q.options.find(o => o.id === answers[q.id])?.text || t("examPages.unanswered")}</p>
      {q.type !== "ESSAY" && <>
        <p className={q.options.some(o => o.id === answers[q.id] && o.isCorrect) ? "text-green-600" : "text-red-600"}>{q.options.some(o => o.id === answers[q.id] && o.isCorrect) ? t("examPages.correct") : t("examPages.incorrect")}</p>
        <p>{t("quiz.correctAnswer")}: {q.options.filter(o => o.isCorrect).map(o => o.text).join(", ")}</p>
      </>}
    </article>)}
    <Link href={session.user.role === "STUDENT" ? "/dashboard/grades" : "/dashboard/exam-results"} className="inline-block text-[var(--color-primary)] underline">{t("examPages.back")}</Link>
  </div>;
}
