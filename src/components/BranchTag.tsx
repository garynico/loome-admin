import { BRANCH_NAME } from '@/lib/branch'

// Small pill naming the branch ("Sampit"), so staff always know which
// branch's admin they are in once Bandung gets its own copy.
export default function BranchTag({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-accent text-accent-ink font-bold whitespace-nowrap ${
        compact ? 'h-5 px-2 text-[10px]' : 'h-6 px-2.5 text-[11.5px]'
      } ${className}`}
    >
      {!compact && (
        <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z" />
          <circle cx="12" cy="9.5" r="2.5" strokeWidth={2.4} />
        </svg>
      )}
      {BRANCH_NAME}
    </span>
  )
}
