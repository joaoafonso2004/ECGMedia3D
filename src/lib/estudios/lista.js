/*
 * Os estúdios onde se tira a capa dos modelos 3D. Sem o three.js, para o painel poder
 * mostrar a escolha sem carregar o motor 3D. O nome de cada um está nas mensagens
 * (painel.ficheiro.estudios.<id>); os ficheiros do palco em public/estudios/<id>/.
 */

export const ESTUDIOS = [
  { id: 'claro', pasta: '/estudios/claro' },
  { id: 'betao', pasta: '/estudios/betao' },
  { id: 'escuro', pasta: '/estudios/escuro' },
  { id: 'cor', pasta: '/estudios/cor' },
  { id: 'foco', pasta: '/estudios/foco' },
  { id: 'post', pasta: '/estudios/post' },
];

export const ESTUDIO_INICIAL = 'claro';

/** As cores do papel do estúdio Cor (sRGB, como no Blender) */
export const CORES_DO_PAPEL = {
  terracota: '#b8644a', salva: '#8c9f86', cobalto: '#3d5c9e', mostarda: '#c99a3a', rosa: '#d4a49c', grafite: '#55575b',
};

/**
 * Os textos do estúdio Sai do post para quem o usa: o nome é o endereço da entidade
 * (como o nome de uma conta) e o subtítulo o nome dela. `texto` é o tradutor de
 * painel.ficheiro.post (o texto do post, os gostos e a hora, no idioma do site).
 */
export function textosDoPost(entidade, texto) {
  return {
    ...(entidade?.slug ? { nome: entidade.slug, subtitulo: entidade.nome ?? '' } : {}),
    texto: texto('texto'),
    gostos: texto('gostos'),
    hora: texto('hora'),
  };
}

/** Os estúdios que já se podem escolher */
export const estudioDisponivel = id => ESTUDIOS.some(e => e.id === id && !e.porFazer);
