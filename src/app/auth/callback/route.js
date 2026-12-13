/**
 * Volta dos links que o Supabase manda por email: confirmar a conta nova
 * (registo) e confirmar um email novo (Perfil). O link traz um código que
 * se troca aqui por uma sessão, guardada nos cookies. Depois segue para
 * ?next= (só caminhos deste site) ou para o painel.
 *
 * Uma conta confirmada por email ainda não tem perfil, porque o registo
 * não o consegue criar sem sessão: cria-se aqui, com o nome escrito no
 * registo. Se o link já expirou ou já foi usado, volta à entrada com um aviso.
 */

import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { destinoSeguro, nomeDoPerfil } from '@/lib/conta';

export async function GET(request) {
  const url = new URL(request.url);
  const codigo = url.searchParams.get('code');
  const destino = destinoSeguro(url.searchParams.get('next'));
  const falhou = () => NextResponse.redirect(new URL('/admin/login?erro=link', url.origin));

  // O Supabase manda ?error=… quando o link já não serve (expirou, já foi usado)
  if (!codigo || url.searchParams.get('error')) return falhou();

  const loja = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => loja.getAll(),
        setAll: lista => lista.forEach(({ name, value, options }) => loja.set(name, value, options)),
      },
    },
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(codigo);
  if (error || !data?.user) return falhou();

  const { user } = data;
  const { data: perfil } = await supabase
    .from('utilizadores').select('id_utilizadores').eq('id_utilizadores', user.id).maybeSingle();
  if (!perfil) {
    // Se falhar, a pessoa entra na mesma, só que sem nome no painel
    await supabase.from('utilizadores').insert({ id_utilizadores: user.id, nome: nomeDoPerfil(user), email: user.email });
  }

  return NextResponse.redirect(new URL(destino, url.origin));
}
