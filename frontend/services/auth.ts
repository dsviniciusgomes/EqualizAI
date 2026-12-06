import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { getSupabaseClient } from '@/services/supabase'

export async function authenticateUser(
  mode: 'entrar' | 'cadastro',
  email: string,
  password: string,
  name: string,
) {
  const auth = getSupabaseClient().auth
  return mode === 'entrar'
    ? auth.signInWithPassword({ email, password })
    : auth.signUp({ email, password, options: { data: { full_name: name.trim() } } })
}

export function subscribeToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
) {
  const { data } = getSupabaseClient().auth.onAuthStateChange(callback)
  return () => data.subscription.unsubscribe()
}

export function signOutFromSupabase() {
  return getSupabaseClient().auth.signOut()
}

export function loadProfileApproval(userId: string) {
  return getSupabaseClient()
    .from('usuario_perfil')
    .select('status')
    .eq('id', userId)
    .single()
}
