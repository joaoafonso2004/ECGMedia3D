/**
 * O idioma de cada pedido (next-intl): lê o cookie e escolhe as mensagens.
 * Os textos estão em messages/pt.json e messages/en.json.
 */

import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { COOKIE_IDIOMA, FUSO_HORARIO, IDIOMA_PADRAO, idiomaValido, juntarMensagens, localeDe } from '@/lib/idiomas';
import pt from '../../messages/pt.json';

export default getRequestConfig(async () => {
  const idioma = idiomaValido((await cookies()).get(COOKIE_IDIOMA)?.value);
  const mensagens = idioma === IDIOMA_PADRAO
    ? pt
    : juntarMensagens(pt, (await import(`../../messages/${idioma}.json`)).default);

  return { locale: localeDe(idioma), timeZone: FUSO_HORARIO, messages: mensagens };
});
