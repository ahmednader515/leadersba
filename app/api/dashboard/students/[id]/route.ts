import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { hash } from "bcryptjs";
import { authOptions } from "@/lib/auth";
import { getUserById, getUserByEmailExcludingId, updateUser, clearCurrentSessionId, deleteManagedAccount } from "@/lib/db";

const ROLES = ["ADMIN", "ASSISTANT_ADMIN", "STUDENT"] as const;

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  try {
    // Recheck the database in case the session predates a role change or deletion.
    const actor = await getUserById(session.user.id);
    if (!actor || actor.role !== "ADMIN") {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    const { id } = await params;
    if (id === actor.id) {
      return NextResponse.json({ error: "لا يمكن حذف حسابك الحالي" }, { status: 400 });
    }
    const target = await getUserById(id);
    if (!target) {
      return NextResponse.json({ error: "المستخدم غير موجود" }, { status: 404 });
    }
    if (!ROLES.some((role) => role === target.role)) {
      return NextResponse.json({ error: "لا يمكن حذف هذا النوع من الحسابات من هذه الصفحة" }, { status: 403 });
    }
    await deleteManagedAccount(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/dashboard/students/[id]", error);
    if (error instanceof Error && /foreign key|violates/i.test(error.message)) {
      return NextResponse.json({ error: "تعذر الحذف لوجود سجلات مرتبطة بالحساب. يرجى إزالة الارتباطات أولاً." }, { status: 409 });
    }
    return NextResponse.json({ error: "فشل حذف الحساب" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user.role !== "ADMIN" && session.user.role !== "ASSISTANT_ADMIN")) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { id } = await params;
  const targetUser = await getUserById(id);
  if (!targetUser) {
    return NextResponse.json({ error: "المستخدم غير موجود" }, { status: 404 });
  }

  const isAssistant = session.user.role === "ASSISTANT_ADMIN";
  if (isAssistant && targetUser.role !== "STUDENT") {
    return NextResponse.json({ error: "يمكنك تعديل حسابات الطلاب فقط" }, { status: 403 });
  }

  let body: { name?: string; email?: string; role?: string; password?: string; student_number?: string | null; guardian_number?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  const data: { name?: string; email?: string; role?: "ADMIN" | "ASSISTANT_ADMIN" | "STUDENT"; password_hash?: string; student_number?: string | null; guardian_number?: string | null } = {};

  if (body.name !== undefined && body.name.trim()) data.name = body.name.trim();

  if (!isAssistant) {
    if (body.email !== undefined && body.email.trim()) {
      const existing = await getUserByEmailExcludingId(body.email.trim(), id);
      if (existing) {
        return NextResponse.json({ error: "البريد الإلكتروني مستخدم لحساب آخر" }, { status: 400 });
      }
      data.email = body.email.trim();
    }
    if (body.role !== undefined && ROLES.includes(body.role as (typeof ROLES)[number])) {
      data.role = body.role as "ADMIN" | "ASSISTANT_ADMIN" | "STUDENT";
    }
  }

  if (body.password !== undefined && body.password.trim().length >= 6) {
    data.password_hash = await hash(body.password.trim(), 12);
  }

  if (body.student_number !== undefined) data.student_number = body.student_number?.trim() || null;
  if (body.guardian_number !== undefined) data.guardian_number = body.guardian_number?.trim() || null;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "لا يوجد شيء للتحديث" }, { status: 400 });
  }

  await updateUser(id, data);

  if (data.role !== undefined) {
    await clearCurrentSessionId(id);
  }

  return NextResponse.json({ success: true });
}
