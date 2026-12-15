import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ensureExamSchema } from "@/lib/exams";
import { sql } from "@/lib/db";
import { getServerTranslator } from "@/lib/i18n/server";

export default async function GradesPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role !== "STUDENT") redirect("/dashboard");
  await ensureExamSchema();
  const t = await getServerTranslator();
  const rows = await sql`SELECT a.*, q.title, c.title AS course_title FROM "QuizAttempt" a
    JOIN "Quiz" q ON q.id = a.quiz_id JOIN "Course" c ON c.id = q.course_id
    WHERE a.user_id = ${session.user.id} AND a.submitted_at IS NOT NULL ORDER BY a.created_at DESC`;
  return <div className="space-y-6">
    <h1 className="text-2xl font-bold">{t("examPages.grades")}</h1>
    {!rows.length && <p>{t("examPages.noGrades")}</p>}
    {rows.map(row => <Link href={`/dashboard/grades/${row.id}`} key={row.id} className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--color-border)] p-5 hover:border-[var(--color-primary)]">
      <div><h2 className="font-semibold">{row.title}</h2><p className="text-sm text-[var(--color-muted)]">{row.course_title}</p></div>
      <span>{row.total_questions > 0 ? `${row.score} / ${row.total_questions} (${Math.round(row.score / row.total_questions * 100)}%)` : t("examPages.pendingEssay")}</span>
      <span className="text-[var(--color-primary)]">{t("examPages.viewResult")}</span>
    </Link>)}
  </div>;
}
