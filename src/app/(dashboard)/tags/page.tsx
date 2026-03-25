import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { TagCreator } from "@/components/tags/tag-creator";

export default async function TagsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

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

  return (
    <div className="flex flex-col gap-6 max-w-5xl border border-transparent">
      {/* Header */}
      <div>
        <h1
          className="text-3xl font-bold text-primary tracking-tight"
          style={{ textShadow: "0 0 12px oklch(from var(--primary) l c h / 0.4)" }}
        >
          Tags
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          All tags across your repositories ({formattedTags.length} total)
        </p>
      </div>

      <TagCreator initialTags={formattedTags} />
    </div>
  );
}
