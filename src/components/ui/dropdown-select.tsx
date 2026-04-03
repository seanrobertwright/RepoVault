"use client"

import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

interface DropdownSelectOption {
  value: string
  label: string
  icon?: React.ReactNode
}

interface DropdownSelectProps {
  options: DropdownSelectOption[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  align?: "left" | "right"
  triggerClassName?: string
  className?: string
}

export function DropdownSelect({
  options,
  value,
  onChange,
  placeholder = "Select...",
  align = "left",
  triggerClassName,
  className,
}: DropdownSelectProps) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)

  const selected = options.find((o) => o.value === value)

  // Close on outside click
  React.useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  // Close on Escape
  React.useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [open])

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 rounded border border-primary/30 bg-card/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-foreground/60 backdrop-blur-sm transition-colors hover:border-primary/50 hover:text-primary",
          triggerClassName
        )}
      >
        {selected?.icon && (
          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-foreground/30">
            {selected.icon}
          </span>
        )}
        <span className="flex-1 text-left">{selected?.label || placeholder}</span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          data-slot="tron-dropdown-select"
          className={cn(
            "absolute z-50 mt-1 min-w-[180px] overflow-hidden rounded border border-primary/30 bg-card/95 py-1 shadow-[0_0_20px_rgba(var(--primary-rgb,0,180,255),0.08)] backdrop-blur-md",
            align === "left" ? "left-0" : "right-0"
          )}
        >
          {/* Scanline */}
          <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent,transparent_2px,rgba(0,0,0,0.03)_2px,rgba(0,0,0,0.03)_4px)]" />

          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                onChange(option.value)
                setOpen(false)
              }}
              className={cn(
                "relative flex w-full items-center gap-2.5 px-3 py-1.5 text-left font-mono text-[10px] uppercase tracking-widest transition-colors",
                option.value === value
                  ? "text-primary bg-primary/10"
                  : "text-foreground/60 hover:bg-primary/10 hover:text-primary"
              )}
            >
              {option.icon && (
                <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-foreground/30">
                  {option.icon}
                </span>
              )}
              <span className="flex-1">{option.label}</span>
              {option.value === value && (
                <span className="text-primary">
                  <svg width="10" height="10" viewBox="0 0 14 14" fill="none" className="inline">
                    <path d="M3 7l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              )}
            </button>
          ))}

          {/* Corner decorations */}
          <div className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l border-t border-primary/40" />
          <div className="pointer-events-none absolute right-0 top-0 h-2 w-2 border-r border-t border-primary/40" />
          <div className="pointer-events-none absolute bottom-0 left-0 h-2 w-2 border-b border-l border-primary/40" />
          <div className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-primary/40" />
        </div>
      )}
    </div>
  )
}
