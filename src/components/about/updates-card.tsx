import { useEffect, useId, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  checkForUpdate,
  installUpdate,
  setAutomaticUpdates,
  updateSettings,
  type UpdateCheck,
  type UpdateSettings,
} from "@/shell/desktop";

/**
 * The desktop app's updates: whether it checks by itself, **Check now**, and **Update and
 * restart** for a version that a check found. Release notes are shown as plain text.
 */
export function UpdatesCard() {
  const headingId = useId();
  const automaticId = useId();
  const [settings, setSettings] = useState<UpdateSettings | null>(null);
  const [checked, setChecked] = useState<UpdateCheck | null>(null);
  const [busy, setBusy] = useState<"checking" | "installing" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    updateSettings().then(
      (loaded) => current && setSettings(loaded),
      (error: Error) => current && setFailure(error.message),
    );
    return () => {
      current = false;
    };
  }, []);

  async function run<T>(kind: "checking" | "installing", work: () => Promise<T>): Promise<T | undefined> {
    setBusy(kind);
    setFailure(null);
    try {
      return await work();
    } catch (error) {
      setFailure((error as Error).message);
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  const changeAutomatic = (automatic: boolean) =>
    run("checking", () => setAutomaticUpdates(automatic)).then((saved) => saved && setSettings(saved));
  const checkNow = () => run("checking", checkForUpdate).then((found) => found && setChecked(found));
  const install = () => run("installing", installUpdate);

  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader>
        <CardTitle id={headingId} className="flex items-center gap-2">
          <Download aria-hidden="true" className="size-5 text-primary" />
          Updates
        </CardTitle>
        <CardDescription>Nothing downloads until you choose Update and restart.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {settings && !settings.canUpdate && <p>This build of RepoVault can&apos;t update itself.</p>}
        {settings?.canUpdate && (
          <>
            <div className="flex items-center gap-2">
              <input
                id={automaticId}
                type="checkbox"
                checked={settings.automatic}
                disabled={busy !== null}
                onChange={(event) => changeAutomatic(event.target.checked)}
              />
              <label htmlFor={automaticId}>
                Check for updates shortly after RepoVault starts and once a day
              </label>
            </div>
            <div>
              <Button variant="outline" onClick={checkNow} disabled={busy !== null}>
                {busy === "checking" ? "Checking…" : "Check now"}
              </Button>
            </div>
          </>
        )}
        {checked?.state === "upToDate" && <p role="status">You have the latest version.</p>}
        {checked?.state === "available" && (
          <div className="flex flex-col gap-3">
            <p role="status">RepoVault {checked.version} is out.</p>
            {checked.notes && (
              <p className="whitespace-pre-wrap text-xs text-muted-foreground">{checked.notes}</p>
            )}
            <div>
              <Button onClick={install} disabled={busy !== null}>
                {busy === "installing" ? "Updating…" : "Update and restart"}
              </Button>
            </div>
          </div>
        )}
        {failure && (
          <p role="alert" className="text-destructive">
            {failure}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
