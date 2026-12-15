import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureExamSchema } from "@/lib/exams";
import { getServerTranslator } from "@/lib/i18n/server";
import { ReopenButton } from "./ReopenButton";

export default async function ExamResultsPage({ searchParams }: { searchParams: Promise<{ student?: string; quiz?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!["ADMIN", "ASSISTANT_ADMIN"].includes(session.user.role)) redirect("/dashboard");
  await ensureExamSchema();
  const { student = "", quiz = "" } = await searchParams;
  const t = await getServerTranslator();
  const rows = await sql`SELECT a.*, u.name, u.email, q.title, c.title AS course_title,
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
    {!rows.length && <p>{t("examPages.noGrades")}</p>}
    <div className="overflow-x-auto"><table className="w-full text-start"><thead><tr>{["student", "exams", "grades", "status", "actions"].map(key => <th key={key} className="p-3 text-start">{t("examPages." + key)}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id} className="border-t border-[var(--color-border)]">
        <td className="p-3"><p className="font-semibold">{row.name}</p><p className="text-sm text-[var(--color-muted)]">{row.email}</p></td>
        <td className="p-3">{row.title}<p className="text-sm text-[var(--color-muted)]">{row.course_title}</p></td>
        <td className="p-3">{row.submitted_at ? row.total_questions > 0 ? `${row.score} / ${row.total_questions}` : t("examPages.pendingEssay") : "—"}</td>
        <td className="p-3">{row.submitted_at ? t("examPages.completed") : t("examPages.inProgress")}</td>
        <td className="space-y-2 p-3">{row.submitted_at && <Link className="block text-[var(--color-primary)] underline" href={`/dashboard/grades/${row.id}`}>{t("examPages.viewResult")}</Link>}<ReopenButton userId={row.user_id} quizId={row.quiz_id} granted={row.retake_granted} /></td>
      </tr>)}</tbody>
    </table></div>
  </div>;
}
