/**
 * Corre antes das páginas do painel e da entrada: renova a sessão do Supabase e manda
 * para /entrar quem não a tem. As permissões são vistas depois, no painel e na base de dados.
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';

export async function proxy(request) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  // Sem sessão, o painel (e os links antigos de /admin) levam à entrada
  const protegida = pathname.startsWith('/admin') || pathname.startsWith('/painel');
  if (!user && protegida) {
    return NextResponse.redirect(new URL('/entrar', request.url));
  }

  // Quem já tem sessão e abre a entrada vai para o painel
  if (user && pathname === '/entrar') {
    return NextResponse.redirect(new URL('/painel', request.url));
  }

  return response;
}

export const config = {
  matcher: ['/entrar', '/admin/:path*', '/painel', '/painel/:path*'],
};
