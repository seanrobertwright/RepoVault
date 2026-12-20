"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { NotificationSetting } from "@/generated/api-types";
import { isDesktop } from "@/shell/session";

const PATH = "/api/settings/notifications";

/**
 * Turns Windows notifications on or off for the signed-in user. Only the desktop app
 * sends them, so the card shows nothing on the web.
 */
export function NotificationsCard() {
  if (!isDesktop()) return null;
  return <DesktopNotificationsCard />;
}

function DesktopNotificationsCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const descriptionId = useId();
  // Only the answer to the latest change is applied.
  const latest = useRef(0);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const response = await fetch(PATH);
        if (!response.ok) throw new Error(String(response.status));
        const setting: NotificationSetting = await response.json();
        if (current) setEnabled(setting.enabled);
      } catch {
        if (current) setFailed("The setting couldn't be loaded.");
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, []);

  async function change(next: boolean) {
    const request = ++latest.current;
    const before = enabled;
    setEnabled(next);
    setSaving(true);
    setFailed(null);
    try {
      const response = await fetch(PATH, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next } satisfies NotificationSetting),
      });
      if (!response.ok) throw new Error(String(response.status));
      const saved: NotificationSetting = await response.json();
      if (request === latest.current) setEnabled(saved.enabled);
    } catch {
      if (request === latest.current) {
        setEnabled(before);
        setFailed("The setting couldn't be saved. Try again.");
      }
    } finally {
      if (request === latest.current) setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Bell className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <div>
            <CardTitle>Notifications</CardTitle>
            <CardDescription id={descriptionId}>
              When a sync, scan or classification that took more than about 30 seconds ends
              while you&apos;re in another window, Windows tells you. It names only the repo
              and the result.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled ?? false}
              disabled={enabled === null || saving}
              onChange={(event) => void change(event.target.checked)}
              aria-describedby={descriptionId}
              className="size-4 accent-primary"
            />
            <span className="text-sm font-medium text-foreground">Windows notifications</span>
          </label>
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {failed}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
