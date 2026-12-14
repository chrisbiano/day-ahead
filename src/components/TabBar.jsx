function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
      <rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 10h18M8 2v4M16 2v4" />
    </svg>
  )
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="2" /><path d="m2 7 10 6 10-6" />
    </svg>
  )
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.2.6.76 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

function Tab({ active, label, badge, onClick, children }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex-1 flex flex-col items-center justify-center gap-1 min-h-[44px] py-1.5 transition-colors ${
        active ? 'text-accent' : 'text-muted hover:text-fg'
      }`}
    >
      <span className="relative block">
        {children}
        {badge > 0 && (
          <span
            aria-label={`${badge} waiting on a reply`}
            className="absolute -top-1.5 -right-2.5 bg-accent text-accent-fg text-[10px] leading-none font-medium rounded-full px-1.5 py-[3px] tabular-nums"
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </span>
      <span className="text-[10.5px]">{label}</span>
    </button>
  )
}

/* Phone navigation. On a narrow screen there's no room to put the day and the
 * mail side by side, and stacking them is what buried the mail in the first
 * place — so they become two tabs instead, one tap apart. The badge carries the
 * reply count, which is the whole reason you'd go and look.
 *
 * Hidden from md up, where both columns are on screen at once and there is
 * nothing to switch between. */
export default function TabBar({ tab, onChange, replyCount = 0, onOpenSettings }) {
  return (
    <nav
      aria-label="Sections"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 flex border-t border-line bg-bg/95 backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <Tab active={tab === 'day'} label="Day" onClick={() => onChange('day')}>
        <CalendarIcon />
      </Tab>
      <Tab active={tab === 'inbox'} label="Inbox" badge={replyCount} onClick={() => onChange('inbox')}>
        <MailIcon />
      </Tab>
      {/* Settings is a sheet, not a third pane — the tab opens it and leaves you
          on whichever of the two you were already looking at. */}
      <Tab active={false} label="Settings" onClick={onOpenSettings}>
        <GearIcon />
      </Tab>
    </nav>
  )
}
