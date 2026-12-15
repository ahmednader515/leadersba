import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sql, getQuizById } from "@/lib/db";
import { reopenExam } from "@/lib/exams";
import { z } from "zod";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !["ADMIN", "ASSISTANT_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = z.object({ userId: z.string().min(1), quizId: z.string().min(1) })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const { userId, quizId } = body.data;
    const students = await sql`SELECT id FROM "User" WHERE id = ${userId} AND role = 'STUDENT'`;
    if (!students.length || !await getQuizById(quizId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await reopenExam(userId, quizId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Reopen exam", error);
    return NextResponse.json({ error: "Unable to reopen exam" }, { status: 500 });
  }
}
