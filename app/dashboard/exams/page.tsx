import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { studentExams } from "@/lib/exams";
import { getServerTranslator } from "@/lib/i18n/server";

export default async function ExamsPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role !== "STUDENT") redirect("/dashboard");
  const [exams, t] = await Promise.all([studentExams(session.user.id), getServerTranslator()]);
  return <div className="space-y-6">
    <h1 className="text-2xl font-bold">{t("examPages.exams")}</h1>
    <p className="text-[var(--color-muted)]">{t("examPages.oneAttempt")}</p>
    {!exams.length && <p>{t("examPages.noExams")}</p>}
    <div className="grid gap-4 md:grid-cols-2">{exams.map(exam => <article key={exam.id} className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <h2 className="text-lg font-semibold">{exam.title}</h2>
      <p>{exam.course_title}</p>
      <p className="text-sm text-[var(--color-muted)]">{exam.available ? (exam.state.active ? t("examPages.inProgress") : exam.state.canAttempt ? t("examPages.available") : t("examPages.completed")) : t("examPages.closed")}</p>
      {exam.time_limit_minutes && <p>{exam.time_limit_minutes} {t("quiz.minutes")}</p>}
      {exam.available && (exam.state.canAttempt || exam.state.active) && <Link href={`/courses/${encodeURIComponent(exam.course_slug || exam.course_id)}/quizzes/${exam.id}`} className="inline-block rounded bg-[var(--color-primary)] px-4 py-2 text-white">{exam.state.active ? t("examPages.resume") : t("quiz.start")}</Link>}
      {exam.state.latest?.submitted_at && <Link href={`/dashboard/grades/${exam.state.latest.id}`} className="mx-3 inline-block text-[var(--color-primary)] underline">{t("examPages.viewResult")}</Link>}
    </article>)}</div>
  </div>;
}
