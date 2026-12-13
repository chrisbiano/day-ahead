import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

/* Fetch one email's full body. Shared by the inline reader in the inbox rail
 * and by ReadModal, so both show the same thing and a fix to one is a fix to
 * both. Returns the raw gmail-read payload — { sender, date, html } — plus the
 * loading and error states the caller needs to render honestly. */
export default function useEmailBody(email) {
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)
  const [error, setError] = useState(null)

  const id = email?.message_id
  const account = email?.account_email

  useEffect(() => {
    if (!id || !account) return
    let cancelled = false
    ;(async () => {
      setLoading(true); setError(null); setMsg(null)
      const { data, error: fnError } = await supabase.functions.invoke('gmail-read', {
        body: { messageId: id, accountEmail: account },
      })
      if (cancelled) return
      if (fnError || data?.error) {
        setError((data && data.error) || fnError?.message || 'Could not load the email')
      } else {
        setMsg(data)
      }
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id, account])

  return { loading, msg, error }
}
