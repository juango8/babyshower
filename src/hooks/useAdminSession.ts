import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export type AdminState =
  | { kind: 'no_backend' } // app built without Supabase env vars
  | { kind: 'loading' }
  | { kind: 'signed_out' }
  | { kind: 'check_failed' } // could not ask the server; says nothing about the permission
  | { kind: 'unauthorized'; email: string }
  | { kind: 'admin'; email: string }

export function useAdminSession(): {
  state: AdminState
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  retry: () => void
} {
  // undefined = still restoring from storage / exchanging the OAuth code
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [adminCheck, setAdminCheck] = useState<{ email: string; result: 'admin' | 'denied' | 'failed' } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!supabase) return
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      // No supabase calls inside this callback (auth-lock deadlock) — only state.
      setSession(s)
    })
    return () => subscription.unsubscribe()
  }, [])

  const email = session?.user?.email ?? null

  useEffect(() => {
    if (!supabase || !email) {
      setAdminCheck(null)
      return
    }
    const sb = supabase
    let cancelled = false
    void sb.rpc('is_admin').then(({ data, error }) => {
      if (!cancelled) setAdminCheck({ email, result: error ? 'failed' : data === true ? 'admin' : 'denied' })
    })
    return () => {
      cancelled = true
    }
  }, [email, attempt])

  const retry = useCallback(() => {
    setAdminCheck(null)
    setAttempt((n) => n + 1)
  }, [])

  const signIn = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}manage.html`,
        queryParams: { prompt: 'select_account' },
      },
    })
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signOut()
  }, [])

  let state: AdminState
  if (!supabase) state = { kind: 'no_backend' }
  else if (session === undefined) state = { kind: 'loading' }
  else if (session === null || !email) state = { kind: 'signed_out' }
  else if (!adminCheck || adminCheck.email !== email) state = { kind: 'loading' }
  else if (adminCheck.result === 'failed') state = { kind: 'check_failed' }
  else if (adminCheck.result === 'admin') state = { kind: 'admin', email }
  else state = { kind: 'unauthorized', email }

  return { state, signIn, signOut, retry }
}
