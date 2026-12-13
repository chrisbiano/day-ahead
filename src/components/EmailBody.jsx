/* The email itself, in a sandboxed iframe: scripts, forms, and same-origin
 * access stay blocked, so hostile email markup can't touch Day Ahead or the
 * page. The one allowance is user-clicked links opening in a NEW TAB
 * (allow-popups + escape, with <base target="_blank">) — the same risk profile
 * as clicking a link inside Gmail. Takes an already-fetched message so the
 * caller owns the request; see useEmailBody. */
export default function EmailBody({ loading, error, msg, className = 'h-[55vh]' }) {
  if (loading) {
    return <p className="px-2 py-8 text-center text-sm text-muted">Loading the email…</p>
  }
  if (error) {
    return <p className="px-2 py-8 text-center text-sm text-fg">{error}</p>
  }
  if (!msg) return null

  return (
    <iframe
      title="Email content"
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"></head><body style="margin:0;padding:12px;background:#fff;">${msg.html}</body></html>`}
      className={`w-full bg-white rounded-lg border border-line ${className}`}
    />
  )
}
