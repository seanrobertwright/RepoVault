import { auth } from "@/lib/auth";
import { ScoutChat } from "@/components/scout/scout-chat";

export default async function ScoutPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <h1 className="text-2xl font-bold text-foreground">Login Required</h1>
        <p className="text-muted-foreground">
          You must be logged in to use the AI Repo Scout.
        </p>
      </div>
    );
  }

  return <ScoutChat />;
}
