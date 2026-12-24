/**
 * Os erros que as regras da base de dados escrevem para a pessoa ler
 * (raise exception, nas migrações) vêm sempre em português. Aqui, cada um
 * tem a sua chave nas mensagens (painel.erros), para aparecer no idioma
 * escolhido. Um erro que não esteja na lista aparece tal como veio.
 */

const CONHECIDOS = [
  [/^Escreve o motivo da rejeição/, 'motivoObrigatorio'],
  [/^Este trabalho está pendente ou aprovado/, 'trabalhoBloqueado'],
  [/^Não tens permissão para submeter trabalhos/, 'naoPodesSubmeter'],
  [/^Só quem aprova trabalhos neste módulo/, 'soQuemAprova'],
  [/^Só quem gere o conteúdo/, 'soQuemGere'],
  [/^O teu número já está registado/, 'numeroRegistado'],
  [/^O trabalho está à espera de aprovação/, 'trabalhoPendente'],
  [/^O vídeo está à espera de aprovação/, 'videoPendente'],
  [/^O vídeo é enviado e aprovado com o trabalho/, 'videoComTrabalho'],
  [/^Só podes juntar um vídeo a um trabalho teu/, 'videoDeOutro'],
];

/** A mensagem de um erro do Supabase ({ message }); '' se não tiver mensagem */
export function erroDaBase(erro, texto) {
  const mensagem = String(erro?.message ?? '');
  const chave = CONHECIDOS.find(([padrao]) => padrao.test(mensagem))?.[1];
  return chave ? texto(chave) : mensagem;
}
