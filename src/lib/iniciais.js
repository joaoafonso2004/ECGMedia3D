/** "Tiago Costa Lima" → "TL" ('?' sem nome) */
export function iniciais(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean).map(p => [...p][0]);
  if (partes.length === 0) return '?';
  return (partes[0] + (partes.length > 1 ? partes.at(-1) : '')).toUpperCase();
}
