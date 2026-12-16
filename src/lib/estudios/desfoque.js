import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { raioDesfoque } from './qualidade';
import { codigoFundo } from './fundos';

/** A profundidade vem do desenho da cena, antes da oclusão e sem os planos transparentes de contacto. */
export function criarDesfoque(camera, camara) {
  const passo = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, profundidade: { value: null },
      geometria: { value: null },
      fundo: { value: 0 }, tom: { value: new THREE.Color() }, intensidade: { value: 0 },
      ritmo: { value: 0 }, margem: { value: 0 }, exposicao: { value: 1 },
      foco: { value: 0 }, escala: { value: 0 }, amostras: { value: 0 }, pesoQuadro: { value: 1 },
      perto: { value: camera.near }, longe: { value: camera.far },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      #include <packing>
      uniform sampler2D tDiffuse, profundidade;
      uniform float foco, escala, perto, longe, pesoQuadro;
      uniform int amostras;
      varying vec2 vUv;
      ${codigoFundo}

      float raio(vec2 uv) {
        float z = -perspectiveDepthToViewZ(texture2D(profundidade, uv).x, perto, longe);
        return clamp(escala * (1.0 - foco / z), -24.0, 24.0);
      }

      void main() {
        vec2 pixel = 1.0 / vec2(textureSize(tDiffuse, 0));
        float centro = raio(vUv);
        vec3 cor = texture2D(tDiffuse, vUv).rgb;
        // Procura discos do primeiro plano que possam cobrir este ponto.
        float frente = max(-centro, 0.0);
        for (int i = 0; i < 8; ++i) {
          float a = float(i) * 0.78539816;
          float d = (i % 2 == 0 ? 1.5 : 4.0) * max(1.0, escala * 0.25);
          float r = -raio(vUv + vec2(cos(a), sin(a)) * d * pixel);
          if (r > d - 0.75) frente = max(frente, r);
        }
        float alcance = max(frente, abs(centro));
        if (alcance < 0.5) {
          gl_FragColor = vec4(comFundo(cor) * pesoQuadro, 1.0);
          return;
        }

        vec4 fundo = vec4(cor, 1.0), proximo = vec4(0.0);
        vec2 dir = vec2(1.0, 0.0);
        for (int i = 0; i < 48; ++i) {
          if (i >= amostras) break;
          float d = alcance * sqrt((float(i) + 0.5) / float(amostras));
          dir = mat2(-0.7373689, 0.6754903, -0.6754903, -0.7373689) * dir;
          vec2 uv = vUv + round(dir * d) * pixel;
          float r = raio(uv);
          vec4 c = vec4(texture2D(tDiffuse, uv).rgb, 1.0);
          // O fundo não atravessa a silhueta focada. A frente pode alargar-se sobre ela.
          float peso = smoothstep(d - 0.5, d + 0.5, abs(r));
          if (r < -0.5 && r < centro - 0.5) {
            proximo += c * peso * (alcance * alcance / max(1.0, r * r));
          } else if (abs(centro) >= 0.5 && d <= abs(centro) && abs(r - centro) < 1.0 + abs(centro) * 0.5) {
            fundo += c * peso;
          }
        }
        vec3 base = fundo.rgb / fundo.a;
        float cobertura = clamp(proximo.a / float(amostras), 0.0, 1.0);
        vec3 resultado = mix(base, proximo.rgb / max(proximo.a, 0.0001), cobertura);
        gl_FragColor = vec4(comFundo(resultado) * pesoQuadro, 1.0);
      }`,
  });
  passo.material.depthTest = passo.material.depthWrite = false;
  passo.material.transparent = true;
  const centro = new THREE.Vector3();
  passo.preparar = (modelo, profundidade, previa) => {
    const u = passo.uniforms;
    modelo.getWorldPosition(centro).applyMatrix4(camera.matrixWorldInverse);
    u.foco.value = -centro.z;
    u.profundidade.value = profundidade;
    const { width, height } = profundidade.image;
    u.escala.value = raioDesfoque(camara, -centro.z, Math.max(width, height), Infinity);
    u.amostras.value = previa ? 12 : 48;
  };
  return passo;
}
