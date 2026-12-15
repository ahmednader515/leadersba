"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { QuizApiPayload } from "./QuizPageClient";
import { useT, useLocale } from "@/components/LocaleProvider";

export function QuizTake({ quiz }: { quiz: QuizApiPayload }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [questions, setQuestions] = useState(quiz.questions);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const storageKey = "exam-answers:" + quiz.id;
  const submit = useCallback(async () => {
    if (!attemptId || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/quizzes/" + encodeURIComponent(quiz.id), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId, answers: answersRef.current }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      sessionStorage.removeItem(storageKey);
      router.push(data.resultUrl);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("quiz.saveResultFailed", "Failed to save result"));
      submitting.current = false;
      setBusy(false);
    }
  }, [attemptId, quiz.id, router, storageKey, t]);

  useEffect(() => {
    if (!attemptId || deadlineAt == null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) setExpired(true);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [attemptId, deadlineAt]);
  useEffect(() => { if (expired) void submit(); }, [expired, submit]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/quizzes/" + encodeURIComponent(quiz.id) + "/start", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setQuestions(data.questions);
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
        if (saved?.attemptId === data.attemptId) setAnswers(saved.answers ?? {});
      } catch { /* Missing local answers do not prevent resuming. */ }
      setDeadlineAt(data.deadlineAt ? new Date(data.deadlineAt).getTime() : null);
      setAttemptId(data.attemptId);
    } catch (err) { setError(err instanceof Error ? err.message : t("quiz.cannotStartQuiz", "Unable to start quiz")); }
    finally { setBusy(false); }
  }
  function answer(id: string, value: string) {
    const next = { ...answers, [id]: value };
    setAnswers(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify({ attemptId, answers: next })); } catch { /* Storage can be disabled. */ }
  }
  const allAnswered = questions.every(q => q.type === "ESSAY" || !!answers[q.id]);
  return <div className="mt-6 space-y-6">
    {error && <p role="alert" className="rounded border border-red-500 p-4 text-red-600">{error}</p>}
    {!attemptId ? <div className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <p>{locale === "ar" ? "محاولة واحدة لكل اختبار. يمكنك استكمال المحاولة نفسها إذا غادرت الصفحة. إعادة الاختبار تحتاج إلى إذن الإدارة." : "One attempt per exam. You can resume the same attempt if you leave this page. A retake requires admin approval."}</p>
      <button onClick={start} disabled={busy || quiz.canAttempt === false} className="mt-4 rounded bg-[var(--color-primary)] px-6 py-3 text-white disabled:opacity-50">{busy ? t("quiz.starting", "Starting...") : t("quiz.start", "Start quiz")}</button>
    </div> : <>
      {remaining != null && <p role="timer" className="sticky top-4 rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-4">{t("quiz.remainingTime", "Time left:")} {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>}
      {questions.map((q, index) => <fieldset key={q.id} disabled={busy || expired} className="rounded-[var(--radius-card)] border border-[var(--color-border)] p-6">
        <legend className="px-2 font-semibold">{index + 1}. {q.questionText}</legend>
        {q.type === "ESSAY" ? <textarea aria-label={q.questionText} value={answers[q.id] ?? ""} onChange={e => answer(q.id, e.target.value)} className="w-full rounded border border-[var(--color-border)] p-3" rows={4} /> : q.options.map(o => <label key={o.id} className="mt-2 flex items-center gap-3 rounded border border-[var(--color-border)] p-3">
          <input type="radio" name={q.id} checked={answers[q.id] === o.id} onChange={() => answer(q.id, o.id)} />{o.text}
        </label>)}
      </fieldset>)}
      <button onClick={() => void submit()} disabled={busy || (!expired && !allAnswered)} className="rounded bg-[var(--color-primary)] px-6 py-3 text-white disabled:opacity-50">{busy ? t("quiz.submitting", "Submitting...") : t("quiz.finishAndShowResult", "Finish and show result")}</button>
    </>}
  </div>;
}
