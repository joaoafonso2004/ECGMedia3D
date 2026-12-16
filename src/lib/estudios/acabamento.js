import * as THREE from 'three';
import { CORES, ESTILO_BASE, FUNDOS, TRANSICOES, deslocamentoCamara, normalizarEstilo, visibilidadeTexto } from './estilos';

/** O texto e as transições são compostos uma vez, depois de juntar os subquadros. */
export const codigoAcabamento = `
uniform sampler2D faixa;
uniform float pesoCor, textoVisivel, cortina;
uniform int tratamento, transicao;

vec3 acabamento(vec3 cor, vec2 uv) {
  float luma = dot(cor, vec3(0.2126, 0.7152, 0.0722));
  vec3 nova = cor;
  if (tratamento == 1) {
    nova = (cor - 0.5) * 1.13 + 0.5 + mix(vec3(-0.06,0.038,0.065),vec3(0.07,0.02,-0.05),luma);
    nova *= 1.0 - 0.23 * smoothstep(0.2,0.75,length(uv-0.5));
  } else if (tratamento == 2) {
    nova = cor * vec3(1.08,1.0,0.87) + vec3(0.03,0.012,0.0);
  } else if (tratamento == 3) {
    nova = cor * vec3(0.89,1.01,1.075) + vec3(0.0,0.008,0.022);
  } else if (tratamento == 4) {
    nova = vec3(luma);
  }
  cor = clamp(mix(cor, nova, pesoCor), 0.0, 1.0);
  if (textoVisivel > 0.0) {
    vec2 st = vec2(uv.x, uv.y * 3.0 + 0.12 * (1.0 - textoVisivel));
    if (st.y < 1.0) {
      vec4 texto = texture2D(faixa, st);
      cor = mix(cor, texto.rgb, texto.a * textoVisivel);
    }
  }
  if (transicao == 3) {
    float borda = abs(uv.y - 0.5) * 2.0;
    return cor * smoothstep(borda, borda + 0.008, cortina * 1.008);
  }
  return mix(vec3(transicao == 2 ? 1.0 : 0.0), cor, cortina);
}
`;

/** Só é preciso redesenhar as letras quando se edita o texto ou muda a resolução. */
function desenharFaixa(tela, e, largura, altura) {
  tela.width = largura;
  tela.height = Math.ceil(altura / 3);
  const ctx = tela.getContext('2d');
  const titulo = e.titulo.trim(), autor = e.autor.trim();
  const unidade = Math.min(altura, largura) * e.tamanho / 100;
  const margem = largura * 0.055;
  const alinhamento = { esquerda: 'left', centro: 'center', direita: 'right' }[e.posicao];
  const x = e.posicao === 'centro' ? largura / 2 : e.posicao === 'esquerda' ? margem : largura - margem;
  const base = tela.height - altura * 0.062;
  const fundo = ctx.createLinearGradient(0, 0, 0, tela.height);
  const texto = new THREE.Color(e.corTexto);
  const claro = texto.r * 0.2126 + texto.g * 0.7152 + texto.b * 0.0722 > 0.18;
  const rgb = claro ? '5,9,15' : '255,255,255';
  fundo.addColorStop(0, `rgba(${rgb},0)`);
  fundo.addColorStop(0.77, `rgba(${rgb},0.74)`);
  fundo.addColorStop(1, `rgba(${rgb},0.87)`);
  ctx.fillStyle = fundo;
  ctx.fillRect(0, 0, largura, tela.height);
  ctx.textAlign = alinhamento;
  const limite = largura - 2 * margem;
  function escrever(texto, y, tamanho, peso) {
    ctx.font = `${peso} ${tamanho}px "Segoe UI", Arial, sans-serif`;
    const escala = Math.min(1, limite / Math.max(1, ctx.measureText(texto).width));
    ctx.font = `${peso} ${tamanho * escala}px "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = e.corTexto;
    ctx.fillText(texto, x, y);
  }
  const linha = base - (titulo && autor ? unidade * 0.054 : 0);
  escrever(titulo || autor, linha, unidade * 0.062, 700);
  if (titulo && autor) escrever(autor, base, unidade * 0.033, 500);
  const traco = unidade * 0.09;
  const deslocar = e.posicao === 'centro' ? traco / 2 : e.posicao === 'direita' ? traco : 0;
  ctx.fillStyle = e.tom;
  ctx.fillRect(x - deslocar, linha - unidade * 0.077, traco, Math.max(2, unidade * 0.006));
}

export function criarAcabamento(desfoque, final) {
  const fundo = desfoque.uniforms, fim = final.uniforms;
  const tela = document.createElement('canvas');
  let faixa;
  fundo.exposicao.value = fim.toneMappingExposure.value;
  let e = ESTILO_BASE, refazer = true;
  const eixo = new THREE.Vector3(), inversa = new THREE.Quaternion();
  return {
    mudar(estilo) {
      e = normalizarEstilo(estilo) ?? ESTILO_BASE;
      fundo.fundo.value = FUNDOS.findIndex(o => o.valor === e.fundo);
      fundo.tom.value.set(e.tom);
      fundo.intensidade.value = fim.pesoCor.value = e.intensidade / 100;
      fim.tratamento.value = CORES.findIndex(o => o.valor === e.cor);
      fim.transicao.value = TRANSICOES.findIndex(o => o.valor === e.transicao);
      refazer = true;
      return e.animacao;
    },
    preparar(camera, { ctrl, m }, centro, t, tempoCamara) {
      if (e.movimento !== 'original') {
        const [x, z] = deslocamentoCamara(e, tempoCamara);
        const d = camera.position.distanceTo(centro);
        camera.translateX(x * d * camera.aspect * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
        camera.translateZ(z * d);
      }
      if (e.fundo === 'original') return;
      fundo.ritmo.value = t * Math.PI * 2 * e.velocidade / 100;
      // Projeção da caixa do modelo no eixo da câmara. O efeito começa atrás da face mais distante.
      camera.getWorldDirection(eixo).applyQuaternion(inversa.copy(ctrl.quaternion).invert());
      fundo.margem.value = 0.5 * (Math.abs(eixo.x) * m.largura + Math.abs(eixo.y) * m.altura + Math.abs(eixo.z) * m.fundo)
        * (ctrl.scale.x / m.escalaInicial);
    },
    terminar(t, largura, altura) {
      const v = Math.max(0, Math.min(1, Math.min(t, 1 - t) * 100 / e.duracao));
      fim.cortina.value = e.transicao === 'nenhuma' ? 1 : v * v * (3 - 2 * v);
      fim.textoVisivel.value = (e.titulo.trim() || e.autor.trim()) ? visibilidadeTexto(e.legenda, t) : 0;
      if (fim.textoVisivel.value > 0 && (refazer || tela.width !== largura || tela.height !== Math.ceil(altura / 3))) {
        if (tela.width !== largura || tela.height !== Math.ceil(altura / 3)) {
          faixa?.dispose();
          faixa = null;
        }
        desenharFaixa(tela, e, largura, altura);
        if (!faixa) {
          faixa = new THREE.CanvasTexture(tela);
          faixa.generateMipmaps = false;
          faixa.minFilter = THREE.LinearFilter;
          fim.faixa.value = faixa;
        }
        faixa.needsUpdate = true;
        refazer = false;
      }
    },
    dispose() { faixa?.dispose(); },
  };
}
