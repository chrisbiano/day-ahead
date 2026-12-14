function RefreshIcon({ spinning }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round"
      className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

import TabBar from './TabBar'

/* The app shell. `rail` is the inbox: a column that sits beside the day on a
 * wide screen and is therefore on screen the moment the app opens, rather than
 * something you scroll down to find.
 *
 * Its width is a share of the window, not a fixed number of pixels, because the
 * app gets used in a window a third the width of the screen as readily as full
 * screen — a fixed rail is either a sliver in the one or a stripe in the other.
 * Just over a third of the window, never under 340px (below which sender and
 * subject stop reading) and never over 520px (beyond which it's just a wide
 * list). Phones get a tab bar instead; under md there isn't room for two
 * columns at all. */
export default function Layout({
  children, rail, replyCount, tab = 'day', onTabChange, onOpenSettings, onRefresh, refreshing,
}) {
  // Below md only one of the two is on screen; from md up the tab is moot and
  // both show, so a window that gets wider never strands you on a hidden pane.
  const dayHidden = tab === 'inbox'
  const railHidden = tab !== 'inbox'

  return (
    <div
      className="min-h-screen bg-bg"
      // Respect the notch in landscape; zero on desktop and in portrait. The
      // bottom clears the phone tab bar, which is fixed over the page.
      style={{
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
        paddingBottom: 'calc(var(--tabbar-h) + env(safe-area-inset-bottom))',
      }}
    >
      {/* Header — pad down by the iOS status-bar height so the title clears the
          clock/battery when installed as a home-screen app. The sticky bar's
          background still fills up to the top edge. */}
      <header
        className="sticky top-0 z-10 bg-bg/80 backdrop-blur border-b border-line"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center gap-4">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {/* The circular mark, which carries its own transparent surround —
                  so no corner radius here, and it sits directly on the app
                  background rather than reading as a tile pasted on top. */}
              <img
                src="/icon.png?v=3"
                alt=""
                aria-hidden="true"
                className="mark-dark w-10 h-10 sm:w-11 sm:h-11 shrink-0"
              />
              <img
                src="/icon-light.png?v=3"
                alt=""
                aria-hidden="true"
                className="mark-light w-10 h-10 sm:w-11 sm:h-11 shrink-0"
              />
              <div className="min-w-0">
                <h1 className="font-display text-xl sm:text-2xl leading-none tracking-tight text-fg">Day Ahead</h1>
                <p className="text-muted text-xs sm:text-sm mt-0.5">Wake up to clarity</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* Pull fresh calendar data on demand — an event just edited in
                  Google shouldn't have to wait for the next natural sync. */}
              {onRefresh && (
                <button
                  onClick={onRefresh}
                  disabled={refreshing}
                  aria-label="Refresh calendar"
                  title="Refresh calendar"
                  className="w-9 h-9 flex items-center justify-center bg-transparent border border-line2 text-fg rounded-lg hover:bg-surface2 transition-colors disabled:opacity-60"
                >
                  <RefreshIcon spinning={refreshing} />
                </button>
              )}
              <button
                onClick={onOpenSettings}
                className="hidden md:block px-4 py-2 bg-transparent border border-line2 text-fg rounded-lg font-medium text-sm hover:bg-surface2 transition-colors"
              >
                Settings
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="md:grid md:grid-cols-[minmax(0,1fr)_clamp(340px,36%,520px)] md:gap-6 md:items-start xl:gap-8">
          <div className={`min-w-0 ${dayHidden ? 'hidden md:block' : ''}`}>
            {children}
          </div>
          {rail && (
            // Sticky so the mail stays put while the day scrolls, and scrollable
            // in its own right so a long inbox never runs off the bottom.
            <aside className={`md:mt-0 md:sticky md:top-24 md:max-h-[calc(100vh-8rem)] md:overflow-y-auto ${
              railHidden ? 'hidden md:block' : ''
            }`}>
              {rail}
            </aside>
          )}
        </div>
      </div>

      {/* Footer — pad past the home-indicator bar at the bottom of the screen. */}
      <footer
        className="border-t border-line mt-12"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-faint text-sm text-center">
            Day Ahead · Keeping you on track, always
          </p>
        </div>
      </footer>

      <TabBar
        tab={tab}
        onChange={onTabChange}
        replyCount={replyCount}
        onOpenSettings={onOpenSettings}
      />
    </div>
  )
}
