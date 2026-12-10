import { auth } from "@/lib/auth";
import { UserVaultClient } from "@/components/user-vault/user-vault-client";

export default async function UserVaultPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <p className="text-muted-foreground">Please login to view your User Vault.</p>
      </div>
    );
  }

  return <UserVaultClient />;
}
