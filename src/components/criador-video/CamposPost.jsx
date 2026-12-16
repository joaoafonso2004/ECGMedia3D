'use client';

import { inputCls } from '@/components/tipos/ui';

const CAMPOS = [
  { campo: 'nome', rotulo: 'Nome no post', limite: 30, exemplo: 'ecgmedia3d' },
  { campo: 'subtitulo', rotulo: 'Subtítulo', limite: 60, exemplo: 'Plataforma de visualização 3D' },
  { campo: 'texto', rotulo: 'Texto do post', limite: 120, exemplo: 'O teu texto aqui' },
];

export default function CamposPost({ valores, originais, onMudar, desativado }) {
  return (
    <fieldset disabled={desativado} className="min-w-0 space-y-3 rounded-xl border border-linha bg-superficie p-3">
      <legend className="px-1 text-sm font-semibold text-tinta">Sai do post</legend>
      {CAMPOS.map(({ campo, rotulo, limite, exemplo }) => {
        const valor = valores[campo] ?? '';
        const props = {
          value: valor, maxLength: limite, placeholder: originais?.[campo] || exemplo,
          onChange: e => onMudar({ [campo]: e.target.value }, `estudio-${campo}`),
        };
        return (
          <label key={campo} className="block space-y-1 text-xs font-medium text-tinta-2">
            <span className="flex items-center justify-between">
              {rotulo}
              {campo === 'texto' && <span aria-hidden="true" className="text-cinza tabular-nums">{valor.length}/{limite}</span>}
            </span>
            {campo === 'texto'
              ? <textarea {...props} className={`${inputCls} block h-auto resize-y`} rows={2} />
              : <input {...props} className={`${inputCls} h-9 py-1`} type="text" />}
          </label>
        );
      })}
      <button type="button" className="botao h-8 px-3 text-xs" disabled={!CAMPOS.some(({ campo }) => valores[campo])}
        onClick={() => onMudar({ nome: '', subtitulo: '', texto: '' })}>Repor textos do post</button>
    </fieldset>
  );
}
