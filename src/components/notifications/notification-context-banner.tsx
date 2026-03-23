"use client";
import { useState } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { X, Bell } from "lucide-react";
import { getReasonMessage } from "@/lib/notification-url-resolver";

interface NotificationContextBannerProps {
  subjectType: string;
}

const REASON_BANNER_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  review_requested: {
    bg: "bg-destructive//5",
    border: "border-destructive/20",
    text: "text-destructive",
  },
  mention: {
    bg: "bg-destructive//5",
    border: "border-destructive//20",
    text: "text-destructive",
  },
  assign: {
    bg: "bg-destructive//5",
    border: "border-destructive//20",
    text: "text-destructive",
  },
  author: {
    bg: "bg-ring//5",
    border: "border-ring/20",
    text: "text-ring",
  },
};

const DEFAULT_COLORS = {
  bg: "bg-primary//5",
  border: "border-primary/20",
  text: "text-primary",
};

export function NotificationContextBanner({
  subjectType,
}: NotificationContextBannerProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);

  const reason = searchParams.get("reason");
  if (!reason || dismissed) return null;

  const message = getReasonMessage(reason, subjectType);
  const colors = REASON_BANNER_COLORS[reason] || DEFAULT_COLORS;

  const handleDismiss = () => {
    setDismissed(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("reason");
    const newUrl = params.toString()
      ? `${pathname}?${params.toString()}`
      : pathname;
    router.replace(newUrl, { scroll: false });
  };

  return (
    <div
      className={`flex items-center gap-2 px-4 py-2 rounded-lg mb-4 ${colors.bg} border ${colors.border}`}
    >
      <Bell className={`w-3.5 h-3.5 ${colors.text}`} />
      <span className={`text-sm flex-1 ${colors.text}`}>{message}</span>
      <button
        onClick={handleDismiss}
        className={`${colors.text} hover:opacity-70`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
