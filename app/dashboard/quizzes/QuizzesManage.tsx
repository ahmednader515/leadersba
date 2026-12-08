"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "@/components/LocaleProvider";
import type { QuizInput } from "@/lib/quiz-input";
import { isQuizAvailable } from "@/lib/quiz-availability";

type Course = { id: string; title: string; title_ar: string | null };
type Quiz = { id: string; title: string; course_id: string; course_title: string; course_title_ar: string | null; is_active: boolean; expires_at: string | null; question_count: number };
type Draft = Omit<QuizInput, "expiresAt" | "timeLimitMinutes"> & { id?: string; closingTime: string; duration: string };
const emptyQuestion = (): QuizInput["questions"][number] => ({ type: "MULTIPLE_CHOICE", questionText: "", options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }] });
const blank = (): Draft => ({ title: "", courseId: "", isActive: false, closingTime: "", duration: "", questions: [emptyQuestion()] });
const inputClass = "w-full rounded-[var(--radius-btn)] border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm";
const buttonClass = "rounded-[var(--radius-btn)] border border-[var(--color-border)] px-4 py-2 text-sm font-medium hover:bg-[var(--color-border)]/40 disabled:opacity-50";
const primaryClass = `${buttonClass} bg-[var(--color-primary)] text-white`;
const panelClass = "rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5";
function localInput(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function QuizzesManage() {
  const locale = useLocale();
  const text = (ar: string, en: string) => locale === "ar" ? ar : en;
  const [courses, setCourses] = useState<Course[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(0);
  const [timezone, setTimezone] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/dashboard/quizzes", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setCourses(data.courses);
    setQuizzes(data.quizzes);
  }, []);

  useEffect(() => {
    load().catch(e => setError(e.message)).finally(() => setLoading(false));
    setNow(Date.now());
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [load]);

  function updateQuestion(index: number, patch: Partial<QuizInput["questions"][number]>) {
    setDraft(d => d && ({ ...d, questions: d.questions.map((q, i) => i === index ? { ...q, ...patch } : q) }));
  }

  async function editQuiz(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/quizzes?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDraft({ id: data.id, title: data.title, courseId: data.courseId, isActive: data.isActive,
        closingTime: data.expiresAt ? localInput(data.expiresAt) : "", duration: data.timeLimitMinutes == null ? "" : String(data.timeLimitMinutes),
        questions: data.questions.map((q: QuizInput["questions"][number]) => ({ type: q.type, questionText: q.questionText, options: q.options.map(o => ({ text: o.text, isCorrect: o.isCorrect })) })),
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    finally { setBusy(false); }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const expiresAt = draft.closingTime ? new Date(draft.closingTime).toISOString() : null;
      if (draft.isActive && expiresAt && new Date(expiresAt).getTime() <= Date.now()) throw new Error(text("اختر موعد إغلاق في المستقبل لتفعيل الاختبار", "Choose a future closing time to activate this quiz."));
      const response = await fetch("/api/dashboard/quizzes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        id: draft.id, title: draft.title, courseId: draft.courseId, isActive: draft.isActive, expiresAt,
        timeLimitMinutes: draft.duration ? Number(draft.duration) : null, questions: draft.questions,
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDraft(null);
      setNotice(text("تم حفظ الاختبار", "Quiz saved."));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    finally { setBusy(false); }
  }

  async function toggle(quiz: Quiz) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/dashboard/quizzes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: quiz.id, isActive: !isQuizAvailable(quiz, Date.now()) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      await load();
      setNotice(text("تم تحديث حالة الاختبار", "Quiz status updated."));
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); }
    finally { setBusy(false); }
  }

  const visible = quizzes.filter(q => (!filter || q.course_id === filter) && q.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="text-xl font-bold">{text("إدارة الاختبارات", "Quiz management")}</h2>
        <p className="mt-2 text-sm text-[var(--color-muted)]">{text("أنشئ الاختبارات واربطها بالكورسات وحدد موعد إغلاقها.", "Create quizzes, assign them to courses, and set their closing time.")}</p></div>
      <button className={primaryClass} disabled={loading || busy || !!draft || !courses.length} onClick={() => { setDraft({ ...blank(), courseId: filter }); setError(""); setNotice(""); }}>{text("+ إنشاء اختبار", "+ Create quiz")}</button>
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-500">{error}</p>}
    {notice && <p role="status" className="text-sm text-[var(--color-primary)]">{notice}</p>}
    {draft && <form onSubmit={save} className={`${panelClass} space-y-5`}>
      <h3 className="text-lg font-semibold">{draft.id ? text("تعديل الاختبار", "Edit quiz") : text("اختبار جديد", "New quiz")}</h3>
      <fieldset disabled={busy} className="space-y-5 disabled:opacity-60">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm"><span>{text("عنوان الاختبار", "Quiz title")}</span><input required maxLength={300} className={inputClass} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
          <label className="space-y-2 text-sm"><span>{text("الكورس", "Course")}</span><select required className={inputClass} value={draft.courseId} onChange={e => setDraft({ ...draft, courseId: e.target.value })}><option value="">{text("اختر الكورس", "Select course")}</option>{courses.map(c => <option key={c.id} value={c.id}>{locale === "ar" ? c.title_ar || c.title : c.title}</option>)}</select></label>
          <label className="space-y-2 text-sm"><span>{text("تاريخ ووقت الإغلاق (اختياري)", "Closing date and time (optional)")}</span><input type="datetime-local" className={inputClass} value={draft.closingTime} onChange={e => setDraft({ ...draft, closingTime: e.target.value })} /><span className="block text-xs text-[var(--color-muted)]">{text("المنطقة الزمنية:", "Time zone:")} {timezone}. {text("يُعطّل الاختبار تلقائياً عند هذا الموعد.", "The quiz automatically disables at this time.")}</span></label>
          <label className="space-y-2 text-sm"><span>{text("مدة المحاولة بالدقائق (اختياري)", "Attempt duration in minutes (optional)")}</span><input type="number" min={1} max={1440} step={1} className={inputClass} value={draft.duration} onChange={e => setDraft({ ...draft, duration: e.target.value })} /><span className="block text-xs text-[var(--color-muted)]">{text("اتركها فارغة لوقت غير محدود.", "Leave empty for no time limit.")}</span></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.isActive} onChange={e => setDraft({ ...draft, isActive: e.target.checked })} />{text("تفعيل الاختبار للطلاب", "Activate quiz for students")}</label>
        <div className="space-y-4">
          {draft.questions.map((question, index) => <section key={index} className="space-y-3 rounded-xl border border-[var(--color-border)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="font-medium">{text("السؤال", "Question")} {index + 1}</h4><button type="button" className={buttonClass} disabled={draft.questions.length === 1} onClick={() => setDraft({ ...draft, questions: draft.questions.filter((_, i) => i !== index) })}>{text("حذف السؤال", "Remove question")}</button></div>
            <label className="block space-y-2 text-sm"><span>{text("نوع السؤال", "Question type")}</span><select className={inputClass} value={question.type} onChange={e => {
              const type = e.target.value as QuizInput["questions"][number]["type"];
              updateQuestion(index, { type, options: type === "ESSAY" ? [] : type === "TRUE_FALSE" ? [{ text: text("صح", "True"), isCorrect: true }, { text: text("خطأ", "False"), isCorrect: false }] : emptyQuestion().options });
            }}><option value="MULTIPLE_CHOICE">{text("اختيار من متعدد", "Multiple choice")}</option><option value="TRUE_FALSE">{text("صح أو خطأ", "True or false")}</option><option value="ESSAY">{text("مقالي", "Essay")}</option></select></label>
            <label className="block space-y-2 text-sm"><span>{text("نص السؤال", "Question text")}</span><textarea required maxLength={10000} rows={2} className={inputClass} value={question.questionText} onChange={e => updateQuestion(index, { questionText: e.target.value })} /></label>
            {question.type !== "ESSAY" && <div className="space-y-2">
              <p className="text-xs text-[var(--color-muted)]">{text("حدد الإجابة الصحيحة بجوار كل اختيار.", "Mark the correct answer beside each option.")}</p>
              {question.options.map((option, oi) => <div key={oi} className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs"><input type="radio" name={`correct-${index}`} checked={option.isCorrect} onChange={e => updateQuestion(index, { options: question.options.map((o, i) => ({ ...o, isCorrect: i === oi ? e.target.checked : false })) })} />{text("صحيحة", "Correct")}</label>
                <input aria-label={`${text("اختيار", "Option")} ${oi + 1}`} required maxLength={5000} className={`${inputClass} min-w-32 flex-1`} value={option.text} onChange={e => updateQuestion(index, { options: question.options.map((o, i) => i === oi ? { ...o, text: e.target.value } : o) })} />
                {question.type === "MULTIPLE_CHOICE" && <button type="button" className={buttonClass} disabled={question.options.length <= 2} onClick={() => updateQuestion(index, { options: question.options.filter((_, i) => i !== oi) })}>{text("حذف", "Remove")}</button>}
              </div>)}
              {question.type === "MULTIPLE_CHOICE" && <button type="button" className={buttonClass} disabled={question.options.length >= 20} onClick={() => updateQuestion(index, { options: [...question.options, { text: "", isCorrect: false }] })}>{text("+ إضافة اختيار", "+ Add option")}</button>}
            </div>}
          </section>)}
          <button type="button" className={buttonClass} disabled={draft.questions.length >= 200} onClick={() => setDraft({ ...draft, questions: [...draft.questions, emptyQuestion()] })}>{text("+ إضافة سؤال", "+ Add question")}</button>
        </div>
        <div className="flex gap-3"><button className={primaryClass} type="submit">{busy ? text("جارٍ الحفظ…", "Saving…") : text("حفظ الاختبار", "Save quiz")}</button><button type="button" className={buttonClass} onClick={() => setDraft(null)}>{text("إلغاء", "Cancel")}</button></div>
      </fieldset>
    </form>}
    <div className="flex flex-wrap gap-3"><input aria-label={text("البحث عن اختبار", "Search quizzes")} placeholder={text("ابحث عن اختبار…", "Search quizzes…")} className={`${inputClass} sm:max-w-xs`} value={search} onChange={e => setSearch(e.target.value)} /><select aria-label={text("تصفية حسب الكورس", "Filter by course")} className={`${inputClass} sm:max-w-xs`} value={filter} onChange={e => setFilter(e.target.value)}><option value="">{text("كل الكورسات", "All courses")}</option>{courses.map(c => <option key={c.id} value={c.id}>{locale === "ar" ? c.title_ar || c.title : c.title}</option>)}</select></div>
    {loading ? <p role="status">{text("جارٍ تحميل الاختبارات…", "Loading quizzes…")}</p> : !courses.length ? <div className={panelClass}>{text("أنشئ كورساً أولاً لإضافة الاختبارات.", "Create a course first to add quizzes.")} <Link className="text-[var(--color-primary)] underline" href="/dashboard/courses/new">{text("إنشاء كورس", "Create course")}</Link></div> : !visible.length ? <p className={panelClass}>{text("لا توجد اختبارات مطابقة.", "No matching quizzes yet.")}</p> : <div className="grid gap-4 md:grid-cols-2">{visible.map(quiz => {
      const expired = !!quiz.expires_at && new Date(quiz.expires_at).getTime() <= now;
      const active = isQuizAvailable(quiz, now);
      return <article key={quiz.id} className={`${panelClass} flex flex-col gap-4`}>
        <div className="flex items-start justify-between gap-3"><h3 className="break-words font-semibold">{quiz.title}</h3><span className={`shrink-0 rounded-full px-3 py-1 text-xs ${active ? "bg-emerald-500/15 text-emerald-500" : "bg-[var(--color-border)] text-[var(--color-muted)]"}`}>{expired ? text("منتهي", "Expired") : active ? text("مفعّل", "Active") : text("معطّل", "Disabled")}</span></div>
        <p className="text-sm text-[var(--color-muted)]">{locale === "ar" ? quiz.course_title_ar || quiz.course_title : quiz.course_title} · {quiz.question_count} {text("سؤال", "questions")}</p>
        <p className="text-sm">{text("الإغلاق:", "Closes:")} {quiz.expires_at ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(quiz.expires_at)) : text("بدون موعد", "No deadline")}</p>
        <div className="mt-auto flex gap-2"><button disabled={busy || !!draft} className={buttonClass} onClick={() => editQuiz(quiz.id)}>{text("تعديل", "Edit")}</button><button disabled={busy || expired || !!draft} className={buttonClass} onClick={() => toggle(quiz)}>{active ? text("تعطيل", "Disable") : text("تفعيل", "Activate")}</button></div>
        {expired && <p className="text-xs text-[var(--color-muted)]">{text("عدّل موعد الإغلاق قبل إعادة التفعيل.", "Edit the closing time before reactivating.")}</p>}
      </article>;
    })}</div>}
  </div>;
}
