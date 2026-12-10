import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { LoginPage } from "@/components/login/login-page";

export default async function LoginRoute() {
  const session = await auth();

  if (session) {
    redirect("/");
  }

  return <LoginPage />;
}
