import { auth } from "@/lib/auth";
import { SecurityReportsClient } from "./security-reports-client";

export default async function SecurityPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <p className="text-muted-foreground">Please login to view security reports.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <SecurityReportsClient />
    </div>
  );
}
