import { TagBadge } from "@/components/tags/tag-badge";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export default async function TagsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  // Fetch tags with repo counts
  const tags = await prisma.tag.findMany({
    where: { userId: session.user.id },
    include: {
      _count: {
        select: { repoTags: true }
      }
    },
    orderBy: { name: 'asc' }
  });

  const formattedTags = tags.map(tag => ({
    id: tag.id,
    name: tag.name,
    color: tag.color,
    repoCount: tag._count.repoTags,
  }));

  // Sort by repo count descending
  const sortedTags = [...formattedTags].sort(
    (a, b) => b.repoCount - a.repoCount
  );

  return (
    <div className="flex flex-col gap-6 max-w-5xl border border-transparent">
      {/* Header */}
      <div>
        <h1
          className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
          style={{ textShadow: "0 0 20px rgba(180, 77, 255, 0.3)" }}
        >
          Tags
        </h1>
        <p className="text-sm text-[#8888aa] mt-1">
          All tags across your repositories ({formattedTags.length} total)
        </p>
      </div>

      {formattedTags.length === 0 ? (
         <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-8 text-center mt-4">
             <h3 className="text-xl font-bold text-[#e0e0ff] mb-2">No tags yet</h3>
             <p className="text-[#8888aa]">Add tags to your repositories to organize them.</p>
         </div>
      ) : (
        <>
          {/* Tags list */}
          <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-6">
            <div className="flex flex-wrap gap-3">
              {sortedTags.map((tag) => (
                <TagBadge
                  key={tag.id}
                  name={tag.name}
                  color={tag.color}
                  count={tag.repoCount}
                  size="md"
                />
              ))}
            </div>
          </div>

          {/* Tags table for more detail */}
          <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl overflow-hidden mt-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#ff2d95]/10">
                  <th className="text-left px-5 py-3 text-[#8888aa] font-medium text-xs uppercase tracking-wider">
                    Tag
                  </th>
                  <th className="text-left px-5 py-3 text-[#8888aa] font-medium text-xs uppercase tracking-wider">
                    Color
                  </th>
                  <th className="text-right px-5 py-3 text-[#8888aa] font-medium text-xs uppercase tracking-wider">
                    Repos
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedTags.map((tag) => (
                  <tr
                    key={tag.id}
                    className="border-b border-[#ff2d95]/5 hover:bg-[#e0e0ff]/[0.02] transition-colors"
                  >
                    <td className="px-5 py-3">
                      <TagBadge name={tag.name} color={tag.color} />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span className="font-mono text-xs text-[#8888aa]">
                          {tag.color}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className="text-[#e0e0ff] font-semibold">
                        {tag.repoCount}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
