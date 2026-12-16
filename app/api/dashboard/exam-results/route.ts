import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { deleteExamResults } from "@/lib/exams";
import { deleteExamResultsSchema } from "@/lib/exam-results-input";

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !["ADMIN", "ASSISTANT_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const input = deleteExamResultsSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid deletion request" }, { status: 400 });
  try {
    const deleted = await deleteExamResults(input.data);
    return NextResponse.json({ deleted });
  } catch (error) {
    console.error("Delete exam results", error);
    return NextResponse.json({ error: "Unable to delete results" }, { status: 500 });
  }
}
