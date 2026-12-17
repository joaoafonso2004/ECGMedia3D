'use client';

/**
 * Criador de vídeo do painel (/painel/criador): pôr numa cena modelos 3D,
 * textos e formas, dar-lhes movimento, mexer a câmara, escolher o cenário e
 * a música, ver como fica e gravar um MP4, WebM, GIF ou uma imagem. O vídeo é gravado no
 * browser e descarregado logo; guardá-lo nos trabalhos da pessoa é um passo
 * à parte. O assistente (opcional) monta a cena a partir de uma frase.
 *
 * As regras da cena estão em lib/cenaVideo.js (e os pontos de partida em
 * lib/cenasProntas.js); o desenho em Cena.jsx (cena livre) e PalcoPronto.jsx
 * (cena pronta, um estúdio); a gravação em exportar.js. Só de cliente: a
 * página carrega-o com next/dynamic e ssr: false.
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePainel } from '@/app/painel/PainelContexto';
import { Cabecalho, Pagina } from '@/components/painel/Pagina';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { apagarFicheiro, enviarFicheiro } from '@/lib/envio';
import { ajustesDoItem, modelosSemRepetidos, procurarModelos } from '@/lib/modelos3d';
import { osMeus } from '@/lib/terminologia';
import {
  CENA_INICIAL, FORMAS, LIMITES, LIMITES_LUZ_ESTUDIO, canaisDe, itemDaCena, marcarPontoNaCena, mudarItem, mudarValores, normalizarCena, normalizarEstudio, normalizarVideo, novoObjeto, proximoId,
  valoresDosPontos,
} from '@/lib/cenaVideo';
import { CENAS_PRONTAS, comCenaPronta, semCenaPronta } from '@/lib/cenasProntas';
import { CORES_DO_PAPEL, textosDoPost } from '@/lib/estudios/lista';
import { nomeDoFicheiro, tamanhoDaPrevia, tamanhoDeSaida } from '@/lib/criadorVideo';
import Assistente from './Assistente';
import AjudaAtalhos from './AjudaAtalhos';
import { FERRAMENTAS, prepararTransformacao, transformarCena } from './atalhos';
import CamposPost from './CamposPost';
import Cena from './Cena';
import EstiloVideo from './EstiloVideo';
import LinhaDoTempo from './LinhaDoTempo';
import MovimentoEstudio from './MovimentoEstudio';
import PalcoPronto from './PalcoPronto';
import PainelItem from './PainelItem';
import { PainelCenario, PainelVideo } from './PainelCena';
import { inputCls } from '@/components/tipos/ui';
import { BotaoSinal, Deslizador, Fichas, Opcoes, Seccao } from './controlos';
import { GravacaoCancelada, descarregar, fotografar, gravar } from './exportar';
import { novoRelogio } from './relogio';
import { Leitor, abrirSom, comVolume, useMusica } from './som';
import { useHistorico } from './useHistorico';

const LUZ_DE_ORIGEM = {
  claro: { azimute: -49, elevacao: 27 },
  betao: { azimute: 40, elevacao: 26 },
  escuro: { azimute: -14, elevacao: 43 },
  cor: { azimute: -27, elevacao: 41 },
  foco: { azimute: 23, elevacao: 76 },
  post: { azimute: -36, elevacao: 29 },
};

const ANGULOS_DA_LUZ = [
  { campo: 'azimute', rotulo: 'Direção' },
  { campo: 'elevacao', rotulo: 'Altura' },
];

const ALTURA_MAXIMA = 560; // da pré-visualização, em píxeis

const SEPARADORES = [
  { valor: 'objetos', rotulo: 'Objetos' },
  { valor: 'camara', rotulo: 'Câmara' },
  { valor: 'cenario', rotulo: 'Cenário' },
  { valor: 'video', rotulo: 'Vídeo' },
];

const semExtensao = nome => nome.replace(/\.glb$/i, '');

/** O nome de um objeto, para as listas */
function nomeDe(o) {
  if (o.tipo === 'texto') return `«${o.texto}»`;
  return o.nome || (o.tipo === 'forma' ? FORMAS.find(f => f.valor === o.forma)?.rotulo : 'Modelo 3D');
}

export default function CriadorVideo() {
  const textoFicheiro = useTranslations('painel.ficheiro');
  const p = usePainel();
  const textoPost = useTranslations('painel.ficheiro.post');
  const textosPost = useMemo(() => textosDoPost(p.entidade, textoPost), [p.entidade, textoPost]);
  const { atual: cenaBase, mudar, anular, refazer, podeAnular, podeRefazer } = useHistorico(CENA_INICIAL);
  const [gesto, setGesto] = useState(null);
  const cena = useMemo(() => gesto ? transformarCena(cenaBase, gesto) : cenaBase, [cenaBase, gesto]);
  const editor = useRef(null);
  const ajudaAtalhos = useRef(null);
  const ponteiro = useRef(null);
  const [selecao, setSelecao] = useState('o1'); // o número de um objeto, ou 'camara'
  const [separador, setSeparador] = useState('objetos');
  const [ferramenta, setFerramenta] = useState('mover');

  const item = itemDaCena(cena, selecao);
  const principal = cena.objetos.find(o => o.tipo === 'modelo');
  const objetosVisiveis = cena.estudio ? (principal ? [principal] : []) : cena.objetos;
  const mudarEste = (mudanca, chave) => mudar(c => mudarItem(c, selecao, mudanca), chave ? `${selecao}-${chave}` : null);

  function selecionar(id) {
    setSelecao(id);
    setSeparador(id === 'camara' ? 'camara' : 'objetos');
  }
  function escolherSeparador(s) {
    setSeparador(s);
    if (s === 'camara') setSelecao('camara');
    else if (s === 'objetos' && selecao === 'camara') setSelecao(cena.objetos[0]?.id ?? null);
  }

  /* ─── Modelos: os da biblioteca que a pessoa pode ver, e GLB do computador ── */
  const [biblioteca, setBiblioteca] = useState(null);
  const [locais, setLocais] = useState({}); // chave → { url, nome }
  const [aviso, setAviso] = useState(null);
  const [comAssistente, setComAssistente] = useState(false); // o assistente só aparece se estiver configurado
  const [escolha, setEscolha] = useState(null); // o texto procurado na lista do "+ Modelo", ou null se estiver fechada

  useEffect(() => {
    let ativo = true;
    createSupabaseBrowser().from('media_items')
      .select('id_media_items, titulo, url, rotacao_x, rotacao_y, rotacao_z')
      .eq('tipo', 'modelo3d').order('titulo')
      .then(({ data }) => {
        if (!ativo) return;
        const lista = modelosSemRepetidos((data ?? []).filter(m => m.url).map(m => {
          const a = ajustesDoItem(m);
          return { id: m.id_media_items, nome: m.titulo || `Modelo ${m.id_media_items}`, url: m.url, rotacao: [a.rotacaoX, a.rotacaoY, a.rotacaoZ] };
        }));
        // A cena começa vazia: é a pessoa que escolhe o que lá põe
        setBiblioteca(lista);
      });
    return () => { ativo = false; };
  }, []);

  const modelos = useCallback(fonte => {
    if (fonte?.origem === 'local') return locais[fonte.chave] ? { url: locais[fonte.chave].url, rotacao: [0, 0, 0] } : null;
    return biblioteca?.find(m => m.ids.includes(fonte?.id)) ?? null;
  }, [biblioteca, locais]);

  /* O que já abriu: endereço → nomes das animações do ficheiro, ou 'erro' */
  const [abertos, setAbertos] = useState({});
  const onPronto = useCallback((url, clipes) => setAbertos(a => ({ ...a, [url]: clipes })), []);
  const onErro = useCallback(url => url && setAbertos(a => ({ ...a, [url]: 'erro' })), []);
  const urlsDaCena = objetosVisiveis.filter(o => o.tipo === 'modelo').map(o => modelos(o.fonte)?.url ?? null);
  const aCarregar = biblioteca === null || urlsDaCena.some(u => u && !abertos[u]);
  const comErro = objetosVisiveis.filter(o => {
    if (o.tipo !== 'modelo') return false;
    const url = modelos(o.fonte)?.url;
    return !url || abertos[url] === 'erro';
  });
  const clipesDe = o => {
    const c = o?.tipo === 'modelo' ? abertos[modelos(o.fonte)?.url] : null;
    return Array.isArray(c) ? c : [];
  };

  function juntar(dados) {
    if (cena.objetos.length >= LIMITES.objetos) return;
    const id = proximoId(cena.objetos);
    mudar(c => ({ ...c, objetos: [...c.objetos, novoObjeto(dados, id)] }));
    selecionar(id);
  }
  // O "+ Modelo" abre a lista da biblioteca: é a pessoa que escolhe qual entra na cena
  function juntarModelo(m) {
    setEscolha(null);
    juntar({ tipo: 'modelo', fonte: { origem: 'biblioteca', id: m.id }, nome: m.nome, x: cena.objetos.length ? 3 : 0 });
  }
  function juntarDoComputador(ficheiro) {
    if (!ficheiro) return;
    if (!/\.glb$/i.test(ficheiro.name)) {
      setAviso('Escolhe um ficheiro .glb.');
      return;
    }
    const url = URL.createObjectURL(ficheiro);
    const chave = ficheiro.name;
    setLocais(l => ({ ...l, [chave]: { url, nome: ficheiro.name } }));
    setAviso(null);
    const doEstudio = cena.estudio && cena.objetos.find(o => o.tipo === 'modelo');
    if (doEstudio) {
      mudar(c => mudarItem(c, doEstudio.id, o => ({ ...o, fonte: { origem: 'local', chave }, nome: semExtensao(ficheiro.name) })));
      return;
    }
    // Uma cena aberta de um ficheiro pode estar à espera deste modelo: nesse caso, ele volta ao lugar
    if (!cena.objetos.some(o => o.fonte?.chave === chave && !locais[chave])) {
      juntar({ tipo: 'modelo', fonte: { origem: 'local', chave }, nome: semExtensao(ficheiro.name) });
    }
  }
  function duplicar() {
    if (!item || selecao === 'camara' || cena.objetos.length >= LIMITES.objetos) return;
    const id = proximoId(cena.objetos);
    const lado = v => ({ ...v, x: Math.min(40, v.x + 2) });
    mudar(c => ({ ...c, objetos: [...c.objetos, { ...lado(item), id, pontos: item.pontos.map(lado) }] }));
    selecionar(id);
  }
  function tirar() {
    if (!item || selecao === 'camara') return;
    mudar(c => ({ ...c, objetos: c.objetos.filter(o => o.id !== selecao) }));
    setSelecao(cena.objetos.find(o => o.id !== selecao)?.id ?? null);
  }

  /* ─── Fundo: a cor, ou uma imagem ou um vídeo do computador ──── */
  const [tipoFundo, setTipoFundo] = useState('cor');
  const [media, setMedia] = useState(null); // { tipo: 'imagem'|'video', elemento, url, nome }

  function largarMedia(m) {
    if (!m) return;
    if (m.tipo === 'video') { m.elemento.pause(); m.elemento.removeAttribute('src'); m.elemento.load(); }
    URL.revokeObjectURL(m.url);
  }
  function escolherFundo(ficheiro) {
    if (!ficheiro) return;
    const tipo = ficheiro.type.startsWith('video/') ? 'video' : ficheiro.type.startsWith('image/') ? 'imagem' : null;
    if (!tipo) return;
    const url = URL.createObjectURL(ficheiro);
    const pronto = elemento => setMedia(antigo => {
      largarMedia(antigo);
      return { tipo, elemento, url, nome: ficheiro.name };
    });
    if (tipo === 'imagem') {
      const img = new Image();
      img.onload = () => pronto(img);
      img.src = url;
    } else {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, loop: true, playsInline: true });
      v.onloadeddata = () => { v.play().catch(() => {}); pronto(v); };
      v.src = url;
    }
    setTipoFundo(tipo);
  }
  const mediaAtiva = media && media.tipo === tipoFundo ? media : null;
  const imagemFundo = mediaAtiva?.tipo === 'imagem' ? mediaAtiva.elemento : null;
  const videoFundo = mediaAtiva?.tipo === 'video' ? mediaAtiva.elemento : null;
  const fundo = useMemo(() => ({ imagem: imagemFundo, video: videoFundo }), [imagemFundo, videoFundo]);

  // Ao sair da página: o vídeo de fundo para e os ficheiros do computador saem da memória
  const paraLargar = useRef({});
  useEffect(() => { paraLargar.current = { media, locais }; }, [media, locais]);
  useEffect(() => () => {
    const { media: m, locais: l } = paraLargar.current;
    if (m?.tipo === 'video') m.elemento.pause();
    if (m) URL.revokeObjectURL(m.url);
    Object.values(l ?? {}).forEach(x => URL.revokeObjectURL(x.url));
  }, []);

  /* ─── Tempo e música ─────────────────────────────────────────── */
  const relogio = useRef(null);
  relogio.current ??= novoRelogio(CENA_INICIAL.duracao);
  const [aTocar, setATocar] = useState(true);
  const [instanteParado, setInstante] = useState(0);
  const instante = Math.min(instanteParado, cena.duracao);

  const [som, setSom] = useState(null); // { buffer, nome } do ficheiro de som
  const [erroSom, setErroSom] = useState(null);
  const [aAbrirSom, setAAbrirSom] = useState(false);
  const idSom = useRef(0);
  const { musica, aPreparar, erro: erroMusica } = useMusica(cena, som?.buffer ?? null);
  const aguardaSom = aPreparar || (cena.musica === 'ficheiro' && aAbrirSom)
    || (cena.ficheiro !== 'gif' && cena.musica !== 'nenhuma' && !musica);
  const leitor = useRef(null);
  const aOuvir = useRef({});
  useEffect(() => { aOuvir.current = { musica, volume: cena.volume, aTocar }; }, [musica, cena.volume, aTocar]);

  const acertarSom = useCallback(() => {
    const { musica: m, volume, aTocar: toca } = aOuvir.current;
    if (m && toca && relogio.current.fixo === null) {
      leitor.current ??= new Leitor();
      leitor.current.tocar(m.buffer, relogio.current.t, volume);
    } else {
      leitor.current?.parar();
    }
  }, []);
  useEffect(() => { acertarSom(); }, [acertarSom, musica, cena.volume, aTocar]);
  useEffect(() => {
    const r = relogio.current;
    const aoVoltar = (_, voltou) => { if (voltou) acertarSom(); };
    r.ouvintes.add(aoVoltar);
    return () => {
      r.ouvintes.delete(aoVoltar);
      leitor.current?.fechar();
      leitor.current = null;
    };
  }, [acertarSom]);

  function tocar(sim, doInicio = false) {
    const r = relogio.current;
    if (doInicio || (sim && r.t >= r.duracao)) r.t = 0;
    if (sim && cena.musica !== 'nenhuma') {
      leitor.current ??= new Leitor();
      leitor.current.ativar();
    } else if (!sim) leitor.current?.parar();
    r.aTocar = sim;
    setInstante(r.t);
    setATocar(sim);
    if (sim && aTocar) acertarSom();
  }
  function ir(t) {
    leitor.current?.parar();
    relogio.current.t = Math.min(t, cena.duracao);
    relogio.current.aTocar = false;
    setInstante(relogio.current.t);
    setATocar(false);
  }
  /** Para a pré-visualização onde está e devolve esse instante */
  function parar() {
    if (aTocar) tocar(false);
    return relogio.current.t;
  }
  function mudarDuracao(segundos) {
    const { duracao } = normalizarVideo({ duracao: segundos });
    if (duracao === undefined || duracao === cena.duracao) return;
    const r = relogio.current;
    r.t = Math.min(r.t, duracao);
    setInstante(r.t);
    mudar(c => ({ ...c, duracao }), 'duracao');
  }
  useEffect(() => {
    const r = relogio.current;
    r.duracao = cena.duracao;
    if (r.t > cena.duracao) r.t = cena.duracao;
  }, [cena.duracao]);

  async function escolherSom(ficheiro) {
    if (!ficheiro) return;
    const id = ++idSom.current;
    setAAbrirSom(true);
    setErroSom(null);
    try {
      const buffer = await abrirSom(ficheiro);
      if (id !== idSom.current) return;
      if (som) mudar(c => ({ ...c, musicaInicio: 0, musicaFim: null }));
      setSom({ buffer, nome: ficheiro.name });
    } catch {
      if (id === idSom.current) setErroSom('Não foi possível abrir este ficheiro de som.');
    } finally {
      if (id === idSom.current) setAAbrirSom(false);
    }
  }

  /* ─── Pré-visualização: do tamanho que cabe, com a forma do vídeo ── */
  const caixa = useRef(null);
  const [espaco, setEspaco] = useState({ largura: 0, altura: ALTURA_MAXIMA });
  useEffect(() => {
    const el = caixa.current;
    if (!el) return undefined;
    const obs = new ResizeObserver(([e]) => setEspaco({
      largura: e.contentRect.width,
      altura: Math.max(280, Math.min(ALTURA_MAXIMA, window.innerHeight - 330)),
    }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const previa = tamanhoDaPrevia(cena.formato, espaco.largura, espaco.altura);

  /* Arrastar na pré-visualização: um objeto mexe-se; o fundo dá a volta com a câmara */
  const agarrado = useRef(null); // o que a Cena disse que está debaixo do rato
  const arrasto = useRef(null);
  const onAgarrar = useCallback(info => { agarrado.current = info; }, []);

  function onPointerDown(e) {
    const info = agarrado.current;
    agarrado.current = null;
    if (aGravar || e.button > 0 || cena.estudio) return; // numa cena pronta, a câmara é a do estúdio
    const id = info?.id ?? 'camara';
    const alvo = itemDaCena(cena, id);
    if (!alvo) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (info) selecionar(id);
    const t = alvo.pontos.length ? parar() : relogio.current.t;
    arrasto.current = { x: e.clientX, y: e.clientY, id, info, t, v: valoresDosPontos(alvo, canaisDe(alvo), t), chave: `arrasto-${e.timeStamp}` };
  }
  function onPointerMove(e) {
    const a = arrasto.current;
    if (!a) return;
    const dx = e.clientX - a.x;
    const dy = e.clientY - a.y;
    if (!a.andou && Math.abs(dx) + Math.abs(dy) < 4) return;
    a.andou = true;
    const { v, info } = a;
    let valores;
    if (!info) valores = { angulo: v.angulo - dx * 0.4, altura: v.altura + dy * 0.3 };
    else if (ferramenta === 'rodar') valores = { ry: v.ry + dx * 0.6, rx: v.rx + dy * 0.6 };
    else if (ferramenta === 'tamanho') valores = { escala: v.escala * Math.exp((dx - dy) * 0.005) };
    else {
      const anda = i => (dx * info.direita[i] - dy * info.cima[i]) * info.unidades;
      valores = { x: v.x + anda(0), y: v.y + anda(1), z: v.z + anda(2) };
    }
    mudar(c => mudarItem(c, a.id, o => mudarValores(o, a.t, valores)), a.chave);
  }
  const onPointerUp = () => { arrasto.current = null; };

  function iniciarGesto(modo) {
    const novo = prepararTransformacao(cenaBase, selecao, modo, parar(), ponteiro.current, previa.altura);
    if (!novo) return;
    arrasto.current = null;
    setFerramenta(modo);
    setGesto(novo);
  }
  function acabarGesto(confirmar) {
    if (confirmar && cena !== cenaBase) mudar(cena);
    setGesto(null);
  }
  function moverGesto(e) {
    const { clientX: x, clientY: y } = e;
    setGesto(atual => {
      if (!atual) return atual;
      const posicao = atual.posicao ?? { x: x - atual.dx, y: y - atual.dy };
      return { ...atual, posicao, dx: x - posicao.x, dy: y - posicao.y };
    });
  }

  /* ─── Gravar e descarregar; guardar nos trabalhos é à parte ──── */
  const canvas = useRef(null);
  const onCriada = useCallback(get => { canvas.current = get; }, []);
  const controlo = useRef(null);
  const [gravacao, setGravacao] = useState({ estado: 'parado' });
  const aGravar = gravacao.estado === 'a-gravar';
  const modeloDoEstudio = cena.estudio && principal ? modelos(principal.fonte) : null;
  const mudarEstudio = (valores, chave) => mudar(c => ({ ...c, estudio: normalizarEstudio({ ...c.estudio, ...valores }) }), chave);
  // Ao escrever, mantém o espaço no fim da última palavra até à próxima tecla.
  const mudarPost = (campos, chave) => mudar(c => ({ ...c, estudio: { ...c.estudio, ...campos } }), chave);
  const mudarEstilo = (estilo, chave) => mudarEstudio({ estilo }, chave);
  const luz = cena.estudio?.luz ?? LUZ_DE_ORIGEM[cena.estudio?.id];
  const sugestaoTitulo = principal?.nome ? `Vídeo de ${principal.nome}` : 'Vídeo';

  async function onGravar() {
    if (!canvas.current || aGravar || aguardaSom) return;
    const c = new AbortController();
    controlo.current = c;
    leitor.current?.parar();
    setGravacao({ estado: 'a-gravar', progresso: 0 });
    try {
      const blob = await gravar({
        get: canvas.current, relogio, video: videoFundo, som: musica && comVolume(musica.buffer, cena.volume), config: cena, sinal: c.signal,
        onProgresso: progresso => setGravacao({ estado: 'a-gravar', progresso }),
      });
      const titulo = cena.titulo.trim() || sugestaoTitulo;
      const nome = nomeDoFicheiro(titulo, cena.ficheiro);
      descarregar(blob, nome);
      setGravacao({ estado: 'feito', blob, nome, titulo, ficheiro: cena.ficheiro });
    } catch (e) {
      setGravacao(e instanceof GravacaoCancelada
        ? { estado: 'parado' }
        : { estado: 'erro', mensagem: e?.message || 'Não foi possível gravar o vídeo.' });
    } finally {
      controlo.current = null;
      acertarSom();
    }
  }

  async function onFotografar() {
    if (!canvas.current || aGravar) return;
    try {
      const blob = await fotografar({ get: canvas.current, relogio, video: videoFundo, config: cena, t: relogio.current.t });
      descarregar(blob, nomeDoFicheiro(cena.titulo.trim() || sugestaoTitulo.replace('Vídeo', 'Imagem'), 'png'));
    } catch (e) {
      setGravacao({ estado: 'erro', mensagem: e?.message || 'Não foi possível guardar a imagem.' });
    }
  }

  async function onGuardar() {
    const g = gravacao;
    setGravacao({ ...g, aGuardar: 0, erroGuardar: null });
    let enviado = null;
    try {
      const ficheiro = new File([g.blob], g.nome, { type: g.blob.type });
      enviado = await enviarFicheiro(ficheiro, { onProgresso: v => setGravacao(x => ({ ...x, aGuardar: v })), texto: textoFicheiro });
      const { error } = await createSupabaseBrowser().from('media_items').insert({
        titulo: g.titulo,
        tipo: g.ficheiro === 'gif' ? 'gif_gerado' : 'video_gerado',
        url: enviado.url,
        id_autor: p.utilizador.id,
        status: 'pessoal',
      });
      if (error) throw new Error(error.message);
      setGravacao(x => ({ ...x, aGuardar: null, guardado: true }));
    } catch (e) {
      if (enviado) apagarFicheiro(enviado.url).catch(() => {});
      setGravacao(x => ({ ...x, aGuardar: null, erroGuardar: e?.message || 'Não foi possível guardar.' }));
    }
  }

  /* ─── Guardar e abrir a cena (um ficheiro .json no computador) ── */
  function guardarCena() {
    const blob = new Blob([JSON.stringify(cena, null, 1)], { type: 'application/json' });
    descarregar(blob, nomeDoFicheiro(cena.titulo.trim() || sugestaoTitulo.replace('Vídeo', 'Cena'), 'json'));
  }
  async function abrirCena(ficheiro) {
    if (!ficheiro) return;
    const lida = normalizarCena(await ficheiro.text().then(JSON.parse).catch(() => null));
    if (!lida) {
      setAviso('Este ficheiro não é uma cena do criador de vídeo.');
      return;
    }
    const faltam = lida.objetos.filter(o => o.fonte?.origem === 'local' && !locais[o.fonte.chave]).map(o => o.fonte.chave);
    setAviso(faltam.length ? `Esta cena usa ficheiros do teu computador. Escolhe outra vez: ${[...new Set(faltam)].join(', ')}.` : null);
    mudar(lida);
    setSelecao(lida.objetos[0]?.id ?? 'camara');
  }

  /* ─── Assistente: aplica a cena nova e guarda a que estava ───── */
  const [anterior, setAnterior] = useState(null);
  function aplicarAssistente(nova) {
    setAnterior(cena);
    mudar(nova);
    if (!itemDaCena(nova, selecao)) setSelecao(nova.objetos[0]?.id ?? 'camara');
    relogio.current.t = 0;
    tocar(true);
  }
  function desfazerAssistente() {
    if (anterior) mudar(anterior);
    setAnterior(null);
  }

  /* ─── Atalhos do editor ────────────────────────────────────── */
  const teclas = useRef(null);
  useEffect(() => {
    teclas.current = e => {
      if (e.defaultPrevented || e.isComposing || ajudaAtalhos.current?.open) return;
      if (e.target !== document.body && !editor.current?.contains(e.target)) return;
      const comando = e.ctrlKey || e.metaKey;
      const tecla = e.key.toLowerCase();
      const aEscrever = e.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"]');
      if (aEscrever && !(comando && tecla === 's')) return;
      const ferramenta = !comando && !e.altKey ? FERRAMENTAS.find(f => f.tecla === tecla) : null;
      if (gesto) {
        const setas = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
        if (e.key === 'Escape') acabarGesto(false);
        else if (e.key === 'Enter') acabarGesto(true);
        else if (!comando && !e.altKey && ['x', 'y', 'z'].includes(tecla) && gesto.modo !== 'tamanho' && (gesto.tipo === 'objeto' || tecla !== 'z')) {
          setGesto(atual => atual && ({ ...atual, eixo: atual.eixo === tecla ? null : tecla }));
        } else if (setas[e.key]) {
          const [dx, dy] = setas[e.key].map(n => n * (e.shiftKey ? 0.25 : 1));
          setGesto(atual => atual && ({
            ...atual, dx: atual.dx + dx, dy: atual.dy + dy,
            posicao: atual.posicao && { x: atual.posicao.x - dx, y: atual.posicao.y - dy },
          }));
        } else return;
      } else if (!comando && !e.altKey && tecla === '?') ajudaAtalhos.current?.showModal();
      else if (aGravar || e.altKey) return;
      else if (ferramenta && !e.repeat && item) iniciarGesto(ferramenta.valor);
      else if (comando && tecla === 's') { if (!e.repeat) guardarCena(); }
      else if (comando && tecla === 'z' && !e.shiftKey) anular();
      else if (comando && (tecla === 'y' || (tecla === 'z' && e.shiftKey))) refazer();
      else if (!cena.estudio && tecla === 'd' && (comando || e.shiftKey)) { if (!e.repeat) duplicar(); }
      else if (!comando && tecla === 'i' && item) {
        if (!e.repeat) {
          const t = parar();
          mudar(c => marcarPontoNaCena(c, selecao, t));
        }
      }
      else if (!comando && e.key === ' ' && !e.target.closest?.('button, summary, a, [role="slider"]')) { if (!e.repeat) tocar(!aTocar); }
      else if (!cena.estudio && !comando && ['delete', 'backspace', 'x'].includes(tecla)) { if (!e.repeat) tirar(); }
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
  });
  useEffect(() => {
    const ouvir = e => teclas.current?.(e);
    window.addEventListener('keydown', ouvir, true);
    return () => window.removeEventListener('keydown', ouvir, true);
  }, []);

  const saida = tamanhoDeSaida(cena.formato, cena.ficheiro, cena.resolucao);
  const temTrabalhos = p.itens.some(i => i.id === 'meus_trabalhos');
  const opcoesModelos = (biblioteca ?? []).map(m => ({ valor: m.id, rotulo: m.nome, ids: m.ids }));
  const painelItem = item && (
    <PainelItem
      key={selecao}
      item={item}
      nome={selecao === 'camara' ? 'Câmara' : nomeDe(item)}
      modelos={opcoesModelos}
      clipes={clipesDe(item)}
      duracao={cena.duracao}
      instante={instante}
      aTocar={aTocar}
      onInstante={parar}
      chao={{ tipo: cena.ambiente.chao, altura: cena.ambiente.alturaChao }}
      onMudar={mudarEste}
      onDuplicar={duplicar}
      onTirar={tirar}
      desativado={aGravar}
    />
  );

  return (
    <Pagina largura="max-w-[96rem]">
      <div ref={editor} onPointerMoveCapture={e => { ponteiro.current = { x: e.clientX, y: e.clientY }; }}>
      <Cabecalho titulo="Criador de vídeo" descricao="Junta modelos 3D, textos e formas, dá-lhes movimento, mexe a câmara e grava o vídeo.">
        <button type="button" className="botao size-9 px-0 font-semibold" aria-label="Atalhos do criador" title="Atalhos do criador (?)"
          onClick={() => ajudaAtalhos.current?.showModal()}>?</button>
        <button type="button" className="botao h-9 px-3 text-[13px] disabled:opacity-40" onClick={anular} disabled={!podeAnular || aGravar} title="Ctrl + Z">Anular</button>
        <button type="button" className="botao h-9 px-3 text-[13px] disabled:opacity-40" onClick={refazer} disabled={!podeRefazer || aGravar} title="Ctrl + Y">Refazer</button>
        <button type="button" className="botao h-9 px-3 text-[13px]" onClick={guardarCena} disabled={aGravar} title="Guarda a cena num ficheiro, para continuares depois">Guardar cena</button>
        <label className="botao h-9 cursor-pointer px-3 text-[13px] focus-within:outline-2 focus-within:outline-acao">
          Abrir cena
          <input type="file" accept=".json,application/json" className="sr-only" disabled={aGravar}
            onChange={e => { abrirCena(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </Cabecalho>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        {/* Pré-visualização, linha do tempo e gravação */}
        <div ref={caixa} className="min-w-0">
          <div className="space-y-3">
            <div
              className={`relative mx-auto overflow-hidden rounded-xl border border-linha bg-mosaico ${aGravar ? '' : 'cursor-grab active:cursor-grabbing'}`}
              style={{ width: previa.largura, height: previa.altura, touchAction: 'none' }}
              tabIndex={0}
              role="region"
              aria-label="Pré-visualização 3D"
              aria-keyshortcuts="G R S I"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {previa.largura > 0 && (cena.estudio ? (
                modeloDoEstudio && (
                  <PalcoPronto estudio={cena.estudio} modelo={modeloDoEstudio} formato={cena.formato} duracao={cena.duracao} relogio={relogio}
                    textosPost={textosPost} som={musica?.forca} onCriada={onCriada} onPronto={onPronto} onErro={onErro} />
                )
              ) : (
                <Cena cena={cena} fundo={fundo} modelos={modelos} som={musica?.forca ?? null} relogio={relogio} selecao={selecao}
                  onAgarrar={onAgarrar} onCriada={onCriada} onPronto={onPronto} onErro={onErro} />
              ))}
              {(aCarregar || comErro.length > 0 || !objetosVisiveis.length) && !aGravar && (
                <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[90%] rounded-lg bg-black/60 px-3 py-2 text-center text-sm text-white">
                  {aCarregar ? 'A carregar os modelos 3D…'
                    : comErro.length ? `Não foi possível abrir: ${comErro.map(nomeDe).join(', ')}.`
                      : comAssistente
                        ? 'A cena está vazia. Junta um modelo, um texto ou uma forma, ou escreve ao assistente o vídeo que imaginas.'
                        : 'A cena está vazia. Junta um modelo, um texto ou uma forma.'}
                </p>
              )}
              {aGravar && (
                <div className="absolute inset-0 grid place-items-center bg-black/30">
                  <p className="rounded-lg bg-black/70 px-3 py-2 text-sm font-medium text-white" aria-live="polite">
                    A gravar… {Math.round(gravacao.progresso * 100)}%
                  </p>
                </div>
              )}
            </div>

            {cena.estudio ? (
              <p className="text-xs text-cinza">Os losangos ajustam o instante de cada ponto. As pontas da barra ajustam a duração do movimento.</p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="w-64 max-w-full"><Opcoes rotulo="O que fazer ao arrastar um objeto" valor={ferramenta} opcoes={FERRAMENTAS} onChange={setFerramenta} desativado={aGravar} /></div>
                <p className="text-xs text-cinza">Arrasta um objeto para o mudar; arrasta o fundo para dar a volta com a câmara.</p>
              </div>
            )}

            <LinhaDoTempo
              cena={cena}
              objetos={objetosVisiveis}
              nomes={Object.fromEntries(objetosVisiveis.map(o => [o.id, nomeDe(o)]))}
              selecao={selecao}
              onSelecionar={selecionar}
              relogio={relogio}
              aTocar={aTocar}
              onTocar={tocar}
              instante={instante}
              onIr={ir}
              onMudar={mudar}
              onDuracao={mudarDuracao}
              desativado={aGravar}
            />

            {/* Gravar */}
            <div className="rounded-xl border border-linha bg-superficie p-4">
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-sm text-tinta-2">
                  {cena.ficheiro.toUpperCase()} · {saida.largura} × {saida.altura} · {cena.duracao.toLocaleString('pt-PT')} s
                  {cena.ficheiro !== 'gif' && ` · ${cena.fps} imagens/s`}{musica && cena.ficheiro !== 'gif' && ' · com música'}
                </p>
                {aGravar ? (
                  <button type="button" className="botao h-9 text-[13.5px]" onClick={() => controlo.current?.abort()}>Cancelar</button>
                ) : (
                  <>
                    <button type="button" className="botao disabled:opacity-50" onClick={onFotografar} disabled={aCarregar} title="Guarda a imagem deste instante (PNG)">Só uma imagem</button>
                    <button type="button" className="botao-acao disabled:opacity-50" onClick={onGravar} disabled={aCarregar || aguardaSom || !objetosVisiveis.length}>Gravar e descarregar</button>
                  </>
                )}
              </div>
              {aGravar && (
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-mosaico" role="progressbar"
                  aria-label="Progresso da gravação" aria-valuenow={Math.round(gravacao.progresso * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-acao transition-[width]" style={{ width: `${Math.round(gravacao.progresso * 100)}%` }} />
                </div>
              )}

              <div aria-live="polite">
                {gravacao.estado === 'erro' && <p className="mt-3 text-sm text-ecgm-r">{gravacao.mensagem}</p>}
                {gravacao.estado === 'feito' && (
                  <div className="mt-3 border-t border-linha pt-3 text-sm">
                    <p className="text-tinta-2">Descarregado: <span className="font-medium text-tinta">{gravacao.nome}</span></p>
                    {gravacao.guardado ? (
                      <p className="mt-2 text-tinta-2">
                        Guardado como pessoal{temTrabalhos && <> em <Link href="/painel/trabalhos" className="font-medium text-acao underline">{osMeus(p.termos.trabalho)}</Link></>}.
                      </p>
                    ) : (
                      <button type="button" className="botao mt-2 h-9 text-[13.5px] disabled:opacity-50" onClick={onGuardar} disabled={gravacao.aGuardar != null}>
                        {gravacao.aGuardar != null ? `A guardar… ${Math.round(gravacao.aGuardar * 100)}%` : `Guardar também em ${osMeus(p.termos.trabalho)}`}
                      </button>
                    )}
                    {gravacao.erroGuardar && <p className="mt-2 text-ecgm-r">{gravacao.erroGuardar}</p>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Campos */}
        <aside aria-label="Definições do criador" tabIndex={0}
          className="max-h-[70dvh] min-w-0 space-y-4 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)]">
          {aviso && (
            <p role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-ecgm-r/40 bg-superficie p-3 text-sm text-tinta-2">
              {aviso}
              <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="text-cinza hover:text-tinta">×</button>
            </p>
          )}

          <Assistente
            titulo={p.entidade?.nome}
            cena={cena}
            biblioteca={biblioteca ?? []}
            onCena={aplicarAssistente}
            podeDesfazer={Boolean(anterior)}
            onDesfazer={desfazerAssistente}
            onDisponivel={setComAssistente}
            desativado={aGravar}
          />

          <Opcoes rotulo="Partes do criador" valor={separador} opcoes={SEPARADORES} onChange={escolherSeparador} />

          {cena.estudio?.id === 'post' && (separador === 'objetos' || separador === 'cenario') && (
            <CamposPost valores={cena.estudio} originais={textosPost} onMudar={mudarPost} desativado={aGravar} />
          )}

          {cena.estudio && (separador === 'objetos' || separador === 'camara') && (
            <MovimentoEstudio estudio={cena.estudio.id} estilo={cena.estudio.estilo} onMudar={mudarEstilo} desativado={aGravar}
              tipoSelecionado={selecao === 'camara' ? 'camara' : 'objeto'}
              onTipo={tipo => selecionar(tipo === 'camara' ? 'camara' : principal?.id)}
              relogio={relogio} duracao={cena.duracao} onIr={ir} />
          )}

          {separador === 'objetos' && (
            <>
              <Seccao titulo="Cenas prontas">
                <Fichas rotulo="Cenas prontas" opcoes={CENAS_PRONTAS} valor={cena.estudio?.id ?? null} desativado={aGravar || aCarregar}
                  onChange={v => {
                    if (v === cena.estudio?.id) return;
                    const nova = comCenaPronta(cena, v, { selecao, biblioteca: biblioteca ?? [], som: musica?.forca });
                    if (nova === cena) {
                      setAviso('Junta primeiro um modelo 3D: as cenas prontas são feitas à volta dele.');
                      return;
                    }
                    mudar(nova);
                    setSelecao(nova.objetos[0]?.id ?? 'camara');
                    relogio.current.t = 0;
                    tocar(true);
                  }} />
                <p className="text-xs text-cinza">O estúdio usa o modelo escolhido e adapta os teus movimentos. Os outros objetos ficam disponíveis em «Voltar à cena livre».</p>
                {luz && (
                  <fieldset className="space-y-2" disabled={aGravar}>
                    <legend className="text-sm font-medium">Luz</legend>
                    {ANGULOS_DA_LUZ.map(({ campo, rotulo }) => {
                      const { min, max } = LIMITES_LUZ_ESTUDIO[campo];
                      return <Deslizador key={campo} rotulo={rotulo} valor={luz[campo]} uso={[min, max]} passo={1} unidade="°"
                        desativado={aGravar} onChange={valor => mudarEstudio({ luz: { ...luz, [campo]: valor } }, `estudio-luz-${campo}`)} />;
                    })}
                    <button type="button" className="botao h-8 px-3 text-xs" disabled={aGravar || !cena.estudio.luz}
                      onClick={() => mudarEstudio({ luz: undefined })}>Repor</button>
                  </fieldset>
                )}
                {cena.estudio && (
                  <button type="button" className="botao h-8 px-3 text-xs" onClick={() => mudar(semCenaPronta(cena))} disabled={aGravar}>
                    Voltar à cena livre
                  </button>
                )}
              </Seccao>

              {cena.estudio && (
                <Seccao titulo="Estilo do vídeo">
                  <EstiloVideo estilo={cena.estudio.estilo} onMudar={mudarEstilo} desativado={aGravar} />
                </Seccao>
              )}

              {cena.estudio && principal && (
                <Seccao titulo="Neste estúdio">
                  <label className="block space-y-1 text-[13px] text-tinta-2">
                    <span>Modelo</span>
                    <select className={`${inputCls} h-9 py-1`} disabled={aGravar}
                      value={(biblioteca ?? []).find(m => principal.fonte?.origem === 'biblioteca' && m.ids.includes(principal.fonte.id))?.id ?? ''}
                      onChange={e => {
                        const m = (biblioteca ?? []).find(x => x.id === Number(e.target.value));
                        if (m) mudar(c => mudarItem(c, principal.id, o => ({ ...o, fonte: { origem: 'biblioteca', id: m.id }, nome: m.nome })));
                      }}>
                      {principal.fonte?.origem !== 'biblioteca' && <option value="">{principal.nome || 'Do computador'}</option>}
                      {(biblioteca ?? []).map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                    </select>
                  </label>
                  <label className="botao h-8 w-fit cursor-pointer px-3 text-xs focus-within:outline-2 focus-within:outline-acao" title="Um modelo 3D .glb do teu computador">
                    Usar um ficheiro .glb
                    <input type="file" accept=".glb,model/gltf-binary" className="sr-only" disabled={aGravar}
                      onChange={e => { juntarDoComputador(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  {cena.estudio.id === 'cor' && (
                    <div role="group" aria-label="Cor do papel" className="flex flex-wrap gap-2">
                      {Object.entries(CORES_DO_PAPEL).map(([nome, hex]) => (
                        <button key={nome} type="button" title={nome} aria-label={nome} aria-pressed={cena.estudio.cor === nome} disabled={aGravar}
                          onClick={() => mudarEstudio({ cor: nome })}
                          className={`h-8 w-8 rounded-full border-2 transition ${cena.estudio.cor === nome ? 'border-acao' : 'border-linha'}`}
                          style={{ background: hex }} />
                      ))}
                    </div>
                  )}
                </Seccao>
              )}

              {!cena.estudio && (
              <Seccao titulo={`Na cena (${cena.objetos.length} de ${LIMITES.objetos})`}>
                {cena.objetos.length > 0 && (
                  <ul className="max-h-44 space-y-0.5 overflow-y-auto">
                    {cena.objetos.map(o => (
                      <li key={o.id}>
                        <button type="button" onClick={() => selecionar(o.id)} aria-pressed={o.id === selecao}
                          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition
                            ${o.id === selecao ? 'bg-acao/15 font-medium text-acao' : 'text-tinta-2 hover:bg-mosaico'}`}>
                          <span aria-hidden className="w-5 shrink-0 text-center text-[10px] font-bold opacity-70">{{ modelo: '3D', texto: 'T', forma: '◆' }[o.tipo]}</span>
                          <span className="truncate">{nomeDe(o)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {[['+ Modelo', () => setEscolha(e => (e === null ? '' : null)), !biblioteca?.length], ['+ Texto', () => juntar({ tipo: 'texto', y: cena.objetos.length ? 3.4 : 0 })],
                    ['+ Forma', () => juntar({ tipo: 'forma', escala: 0.4, x: cena.objetos.length ? -3 : 0 })]].map(([rotulo, f, nao]) => (
                      <button key={rotulo} type="button" className="botao h-8 px-3 text-xs disabled:opacity-40" onClick={f}
                        disabled={aGravar || nao || cena.objetos.length >= LIMITES.objetos}>{rotulo}</button>
                  ))}
                  <label className="botao h-8 cursor-pointer px-3 text-xs focus-within:outline-2 focus-within:outline-acao" title="Um modelo 3D .glb do teu computador">
                    + Ficheiro .glb
                    <input type="file" accept=".glb,model/gltf-binary" className="sr-only" disabled={aGravar || cena.objetos.length >= LIMITES.objetos}
                      onChange={e => { juntarDoComputador(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                </div>
                {escolha !== null && biblioteca?.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-linha p-2">
                    <div className="flex items-center gap-2">
                      <input type="search" autoFocus value={escolha} placeholder="Procurar um modelo" aria-label="Procurar um modelo"
                        className={`${inputCls} h-8 py-1`}
                        onChange={e => setEscolha(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Escape') setEscolha(null); }} />
                      <button type="button" onClick={() => setEscolha(null)} className="shrink-0 text-xs text-cinza hover:text-tinta">Fechar</button>
                    </div>
                    <ul className="max-h-52 space-y-0.5 overflow-y-auto" aria-label="Modelos da biblioteca">
                      {procurarModelos(biblioteca, escolha).map(m => (
                        <li key={m.id}>
                          <button type="button" onClick={() => juntarModelo(m)} disabled={aGravar || cena.objetos.length >= LIMITES.objetos}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-tinta-2 transition hover:bg-mosaico disabled:opacity-40">
                            <span aria-hidden className="w-5 shrink-0 text-center text-[10px] font-bold opacity-70">3D</span>
                            <span className="truncate">{m.nome}</span>
                          </button>
                        </li>
                      ))}
                      {procurarModelos(biblioteca, escolha).length === 0 && (
                        <li className="px-2.5 py-1.5 text-xs text-cinza">Nenhum modelo com esse nome.</li>
                      )}
                    </ul>
                  </div>
                )}
              </Seccao>
              )}
              {!cena.estudio && selecao !== 'camara' && painelItem}
            </>
          )}
          {(separador === 'camara' || separador === 'cenario') && cena.estudio && (
            <Seccao titulo={separador === 'camara' ? 'Câmara do estúdio' : 'Cenário do estúdio'}>
              <EstiloVideo estilo={cena.estudio.estilo} onMudar={mudarEstilo} desativado={aGravar} parte={separador} />
              <button type="button" className="botao h-8 px-3 text-xs" onClick={() => mudar(semCenaPronta(cena))} disabled={aGravar}>Voltar à cena livre</button>
            </Seccao>
          )}
          {separador === 'camara' && !cena.estudio && painelItem}
          {separador === 'cenario' && !cena.estudio && (
            <PainelCenario cena={cena} onMudar={mudar} tipoFundo={tipoFundo} onTipoFundo={setTipoFundo} media={mediaAtiva} onFicheiroFundo={escolherFundo} desativado={aGravar} />
          )}
          {separador === 'video' && (
            <PainelVideo cena={cena} onMudar={mudar} onDuracao={mudarDuracao} saida={saida} sugestaoTitulo={sugestaoTitulo}
              som={som} onFicheiroSom={escolherSom} onOuvir={() => tocar(true, true)} aPreparar={aPreparar}
              aAbrirSom={aAbrirSom} erroSom={erroSom ?? erroMusica} desativado={aGravar} />
          )}
        </aside>
      </div>
      <AjudaAtalhos ref={ajudaAtalhos} />
      {gesto && (
        <div className="fixed inset-0 z-[45] cursor-move touch-none"
          onPointerMove={moverGesto} onPointerDown={e => {
            e.preventDefault();
            if (e.button === 0 || e.button === 2) acabarGesto(e.button === 0);
          }} onContextMenu={e => e.preventDefault()}>
          <p role="status" className="pointer-events-none absolute inset-x-0 bottom-5 mx-auto w-fit max-w-[90%] rounded-lg bg-tinta px-4 py-2 text-sm text-papel shadow">
            {FERRAMENTAS.find(f => f.valor === gesto.modo)?.rotulo}{gesto.eixo ? ` em ${gesto.eixo.toUpperCase()}` : ''} · Enter confirma · Esc cancela
          </p>
        </div>
      )}
      </div>
    </Pagina>
  );
}
