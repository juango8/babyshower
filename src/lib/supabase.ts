import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Cliente del panel. `null` si el sitio se compiló sin las variables de Supabase. */
export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          flowType: 'pkce',
          // Mismo dominio que otros sitios de juango8.github.io: clave propia para no mezclar sesiones.
          storageKey: 'babyshower-auth',
        },
      })
    : null
