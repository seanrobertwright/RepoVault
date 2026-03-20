export default function ViewerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#0a0a14] text-[#e0e0ff]">
      {children}
    </div>
  );
}
