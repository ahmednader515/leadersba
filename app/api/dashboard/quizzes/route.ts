import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canManageCourse, isStaffRole } from "@/lib/permissions";
import { sql, disableExpiredQuizzes, getCourseById, getQuizById } from "@/lib/db";
import { quizInputSchema } from "@/lib/quiz-input";
import { saveManagedQuiz } from "@/lib/quiz-management";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !isStaffRole(session.user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  try {
    await disableExpiredQuizzes();
    const id = request.nextUrl.searchParams.get("id");
    if (id) {
      const result = await getQuizById(id);
      if (!result) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
      if (!canManageCourse(session.user.role, session.user.id, result.course.createdById as string | null)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      return NextResponse.json({ ...result.quiz, questions: result.questions });
    }
    const creator = session.user.role === "TEACHER" ? session.user.id : null;
    const [courses, quizzes] = await Promise.all([
      sql`SELECT id, title, title_ar FROM "Course" WHERE (${creator}::text IS NULL OR created_by_id = ${creator}) ORDER BY title`,
      sql`SELECT q.*, c.title AS course_title, c.title_ar AS course_title_ar,
          (SELECT COUNT(*)::int FROM "Question" WHERE quiz_id = q.id) AS question_count
        FROM "Quiz" q JOIN "Course" c ON c.id = q.course_id
        WHERE (${creator}::text IS NULL OR c.created_by_id = ${creator}) ORDER BY q.created_at DESC`,
    ]);
    return NextResponse.json({ courses, quizzes });
  } catch (error) {
    console.error("Quiz management GET", error);
    return NextResponse.json({ error: "تعذر تحميل الاختبارات / Unable to load quizzes" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !isStaffRole(session.user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  try {
    const body = await request.json();
    const parsed = quizInputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "تحقق من العنوان والأسئلة والإجابات والموعد / Check title, questions, answers and closing time", details: parsed.error.issues }, { status: 400 });
    const id = typeof body.id === "string" ? body.id : undefined;
    if (id) {
      const existing = await getQuizById(id);
      if (!existing) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
      if (!canManageCourse(session.user.role, session.user.id, existing.course.createdById as string | null)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
    }
    const course = await getCourseById(parsed.data.courseId);
    if (!course || !canManageCourse(session.user.role, session.user.id, (course as unknown as { createdById?: string }).createdById ?? course.created_by_id)) {
      return NextResponse.json({ error: "Unauthorized course" }, { status: 403 });
    }
    const savedId = await saveManagedQuiz(parsed.data, id);
    return NextResponse.json({ id: savedId });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    console.error("Quiz management POST", error);
    return NextResponse.json({ error: "تعذر حفظ الاختبار / Unable to save quiz" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !isStaffRole(session.user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  try {
    const body = await request.json();
    if (typeof body.id !== "string" || typeof body.isActive !== "boolean") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const result = await getQuizById(body.id);
    if (!result) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
    if (!canManageCourse(session.user.role, session.user.id, result.course.createdById as string | null)) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    if (body.isActive && result.quiz.expiresAt && new Date(String(result.quiz.expiresAt)).getTime() <= Date.now()) {
      return NextResponse.json({ error: "عدّل موعد الإغلاق أولاً / Set a future closing time first" }, { status: 400 });
    }
    await sql`UPDATE "Quiz" SET is_active = ${body.isActive}, updated_at = NOW() WHERE id = ${body.id}`;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Quiz management PATCH", error);
    return NextResponse.json({ error: "تعذر تحديث الاختبار / Unable to update quiz" }, { status: 500 });
  }
}
