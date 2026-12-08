import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { isStaffRole } from "@/lib/permissions";
import { QuizzesManage } from "./QuizzesManage";

export default async function QuizzesPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!isStaffRole(session.user.role)) redirect("/dashboard");
  return <QuizzesManage />;
}
