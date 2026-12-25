'use client';

/**
 * Visualizador de um modelo 3D (GLB) com controlos: arrastar roda o modelo,
 * a roda do rato ou a pinça fazem zoom, duplo clique/toque repõe a vista.
 *
 * Usado na página do projeto e no ecrã inteiro das galerias. Tem o seu próprio
 * canvas, por isso só se usa em páginas sem os cartões de hover (que partilham
 * o canvas global).
 *
 * Se o ficheiro trouxer animações, a pessoa escolhe qual toca (começa na primeira).
 * Com `cenario` (o id de um de lib/cenarios.js), o modelo fica num pedestal com fundo de cor.
 *
 * Se o aparelho não acompanhar, baixa sozinho os píxeis desenhados (QualidadeAutomatica.jsx).
 * Em telemóveis com poupança de dados ou pouca memória, o modelo só é
 * carregado quando se toca em "Carregar modelo 3D".
 *
 * Só de cliente (importar com next/dynamic e ssr: false). Para mudar de
 * modelo, dar-lhe outra `key`, para o estado (progresso, vista) recomeçar.
 */

import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { useFormatter, useTranslations } from 'next-intl';
import { formatarTamanho } from '@/lib/media';
import { cenarioDe } from '@/lib/cenarios';
import { deveEsperar } from '@/lib/qualidadeAutomatica';
import { AjustarCamara, FOV, Modelo, POSICAO_INICIAL } from './CenaModelo';
import { IconeCubo, IconeEcraInteiro, IconeSairEcraInteiro } from './Icones';
import LuzEstudio from './LuzEstudio';
import { MedirQualidade, useQualidade } from './QualidadeAutomatica';

const CHAVE_DICA = 'ecgm-dica-3d-vista';
const PARADO = -1;

/* ─── Erros a carregar o GLB ───────────────────────────────────── */
class LimiteErro extends Component {
  constructor(props) {
    super(props);
    this.state = { erro: null };
  }
  static getDerivedStateFromError(erro) {
    return { erro };
  }
  render() {
    return this.state.erro ? this.props.alternativa : this.props.children;
  }
}

/* ─── Enquanto o ficheiro carrega ──────────────────────────────────
   Sem percentagem: o gestor de carregamento do three.js conta ficheiros,
   não bytes, e um GLB é um só ficheiro (ficaria em 0% até ao fim). */
function Progresso({ escuro }) {
  const t = useTranslations('site.visualizador');
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <div className="w-56 text-center" role="status">
        <p className={`text-sm font-medium ${escuro ? 'text-white' : 'text-tinta'}`}>{t('aCarregar')}</p>
        <div className={`mt-2.5 h-1.5 animate-pulse rounded-full ${escuro ? 'bg-white/30' : 'bg-tinta/15'}`} />
      </div>
    </div>
  );
}

function Botao({ onClick, ativo, children, rotulo, escuro }) {
  const cores = escuro
    ? (ativo ? 'border-white bg-white text-[#0b0904]' : 'border-white/20 bg-white/10 text-white hover:border-white/50')
    : (ativo ? 'border-tinta bg-tinta text-papel' : 'border-linha-2 bg-superficie text-tinta hover:border-tinta');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      aria-label={rotulo}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${cores}`}
    >
      {children}
    </button>
  );
}

/* ─── Componente principal ────────────────────────────────────── */
export default function VisualizadorModelo({ url, imagem = null, titulo = null, escuro = false, cenario: idCenario = null, className = '' }) {
  const t = useTranslations('site.visualizador');
  const nomeTipo = useTranslations('comum.tipos');
  const formato = useFormatter();
  const cenario = cenarioDe(idCenario);
  const caixaRef = useRef(null);
  const controlosRef = useRef(null);

  const [pedido, setPedido] = useState(() => !deveEsperar());
  const [tamanho, setTamanho] = useState(null);
  const [pronto, setPronto] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [rodar, setRodar] = useState(true);
  const [animacoes, setAnimacoes] = useState([]); // os nomes que vêm no ficheiro
  const [animacao, setAnimacao] = useState(0);
  const [ecraInteiro, setEcraInteiro] = useState(false);
  const [pseudoEcra, setPseudoEcra] = useState(false); // iPhone: sem Fullscreen API para elementos
  const [toque] = useState(() => window.matchMedia('(hover: none)').matches);
  const [dpr, descer] = useQualidade(toque ? 1.5 : 2);
  /* Dica dos gestos: só na primeira visita (componente só de cliente: pode ler o localStorage já) */
  const [dica, setDica] = useState(() => {
    try { return !localStorage.getItem(CHAVE_DICA); } catch { return true; }
  });

  const marcarPronto = useCallback(nomes => { setAnimacoes(nomes); setPronto(true); }, []);

  function esconderDica() {
    if (!dica) return;
    setDica(false);
    try { localStorage.setItem(CHAVE_DICA, '1'); } catch {}
  }

  /* Tamanho do ficheiro para o botão "Carregar modelo 3D" (se o servidor o disser) */
  useEffect(() => {
    if (pedido || !url) return;
    let ativo = true;
    fetch(url, { method: 'HEAD' })
      .then(r => Number(r.headers.get('content-length')) || null)
      .then(n => { if (ativo) setTamanho(n); })
      .catch(() => {});
    return () => { ativo = false; };
  }, [pedido, url]);

  /* Ecrã inteiro */
  useEffect(() => {
    const mudou = () => setEcraInteiro(document.fullscreenElement === caixaRef.current);
    document.addEventListener('fullscreenchange', mudou);
    return () => document.removeEventListener('fullscreenchange', mudou);
  }, []);
  useEffect(() => {
    if (!pseudoEcra) return;
    const tecla = e => { if (e.key === 'Escape') { e.stopPropagation(); setPseudoEcra(false); } };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [pseudoEcra]);

  async function alternarEcra() {
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); return; }
    if (pseudoEcra) { setPseudoEcra(false); return; }
    const el = caixaRef.current;
    if (el?.requestFullscreen) {
      try { await el.requestFullscreen(); return; } catch { /* segue para a alternativa */ }
    }
    setPseudoEcra(true);
  }

  function zoom(fator) {
    const c = controlosRef.current;
    if (!c) return;
    const distancia = c.object.position.clone().sub(c.target).multiplyScalar(fator);
    c.object.position.copy(c.target).add(distancia);
    c.update();
  }
  function reporVista() {
    controlosRef.current?.reset();
    setRodar(true);
  }
  function tentarOutraVez() {
    useGLTF.clear(url);
    setPronto(false);
    setTentativa(n => n + 1);
  }

  const cheio = ecraInteiro || pseudoEcra;
  const fundo = escuro ? 'bg-white/[0.04]' : 'bg-mosaico';
  const textoFraco = escuro ? 'text-white/70' : 'text-tinta-2';

  /* Imagem do projeto, para quando o modelo não carrega (ou ainda não foi pedido) */
  const imagemFundo = imagem && (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imagem} alt="" className="absolute inset-0 size-full object-cover opacity-60" />
  );

  const falhou = (
    <div className="absolute inset-0 grid place-items-center p-6">
      {imagemFundo}
      <div className={`relative rounded-xl px-5 py-4 text-center ${escuro ? 'bg-black/60 text-white' : 'bg-superficie/95 text-tinta shadow-sm'}`}>
        <p className="text-sm font-medium">{t('falhou')}</p>
        <button type="button" onClick={tentarOutraVez} className="mt-2 text-sm font-medium text-acao underline-offset-4 hover:underline">
          {t('tentar')}
        </button>
      </div>
    </div>
  );

  return (
    <div
      ref={caixaRef}
      style={cenario ? { backgroundColor: cenario.fundo } : undefined}
      className={`overflow-hidden ${cheio ? `fixed inset-0 z-[200] ${escuro ? 'bg-[#0b0904]' : 'bg-papel'}` : `relative ${fundo} ${className}`}`}
    >
      {!pedido ? (
        /* Poupança de dados: só carrega quando a pessoa pede */
        <div className="absolute inset-0 grid place-items-center p-6">
          {imagemFundo}
          <button
            type="button"
            onClick={() => setPedido(true)}
            className="relative inline-flex h-11 items-center gap-2 rounded-lg bg-tinta px-5 text-sm font-medium text-papel shadow-sm"
          >
            <IconeCubo tamanho={16} />
            {tamanho ? t('carregarComTamanho', { tamanho: formatarTamanho(tamanho, formato) }) : t('carregar')}
          </button>
        </div>
      ) : (
        <LimiteErro key={`${url}-${tentativa}`} alternativa={falhou}>
          <Canvas
            shadows={cenario ? 'percentage' : false}
            dpr={dpr}
            camera={{ position: POSICAO_INICIAL, fov: FOV, near: 0.05, far: 100 }}
            gl={{ alpha: true, antialias: true }}
            onPointerDown={esconderDica}
            onDoubleClick={reporVista}
            aria-label={titulo ?? nomeTipo('modelo')}
            role="img"
          >
            <AjustarCamara />
            {pronto && <MedirQualidade onDescer={descer} />}
            {/* O fundo também vai na cena: os vidros mostram o que está por trás */}
            {cenario && <color attach="background" args={[cenario.fundo]} />}
            <LuzEstudio cenario={cenario} />
            <Suspense fallback={null}>
              <Modelo url={url} animacao={animacao} cenario={cenario} onPronto={marcarPronto} />
            </Suspense>
            <OrbitControls
              ref={controlosRef}
              makeDefault
              enableDamping
              enablePan={false}
              autoRotate={rodar && pronto}
              autoRotateSpeed={1.1}
              minDistance={1.6}
              maxDistance={9}
              maxPolarAngle={cenario ? 1.52 : Math.PI}
              onStart={() => setRodar(false)}
            />
          </Canvas>
          {!pronto && <Progresso escuro={escuro || cenario?.id === 'escuro'} />}
        </LimiteErro>
      )}

      {/* Dica dos gestos (primeira visita) */}
      {pedido && pronto && dica && (
        <p className={`pointer-events-none absolute left-3 top-3 rounded-full border px-3 py-1 text-xs
                       ${escuro ? 'border-white/15 bg-black/50 text-white/80' : 'border-linha-2 bg-superficie/90 text-tinta-2'}`}>
          {toque ? t('dicaToque') : t('dicaRato')}
        </p>
      )}

      {/* Ecrã inteiro: sempre visível (no telemóvel é o único controlo) */}
      {pedido && (
        <button
          type="button"
          onClick={alternarEcra}
          aria-label={cheio ? t('sairEcraInteiro') : t('ecraInteiro')}
          className={`absolute right-3 top-3 grid size-10 place-items-center rounded-lg border
                      ${escuro ? 'border-white/15 bg-black/50 text-white' : 'border-linha-2 bg-superficie/95 text-tinta hover:border-tinta'}`}
        >
          {cheio ? <IconeSairEcraInteiro tamanho={18} /> : <IconeEcraInteiro tamanho={18} />}
        </button>
      )}

      {/* Animações do ficheiro, também no telemóvel; se não couberem, a fila desliza */}
      {pedido && pronto && animacoes.length > 0 && (
        <div role="group" aria-label={t('animacoes')} className="absolute inset-x-3 bottom-3 flex gap-2 overflow-x-auto sm:bottom-14">
          {animacoes.map((nome, i) => (
            <Botao key={i} escuro={escuro} onClick={() => setAnimacao(i)} ativo={animacao === i}>{nome || t('animacao', { n: i + 1 })}</Botao>
          ))}
          <Botao escuro={escuro} onClick={() => setAnimacao(PARADO)} ativo={animacao === PARADO}>{t('parar')}</Botao>
        </div>
      )}

      {/* Controlos (computador) */}
      {pedido && pronto && (
        <div className="absolute inset-x-3 bottom-3 hidden flex-wrap items-center gap-2 sm:flex">
          <Botao escuro={escuro} onClick={() => setRodar(r => !r)} ativo={rodar} rotulo={t('rodarSozinho')}>{t('rodar')}</Botao>
          <Botao escuro={escuro} onClick={() => zoom(0.8)}>{t('aproximar')}</Botao>
          <Botao escuro={escuro} onClick={() => zoom(1.25)}>{t('afastar')}</Botao>
          <Botao escuro={escuro} onClick={reporVista}>{t('repor')}</Botao>
          {!cenario && <span className={`ml-auto hidden text-xs md:inline ${textoFraco}`}>{t('formato')}</span>}
        </div>
      )}
    </div>
  );
}
