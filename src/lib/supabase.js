/**
 * Cliente do Supabase para ler o que é público, sem sessão.
 * Para a sessão da pessoa: supabase-browser.js (no browser) e servidor.js (no servidor).
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltam variáveis de ambiente do Supabase. ' +
    'Define NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no ficheiro .env.local'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
