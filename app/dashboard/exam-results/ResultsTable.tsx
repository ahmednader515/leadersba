"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LocaleProvider";
import type { DeleteExamResultsInput } from "@/lib/exam-results-input";
import { ReopenButton } from "./ReopenButton";

export type ExamResultRow = {
  id: string; userId: string; quizId: string; name: string; email: string;
  title: string; courseTitle: string; score: number; totalQuestions: number;
  submitted: boolean; retakeGranted: boolean;
};

export function ResultsTable({ rows, student, quiz }: { rows: ExamResultRow[]; student: string; quiz: string }) {
  const t = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const deleting = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedIds = selected.filter(id => rows.some(row => row.id === id));
  const allSelected = rows.length > 0 && selectedIds.length === rows.length;
  const dangerClass = "rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400 disabled:opacity-50";

  async function remove(input: DeleteExamResultsInput, confirmation: string) {
    if (deleting.current || !window.confirm(confirmation + "\n\n" + t("examPages.deleteAttemptHint"))) return;
    deleting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/dashboard/exam-results", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      if (!response.ok) throw new Error(t("examPages.deleteFailed"));
      const data = await response.json();
      setSelected([]);
      setNotice(t("examPages.deletedCount").replace("{count}", String(data.deleted)));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("examPages.deleteFailed"));
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy || !selectedIds.length} onClick={() => void remove({ ids: selectedIds }, t("examPages.deleteSelectedConfirm").replace("{count}", String(selectedIds.length)))} className={dangerClass}>
        {t("examPages.deleteSelected").replace("{count}", String(selectedIds.length))}
      </button>
      <button type="button" disabled={busy || !rows.length} onClick={() => void remove({ all: true, student, quiz }, t(student || quiz ? "examPages.deleteFilteredConfirm" : "examPages.deleteAllConfirm"))} className={dangerClass}>
        {t(student || quiz ? "examPages.deleteFiltered" : "examPages.deleteAll")}
      </button>
      {busy && <span role="status">{t("examPages.deleting")}</span>}
    </div>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {notice && <p role="status" className="text-[var(--color-muted)]">{notice}</p>}
    {!rows.length ? <p>{t("examPages.noGrades")}</p> : <div className="overflow-x-auto"><table className="w-full text-start">
      <thead><tr>
        <th className="p-3"><input type="checkbox" aria-label={t("examPages.selectAll")} checked={allSelected} ref={input => { if (input) input.indeterminate = selectedIds.length > 0 && !allSelected; }} disabled={busy} onChange={() => setSelected(allSelected ? [] : rows.map(row => row.id))} /></th>
        {["student", "exams", "grades", "status", "actions"].map(key => <th key={key} className="p-3 text-start">{t("examPages." + key)}</th>)}
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.id} className={`border-t border-[var(--color-border)] ${selectedIds.includes(row.id) ? "bg-[var(--color-primary)]/5" : ""}`}>
        <td className="p-3"><input type="checkbox" aria-label={`${t("examPages.selectResult")}: ${row.name} — ${row.title}`} checked={selectedIds.includes(row.id)} disabled={busy} onChange={event => setSelected(current => event.target.checked ? [...current, row.id] : current.filter(id => id !== row.id))} /></td>
        <td className="p-3"><p className="font-semibold">{row.name}</p><p className="text-sm text-[var(--color-muted)]">{row.email}</p></td>
        <td className="p-3">{row.title}<p className="text-sm text-[var(--color-muted)]">{row.courseTitle}</p></td>
        <td className="p-3">{row.submitted ? row.totalQuestions > 0 ? <bdi>{`${row.score} / ${row.totalQuestions}`}</bdi> : t("examPages.pendingEssay") : "—"}</td>
        <td className="p-3">{row.submitted ? t("examPages.completed") : t("examPages.inProgress")}</td>
        <td className="p-3"><fieldset disabled={busy} className="space-y-2">
          {row.submitted && <Link className="block text-[var(--color-primary)] underline" href={`/dashboard/grades/${row.id}`}>{t("examPages.viewResult")}</Link>}
          <ReopenButton userId={row.userId} quizId={row.quizId} granted={row.retakeGranted} />
          <button type="button" disabled={busy} onClick={() => void remove({ ids: [row.id] }, t("examPages.deleteOneConfirm").replace("{student}", row.name).replace("{exam}", row.title))} className={dangerClass}>{t("examPages.deleteResult")}</button>
        </fieldset></td>
      </tr>)}</tbody>
    </table></div>}
  </div>;
}
