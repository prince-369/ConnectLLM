export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/logo.png"
        alt="ConnectLLM"
        className="size-14 rounded-xl object-contain"
      />
      {!compact && (
        <div className="leading-tight">
          <p className="text-[0.95rem] font-semibold tracking-[0.02em]">ConnectLLM</p>
          <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">AI Router Core</p>
        </div>
      )}
    </div>
  )
}
