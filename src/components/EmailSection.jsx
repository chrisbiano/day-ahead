import { useState } from 'react'
import ComposeModal from './ComposeModal'
import ReadModal from './ReadModal'
import ForwardModal from './ForwardModal'
import EmailBody from './EmailBody'
import useEmailBody from '../hooks/useEmailBody'

/* The four things you can do with an email. Ordered by how much they want from
   you, so the filter row reads left-to-right as "most demanding first". */
const BUCKETS = [
  { key: 'reply', label: 'Needs a reply', short: 'Reply', blurb: 'Someone is waiting on you.' },
  { key: 'read', label: 'Read', short: 'Read', blurb: 'Worth knowing. Nothing to do.' },
  { key: 'unsubscribe', label: 'Unsubscribe', short: 'Unsub', blurb: 'Recurring mail you don’t read.' },
  { key: 'junk', label: 'Junk', short: 'Junk', blurb: 'Noise. Safe to trash.' },
]

/* Mail-client time: the clock for today, "Yest", a weekday inside the week,
   a date beyond it. Short enough to sit beside the sender in a narrow column. */
function shortWhen(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(new Date()) - startOf(d)) / 86400000)
  if (days <= 0) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (days === 1) return 'Yest'
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'short' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Gmail accepts the address in /u/, which is what makes this work across six
// signed-in accounts without landing in the wrong mailbox.
const gmailLink = (email) =>
  `https://mail.google.com/mail/u/${encodeURIComponent(email.account_email)}/#inbox/${email.thread_id || email.message_id}`

function StarIcon({ filled }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  )
}

/* The open email, read in place. Fetching lives behind a child component so the
   body is only requested once a row is actually opened — a closed row costs
   nothing. */
function ExpandedEmail({
  email, onAct, onReply, onForward, onFull, onReclassify, onAddToTasks, onClose,
}) {
  const { loading, msg, error } = useEmailBody(email)
  const [confirming, setConfirming] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const moveTargets = BUCKETS.filter(b => b.key !== email.action)
  const taskAdded = Boolean(email.task_created)

  const trash = () => {
    if (!confirming) { setConfirming(true); return }
    setConfirming(false)
    onAct(email, 'trash')
  }

  const unsubscribe = async () => {
    const res = await onAct(email, 'unsubscribe')
    // No RFC 8058 endpoint — hand it off rather than guessing at a link.
    if (res && res.oneClick === false) {
      if (email.unsubscribe_url) window.open(email.unsubscribe_url, '_blank', 'noopener')
      else window.open(gmailLink(email), '_blank', 'noopener')
    }
  }

  const chip = 'text-xs px-2.5 py-1 rounded-lg border border-line2 text-muted hover:text-fg hover:bg-surface2 transition-colors'

  return (
    <div className="px-4 pb-4 bg-surface2/40">
      {/* With several mailboxes, which one this landed in is not a detail. */}
      <div className="flex items-center gap-2 pb-2.5 text-xs text-faint">
        <span className="border border-line px-1.5 py-0.5 rounded truncate">{email.account_email}</span>
        <button onClick={onClose} className="ml-auto hover:text-fg transition-colors shrink-0">
          Close
        </button>
      </div>

      <EmailBody loading={loading} error={error} msg={msg} className="h-64" />

      {/* Reply first — it's why most of these are open. */}
      <div className="flex items-center gap-2 flex-wrap mt-3">
        <button
          onClick={() => onReply(email)}
          className="text-xs px-2.5 py-1 rounded-lg bg-accent text-accent-fg font-medium hover:opacity-90 transition-opacity"
        >
          Reply
        </button>
        <button onClick={() => onForward(email)} className={chip}>Forward</button>
        {/* "Answer this later" — drops a don't-forget task into Today. Once
            added it greys out for good, so it can't spawn a duplicate. */}
        <button
          onClick={() => onAddToTasks(email)}
          disabled={taskAdded}
          title={taskAdded
            ? "Already in Today's tasks"
            : "Add a reminder to reply, under Today's tasks"}
          className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
            taskAdded
              ? 'border-line text-faint cursor-default'
              : 'border-line2 text-muted hover:text-fg hover:bg-surface2'
          }`}
        >
          {taskAdded ? '✓ Task added' : '+ Task'}
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap mt-2">
        {/* The column is narrow; a long email reads better in the big reader. */}
        <button onClick={() => onFull(email)} className={chip}>Full view</button>
        <button onClick={() => onAct(email, 'read')} className={chip}>Mark read</button>
        <a href={gmailLink(email)} target="_blank" rel="noopener noreferrer" className={chip}>Gmail</a>

        <div className="flex items-center gap-2 ml-auto">
          {email.action === 'unsubscribe' && (
            <button onClick={unsubscribe} className={chip}>Unsubscribe</button>
          )}

          {/* Move to a different bucket — the fix when Claude got it wrong. */}
          <div className="relative">
            <button
              onClick={() => setMoveOpen(o => !o)}
              onBlur={() => setTimeout(() => setMoveOpen(false), 150)}
              className="text-xs px-2.5 py-1 rounded-lg border border-line2 text-faint hover:text-fg hover:bg-surface2 transition-colors"
            >
              Move ▾
            </button>
            {moveOpen && (
              <div className="absolute right-0 bottom-full mb-1 z-10 w-36 bg-surface border border-line2 rounded-lg shadow-xl py-1">
                <p className="text-xs text-faint px-3 py-1">Move to</p>
                {moveTargets.map(b => (
                  <button
                    key={b.key}
                    onMouseDown={() => { onReclassify(email, b.key); setMoveOpen(false) }}
                    className="block w-full text-left text-xs px-3 py-1.5 text-muted hover:text-fg hover:bg-surface2 transition-colors"
                  >
                    {b.short}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={trash}
            onBlur={() => setConfirming(false)}
            className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
              confirming
                ? 'border-line2 bg-surface2 text-fg'
                : 'border-line2 text-faint hover:text-fg hover:bg-surface2'
            }`}
          >
            {confirming ? 'Sure? Trash it' : 'Trash'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* One line of the list. Closed it's sender / subject / why — the three things
   that decide whether you open it. Opening happens in place. */
function EmailRow({ email, open, onToggle, onFlag, showReason, busy, children }) {
  return (
    <div
      className={`border-b border-line transition-colors ${busy ? 'opacity-50' : ''} ${
        open ? 'bg-surface2/40' : ''
      } ${email.action === 'reply' ? 'border-l-2 border-l-accent' : 'border-l-2 border-l-transparent'}`}
    >
      <div className="relative">
        <button
          onClick={onToggle}
          aria-expanded={open}
          className="w-full text-left px-4 py-3 pr-11 hover:bg-surface2/60 transition-colors"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className={`text-sm truncate ${email.action === 'reply' ? 'font-medium text-fg' : 'text-muted'}`}>
              {email.sender || email.sender_email}
            </span>
            <span className="text-xs text-faint shrink-0 tabular-nums">{shortWhen(email.received_at)}</span>
          </div>
          <div className="text-sm text-muted truncate mt-0.5">
            {email.subject || '(no subject)'}
          </div>
          {/* Claude's reasoning, in its own words. This is the part you audit. */}
          {showReason && email.reason && (
            <p className="text-xs text-faint mt-1 leading-snug">{email.reason}</p>
          )}
        </button>

        {/* Flag — floats this to the top of its bucket so it isn't buried. */}
        <button
          onClick={() => onFlag(email)}
          aria-label={email.flagged ? 'Remove flag' : 'Flag'}
          title={email.flagged ? 'Flagged' : 'Flag as important'}
          className={`absolute top-2.5 right-3 transition-colors ${
            email.flagged ? 'text-fg' : 'text-faint hover:text-fg'
          }`}
        >
          <StarIcon filled={email.flagged} />
        </button>
      </div>

      {open && children}
    </div>
  )
}

/* Every email from every connected account, sorted by Claude into what you'd do
   with it. Claude only ever sorts — nothing here happens until you click.
   Built to live in a column that's on screen from the moment the app loads, so
   the mail is never something you have to go looking for. */
export default function EmailSection({
  emails = [],
  loading,
  remaining,
  error,
  accountErrors = [],
  onAct,
  onDismiss,
  onMarkHandled,
  onReclassify,
  onFlag,
  onAddToTasks,
  onClearError,
}) {
  const [tab, setTab] = useState('reply')
  const [openKey, setOpenKey] = useState(null)       // the row reading in place
  const [busyKey, setBusyKey] = useState(null)
  const [replyTo, setReplyTo] = useState(null)       // email being composed, or null
  const [reading, setReading] = useState(null)       // email in the big reader, or null
  const [forwarding, setForwarding] = useState(null) // email being forwarded, or null

  const counts = Object.fromEntries(
    BUCKETS.map(b => [b.key, emails.filter(e => e.action === b.key).length])
  )
  const mailboxes = new Set(emails.map(e => e.account_email)).size

  // Flagged first, newest-first within each group. The source list is already
  // received-desc and JS sort is stable, so this only lifts flagged to the top.
  const inBucket = (key) => emails
    .filter(e => e.action === key)
    .sort((a, b) => (b.flagged ? 1 : 0) - (a.flagged ? 1 : 0))

  const shown = inBucket(tab)
  const active = BUCKETS.find(b => b.key === tab)

  // On the reply tab the merely-interesting mail rides along underneath, so one
  // glance covers both without a click. The other tabs stay single-purpose.
  const alsoRead = tab === 'reply' ? inBucket('read') : []
  const noiseCount = tab === 'reply' ? counts.unsubscribe + counts.junk : 0

  // Gmail ids only identify a message within one mailbox, so every key here is
  // mailbox + id — otherwise two accounts could shadow each other in the list.
  const rowKey = (e) => `${e.account_email} ${e.message_id}`

  const act = async (email, action) => {
    setBusyKey(rowKey(email))
    const res = await onAct(email.message_id, email.account_email, action)
    setBusyKey(null)
    return res
  }

  const renderRow = (email, showReason) => {
    const key = rowKey(email)
    const open = openKey === key
    return (
      <EmailRow
        key={key}
        email={email}
        open={open}
        showReason={showReason}
        busy={busyKey === key}
        onFlag={onFlag}
        onToggle={() => setOpenKey(open ? null : key)}
      >
        <ExpandedEmail
          email={email}
          onAct={act}
          onReply={setReplyTo}
          onForward={setForwarding}
          onFull={setReading}
          onReclassify={onReclassify}
          onAddToTasks={onAddToTasks}
          onClose={() => setOpenKey(null)}
        />
      </EmailRow>
    )
  }

  return (
    <section id="emails-section" className="card p-0 overflow-hidden scroll-mt-20">
      <div className="px-4 pt-4 pb-3 border-b border-line">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl leading-none text-fg">Inbox</h2>
          {mailboxes > 0 && (
            <span className="text-xs text-faint shrink-0">
              {mailboxes} {mailboxes === 1 ? 'mailbox' : 'mailboxes'}
            </span>
          )}
        </div>

        <div className="flex gap-1.5 mt-3 flex-wrap">
          {BUCKETS.map(b => (
            <button
              key={b.key}
              onClick={() => { setTab(b.key); setOpenKey(null) }}
              className={`text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                tab === b.key
                  ? 'bg-accent text-accent-fg font-medium'
                  : 'border border-line2 text-muted hover:text-fg hover:bg-surface2'
              }`}
            >
              {b.key === 'reply' ? b.label : b.short}
              <span className={`ml-1.5 tabular-nums ${tab === b.key ? '' : 'text-faint'}`}>
                {counts[b.key] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <p className="text-xs text-faint mt-2.5">
          {loading
            ? remaining > 0
              ? `Reading your mail — ${remaining} left to sort…`
              : 'Reading your mail…'
            : active.blurb}
        </p>
      </div>

      {/* Failures here are silent otherwise — you'd just see an empty inbox and
          assume you were caught up. */}
      {error && (
        <div className="px-4 py-3 border-b border-line flex items-start justify-between gap-3 bg-surface2/40">
          <p className="text-sm text-fg">{error}</p>
          <button onClick={onClearError} className="text-xs text-faint hover:text-fg transition-colors shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* An account connected before Gmail was wired reports zero mail, which
          looks identical to an empty inbox. Name it instead. */}
      {accountErrors.length > 0 && (
        <div className="px-4 py-3 border-b border-line">
          <p className="text-xs text-muted mb-1">Some accounts didn’t report in:</p>
          <ul className="space-y-0.5">
            {accountErrors.map(msg => (
              <li key={msg} className="text-xs text-faint">· {msg}</li>
            ))}
          </ul>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">
          {loading
            ? 'Sorting…'
            : tab === 'reply'
              ? 'Nobody’s waiting on you. You’re caught up.'
              : `Nothing in ${active.short.toLowerCase()}.`}
        </p>
      ) : (
        shown.map(email => renderRow(email, true))
      )}

      {alsoRead.length > 0 && (
        <>
          <div className="px-4 py-2 border-b border-line bg-surface2/30">
            <p className="text-[10px] tracking-[0.09em] text-faint">WORTH READING</p>
          </div>
          {alsoRead.map(email => renderRow(email, false))}
        </>
      )}

      {noiseCount > 0 && (
        <button
          onClick={() => { setTab('unsubscribe'); setOpenKey(null) }}
          className="w-full text-left px-4 py-3 text-xs text-faint hover:text-fg transition-colors"
        >
          {noiseCount} more sorted as noise — have a look before it goes.
        </button>
      )}

      {reading && (
        <ReadModal
          email={reading}
          onClose={() => setReading(null)}
          onReply={setReplyTo}
        />
      )}

      {forwarding && (
        <ForwardModal
          email={forwarding}
          onClose={() => setForwarding(null)}
          onSent={() => setForwarding(null)}
        />
      )}

      {replyTo && (
        <ComposeModal
          email={replyTo}
          onClose={() => setReplyTo(null)}
          onSent={(sent) => {
            // gmail-send stamps handled server-side, but that stamp has been
            // seen not to stick — so the client stamps it too (and surfaces an
            // error if even that fails), so a replied email never resurfaces.
            onMarkHandled(sent)
            setReplyTo(null)
          }}
        />
      )}
    </section>
  )
}
