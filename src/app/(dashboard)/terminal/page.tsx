export default function TerminalPage() {
  return (
    <div className="flex flex-col gap-6 h-[calc(100vh-120px)]">
      <div>
        <h1 className="text-3xl font-bold text-[#39ff14] tracking-tight" style={{ textShadow: "0 0 20px rgba(57, 255, 20, 0.3)" }}>
          Web Terminal
        </h1>
        <p className="text-sm text-[#8888aa] mt-2">
          Manage Claude CLI and background processes directly from RepoVault.
        </p>
      </div>

      <div className="flex-1 bg-black rounded-xl border border-gray-800 overflow-hidden shadow-2xl relative">
        <iframe 
          src="http://localhost:7681" 
          className="w-full h-full border-0"
          title="Web Terminal"
        />
        
        <div className="absolute top-4 right-4 flex items-center gap-2 pointer-events-none">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-[10px] font-mono text-green-500 uppercase tracking-widest bg-green-500/10 px-2 py-0.5 rounded border border-green-500/20">
            Live Session
          </span>
        </div>
      </div>
      
      <div className="bg-[#16162a]/50 border border-gray-800/50 rounded-lg p-3">
        <p className="text-xs text-[#8888aa] flex items-center gap-2">
          <span className="text-[#39ff14] font-bold">PRO-TIP:</span>
          Run <code className="bg-black/50 px-1.5 py-0.5 rounded text-[#e0e0ff]">claude auth login</code> here to authenticate the AI Agent container.
        </p>
      </div>
    </div>
  );
}
