import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadStudentExam, examState, examQuestions, submitExam } from "@/lib/exams";
import { publicQuestions } from "@/lib/quiz-grading";
import { isQuizAvailable } from "@/lib/quiz-availability";
import { z } from "zod";

type Context = { params: Promise<{ quizId: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "يجب تسجيل الدخول / Sign in required" }, { status: 401 });
    const { quizId } = await params;
    const exam = await loadStudentExam(session.user.id, quizId);
    if (!exam) return NextResponse.json({ error: "الاختبار غير متاح / Exam unavailable" }, { status: 404 });
    const state = await examState(session.user.id, quizId);
    const available = isQuizAvailable(exam.quiz);
    return NextResponse.json({ id: quizId, title: exam.quiz.title, courseId: exam.course!.id,
      order: exam.quiz.order, timeLimitMinutes: exam.quiz.timeLimitMinutes ?? exam.quiz.time_limit_minutes ?? null,
      course: exam.course, questions: publicQuestions(examQuestions(exam)),
      canAttempt: available && (state.canAttempt || !!state.active), maxQuizAttempts: 1,
      attemptsUsed: state.canAttempt ? 0 : 1,
      resultUrl: state.latest?.submitted_at ? "/dashboard/grades/" + state.latest.id : null,
    });
  } catch (error) {
    console.error("Exam GET", error);
    return NextResponse.json({ error: "تعذر تحميل الاختبار / Unable to load exam" }, { status: 500 });
  }
}
const submission = z.object({ attemptId: z.string().min(1), answers: z.record(z.string(), z.string().max(20000)) });
export async function POST(request: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const { quizId } = await params;
    const parsed = submission.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid answers" }, { status: 400 });
    // Ownership of the started attempt authorizes submission even after the exam closes.
    const result = await submitExam(session.user.id, quizId, parsed.data.attemptId, parsed.data.answers);
    if (!result) return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    return NextResponse.json({ success: true, resultUrl: "/dashboard/grades/" + result.id });
  } catch (error) {
    console.error("Exam POST", error);
    return NextResponse.json({ error: "تعذر حفظ النتيجة / Unable to save result" }, { status: 500 });
  }
}
