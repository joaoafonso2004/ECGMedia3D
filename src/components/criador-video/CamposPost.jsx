'use client';

import { useTranslations } from 'next-intl';
import { inputCls } from '@/components/tipos/ui';

// O rótulo e o exemplo de cada campo estão em criador.post
const CAMPOS = [
  { campo: 'nome', limite: 30 },
  { campo: 'subtitulo', limite: 60 },
  { campo: 'texto', limite: 120 },
];

export default function CamposPost({ valores, originais, onMudar, desativado }) {
  const t = useTranslations('criador.post');
  return (
    <fieldset disabled={desativado} className="min-w-0 space-y-3 rounded-xl border border-linha bg-superficie p-3">
      <legend className="px-1 text-sm font-semibold text-tinta">{t('titulo')}</legend>
      {CAMPOS.map(({ campo, limite }) => {
        const valor = valores[campo] ?? '';
        const props = {
          value: valor, maxLength: limite, placeholder: originais?.[campo] || t(`exemplos.${campo}`),
          onChange: e => onMudar({ [campo]: e.target.value }, `estudio-${campo}`),
        };
        return (
          <label key={campo} className="block space-y-1 text-xs font-medium text-tinta-2">
            <span className="flex items-center justify-between">
              {t(`campos.${campo}`)}
              {campo === 'texto' && <span aria-hidden="true" className="text-cinza tabular-nums">{valor.length}/{limite}</span>}
            </span>
            {campo === 'texto'
              ? <textarea {...props} className={`${inputCls} block h-auto resize-y`} rows={2} />
              : <input {...props} className={`${inputCls} h-9 py-1`} type="text" />}
          </label>
        );
      })}
      <button type="button" className="botao h-8 px-3 text-xs" disabled={!CAMPOS.some(({ campo }) => valores[campo])}
        onClick={() => onMudar({ nome: '', subtitulo: '', texto: '' })}>{t('repor')}</button>
    </fieldset>
  );
}
