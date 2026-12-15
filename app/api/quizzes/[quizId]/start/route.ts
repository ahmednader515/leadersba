import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadStudentExam, startExam } from "@/lib/exams";
import { publicQuestions, type ExamQuestion } from "@/lib/quiz-grading";
export async function POST(_request: Request, { params }: { params: Promise<{ quizId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const { quizId } = await params;
    const exam = await loadStudentExam(session.user.id, quizId);
    if (!exam) return NextResponse.json({ error: "Exam unavailable" }, { status: 404 });
    const attempt = await startExam(session.user.id, quizId, exam);
    if (!attempt) return NextResponse.json({ error: "المحاولة غير متاحة / No attempt available" }, { status: 403 });
    return NextResponse.json({ attemptId: attempt.id, deadlineAt: attempt.deadline_at,
      questions: publicQuestions(attempt.question_snapshot as ExamQuestion[]) });
  } catch (error) {
    console.error("Exam start", error);
    return NextResponse.json({ error: "تعذر بدء الاختبار / Unable to start exam" }, { status: 500 });
  }
}
