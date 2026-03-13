import { auth } from "@/lib/auth";
import { SettingsClient } from "./settings-client";

export default async function SettingsPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <h1 className="text-2xl font-bold text-[#e0e0ff]">Login Required</h1>
        <p className="text-[#8888aa]">You must be logged in to access settings.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-3xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold text-[#b44dff] tracking-tight" style={{ textShadow: "0 0 20px rgba(180, 77, 255, 0.3)" }}>
          Settings
        </h1>
        <p className="text-sm text-[#8888aa] mt-2">
          Configure your RepoVault experience and AI integrations.
        </p>
      </div>

      <SettingsClient />
    </div>
  );
}
