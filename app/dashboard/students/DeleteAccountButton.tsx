"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LocaleProvider";

export function DeleteAccountButton({ userId, accountName }: { userId: string; accountName: string }) {
  const t = useT();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function handleDelete() {
    if (!window.confirm(`${t("dashboard.studentsPage.deleteConfirm")}\n\n${accountName}`)) return;
    setError("");
    setDeleting(true);
    try {
      const response = await fetch(`/api/dashboard/students/${encodeURIComponent(userId)}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || t("dashboard.studentsPage.errorDeleteFailed"));
      }
      startTransition(() => router.refresh());
    } catch (error) {
      setError(error instanceof Error ? error.message : t("dashboard.studentsPage.errorDeleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleDelete}
        disabled={deleting || refreshing}
        aria-label={`${t("dashboard.studentsPage.deleteAccount")} — ${accountName}`}
        className="whitespace-nowrap text-sm font-medium text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
      >
        {deleting || refreshing ? t("dashboard.studentsPage.deleting") : t("dashboard.studentsPage.deleteAccount")}
      </button>
      {error && <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
