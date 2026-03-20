interface RepoPageProps {
  params: Promise<{ owner: string; repo: string }>;
}

export default async function RepoOverview({ params }: RepoPageProps) {
  const { owner, repo } = await params;

  return (
    <div className="p-6">
      <div className="max-w-4xl mx-auto">
        <div className="border border-[#2a2a3a] rounded-lg bg-[#12121f] p-8 text-center">
          <h2 className="text-xl text-[#8888aa] mb-2">
            {owner}/{repo}
          </h2>
          <p className="text-[#555570]">
            Code browser coming in Sub-project 1.
          </p>
        </div>
      </div>
    </div>
  );
}
