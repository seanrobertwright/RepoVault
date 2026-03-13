"use client";

import { Sidebar } from "./sidebar";
import Image from "next/image";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-[#0a0a14] relative">
      <Sidebar />
      <main className="flex-1 overflow-auto relative">
        <div className="p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
