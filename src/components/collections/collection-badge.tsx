export function CollectionBadge({
  name,
  color,
  onClick,
  onRemove,
  size = "sm",
}: {
  name: string;
  color: string;
  onClick?: () => void;
  onRemove?: () => void;
  size?: "sm" | "md";
}) {
  const isInteractive = !!onClick;
  const sizeClasses =
    size === "sm" ? "text-[10px] px-2 py-0.5" : "text-xs px-3 py-1";

  const Component = isInteractive ? "button" : "span";

  return (
    <Component
      className={`inline-flex items-center gap-1.5 rounded-full border transition-all ${sizeClasses} ${
        isInteractive ? "hover:scale-105 cursor-pointer" : ""
      }`}
      style={{
        borderColor: `${color}40`,
        color: color,
        backgroundColor: `${color}10`,
      }}
      onClick={onClick}
    >
      <span className="truncate max-w-[120px]">{name}</span>
      {onRemove && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="hover:bg-black/20 rounded-full p-0.5"
          style={{ color: color }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      )}
    </Component>
  );
}
