"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LocaleProvider";

export function ReopenButton({ userId, quizId, granted }: { userId: string; quizId: string; granted: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function reopen() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/exam-results/reopen", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, quizId }) });
      if (!res.ok) throw new Error(t("examPages.reopenFailed"));
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : t("examPages.reopenFailed")); }
    finally { setBusy(false); }
  }
  return <div><button onClick={reopen} disabled={busy || granted} className="rounded bg-[var(--color-primary)] px-3 py-2 text-sm text-white disabled:opacity-50">{granted ? t("examPages.retakeGranted") : busy ? t("common.loading") : t("examPages.reopen")}</button>{error && <p role="alert" className="text-red-600">{error}</p>}</div>;
}
