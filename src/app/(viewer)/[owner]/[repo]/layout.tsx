import Link from "next/link";

interface RepoLayoutProps {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}

export default async function RepoLayout({ children, params }: RepoLayoutProps) {
  const { owner, repo } = await params;

  return (
    <div className="flex flex-col min-h-screen">
      <header className="border-b border-[#2a2a3a] bg-[#12121f] px-6 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="text-[#8888aa] hover:text-[#00f0ff] transition-colors text-sm"
          >
            Dashboard
          </Link>
          <span className="text-[#8888aa]">/</span>
          <h1 className="text-lg font-semibold">
            <span className="text-[#8888aa]">{owner}</span>
            <span className="text-[#8888aa] mx-1">/</span>
            <span className="text-[#e0e0ff]">{repo}</span>
          </h1>
        </div>

        <nav className="flex gap-1 mt-3 -mb-[1px]">
          {[
            { label: "Code", href: `/${owner}/${repo}`, disabled: false },
            { label: "Issues", href: `/${owner}/${repo}`, disabled: true },
            { label: "Pull Requests", href: `/${owner}/${repo}`, disabled: true },
            { label: "Actions", href: `/${owner}/${repo}`, disabled: true },
          ].map((tab) => (
            <span
              key={tab.label}
              className={`px-4 py-2 text-sm rounded-t border border-b-0 ${
                tab.disabled
                  ? "text-[#555570] border-transparent cursor-not-allowed"
                  : "text-[#e0e0ff] border-[#2a2a3a] bg-[#0a0a14]"
              }`}
            >
              {tab.label}
            </span>
          ))}
        </nav>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
