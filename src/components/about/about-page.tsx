import { Info, Library, Scale, ShieldCheck } from "lucide-react";
import { licence, version } from "virtual:about-repovault";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/shell/link";
import { isDesktop } from "@/shell/session";
import { ThirdPartyNotices, THIRD_PARTY_NOTICES } from "./third-party-notices";
import { UpdatesCard } from "./updates-card";

const LINK = "text-primary underline underline-offset-4 hover:text-primary/80";

export function AboutPage() {
  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-semibold text-foreground tracking-tight">About RepoVault</h1>
        <p className="text-sm text-muted-foreground mt-2">
          The version you run, its licence, the software in it and what leaves your machine.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info aria-hidden="true" className="size-5 text-primary" />
            RepoVault
          </CardTitle>
          <CardDescription>Version {version}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="flex items-center gap-2 text-sm">
            <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
            <Link href="/privacy" className={LINK}>
              Privacy note
            </Link>
          </p>
        </CardContent>
      </Card>

      {isDesktop() && <UpdatesCard />}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Scale aria-hidden="true" className="size-5 text-primary" />
            Licence
          </CardTitle>
          <CardDescription>RepoVault is free to use, change and share under this licence.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-wrap text-xs text-muted-foreground">{licence}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Library aria-hidden="true" className="size-5 text-primary" />
            Third-party notices
          </CardTitle>
          <CardDescription>
            The software and fonts that RepoVault includes, with their licences. To search them,{" "}
            <a href={THIRD_PARTY_NOTICES} target="_blank" rel="noopener noreferrer" className={LINK}>
              open the whole file
            </a>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ThirdPartyNotices />
        </CardContent>
      </Card>
    </div>
  );
}
