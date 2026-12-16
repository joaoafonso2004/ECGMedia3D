/** A profundidade do cenário limita os efeitos à zona atrás do modelo. */
export const codigoFundo = `
uniform int fundo;
uniform sampler2D geometria;
uniform vec3 tom;
uniform float intensidade, ritmo, margem, exposicao;

vec2 semente(vec2 p) {
  vec3 a = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.xx + a.yz) * a.zy);
}

float pontos(vec2 p, float escalaP, float tempo, bool fino) {
  vec2 pos = p * escalaP - vec2(0.18 * tempo, tempo);
  vec2 id = floor(pos);
  vec2 r = semente(id);
  vec2 local = fract(pos) - 0.5 - (r - 0.5) * 0.52;
  float d = length(local);
  float brilho = 0.65 + 0.35 * sin(tempo * 3.0 + r.x * 30.0);
  if (fino) {
    return brilho * (1.0 - smoothstep(0.0, 0.02 + 0.065 * r.y, d) + 0.22 * exp(-15.0 * d));
  }
  float raioP = 0.075 + r.y * 0.125;
  float disco = 1.0 - smoothstep(raioP * 0.45, raioP * 1.25, d);
  return brilho * disco * smoothstep(0.29, 0.95, r.x);
}

vec3 comFundo(vec3 base) {
  if (fundo == 0 || intensidade == 0.0) return base;
  // Alguns GLB têm materiais transparentes que não escrevem no mapa de profundidade.
  float d = min(texture2D(profundidade, vUv).x, texture2D(geometria, vUv).x);
  float z = -perspectiveDepthToViewZ(d, perto, longe);
  float mascara = smoothstep(margem, margem * 1.65, z - foco);
  if (mascara == 0.0) return base;
  vec2 tamanho = vec2(textureSize(tDiffuse, 0));
  vec2 p = (vUv - 0.5) * tamanho / min(tamanho.x, tamanho.y);
  vec3 tinta = tom;
  float luz = 0.0;
  float tonalidade = 0.2;
  if (fundo == 1) {
    float curva = p.y - 0.18 * sin(3.0 * p.x + ritmo) - 0.07 * sin(6.7 * p.x - ritmo * 0.6);
    float onda = exp(-7.0 * abs(curva - 0.08));
    float dobra = exp(-10.0 * abs(curva + 0.13 * cos(p.x * 6.0 + ritmo)));
    tinta = mix(tom, tom.brg, 0.45 + 0.4 * sin(p.x * 3.0 - ritmo * 0.5));
    luz = onda * 0.76 + dobra * 0.5;
    tonalidade = 0.36;
  } else if (fundo == 2) {
    luz = pontos(p, 3.0, ritmo * 0.24, false) + 0.8 * pontos(p + 0.57, 6.5, ritmo * 0.36, false);
    tinta = mix(tom, vec3(1.0), 0.15);
  } else if (fundo == 3) {
    vec2 g = p * 11.0 + ritmo * 0.25;
    vec2 distancia = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(0.0001));
    luz = 0.65 * (1.0 - smoothstep(0.0, 1.35, min(distancia.x, distancia.y)));
    luz += 0.7 * (1.0 - smoothstep(0.5, 2.4, length(distancia)));
    tonalidade = 0.35;
  } else if (fundo == 4) {
    float a = atan(p.x + 0.42, 0.95 - p.y) + 0.13 * sin(ritmo);
    float feixes = 0.5 + 0.5 * cos(15.0 * a + 0.55 * sin(a * 24.0 - ritmo));
    luz = (pow(feixes, 6.0) * 0.6 + 0.3 * feixes) * smoothstep(-0.3, 0.5, p.y);
  } else {
    luz = 1.8 * pontos(p, 11.0, ritmo * 0.48, true) + pontos(p + 0.31, 22.0, ritmo * 0.35, true);
    tonalidade = 0.32;
  }
  vec3 ambiente = base * (vec3(1.0 - tonalidade) + tinta * tonalidade);
  vec3 brilho = (0.055 * tinta + (0.12 + tinta) * luz) / exposicao;
  return mix(base, ambiente + brilho, mascara * intensidade);
}
`;
