/**
 * O modelo mais leve que se envia (src/lib/modeloLeve.js): fica mais pequeno, abre no three.js e
 * mantém as animações, os ossos, as faces e o tamanho.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { aliviarModelo, compensa, jsonDoGlb, podeAliviar } from '../src/lib/modeloLeve.js';
import { LIMITE_MB, LIMITE_ORIGINAL_MB, erroDoOriginal } from '../src/lib/trabalhos.js';

/** Um GLB com uma malha, um osso, duas animações e, se se pedir, uma textura */
async function modelo({ normais = true, textura = null } = {}) {
  const d = new Document();
  const b = d.createBuffer();
  const dados = (tipo, lista) => d.createAccessor().setType(tipo).setArray(lista).setBuffer(b);
  const g = new THREE.TorusKnotGeometry(1, 0.3, 200, 24).toNonIndexed();
  const n = g.attributes.position.count;
  const p = d.createPrimitive()
    .setAttribute('POSITION', dados('VEC3', g.attributes.position.array.slice()))
    .setAttribute('TEXCOORD_0', dados('VEC2', g.attributes.uv.array.slice()))
    .setAttribute('JOINTS_0', dados('VEC4', new Uint8Array(n * 4)))
    .setAttribute('WEIGHTS_0', dados('VEC4', Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1))));
  if (normais) p.setAttribute('NORMAL', dados('VEC3', g.attributes.normal.array.slice()));
  const material = d.createMaterial('Pele');
  if (textura) material.setBaseColorTexture(d.createTexture('cor').setImage(textura).setMimeType('image/png'));
  p.setMaterial(material);
  const osso = d.createNode('Osso');
  const corpo = d.createNode('Corpo').setMesh(d.createMesh('Corpo').addPrimitive(p)).setSkin(d.createSkin().addJoint(osso));
  d.createScene().addChild(osso).addChild(corpo);
  for (const [nome, duracao] of [['Andar', 1.5], ['Correr', 0.75]]) {
    const s = d.createAnimationSampler().setInput(dados('SCALAR', new Float32Array([0, duracao])))
      .setOutput(dados('VEC3', new Float32Array([0, 0, 0, 0, duracao, 0])));
    d.createAnimation(nome).addSampler(s)
      .addChannel(d.createAnimationChannel().setTargetNode(osso).setTargetPath('translation').setSampler(s));
  }
  return new WebIO().writeBinary(d);
}

/** Como o site o abre */
const abrir = bytes => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');

const malhaDe = gltf => { let m; gltf.scene.traverse(o => { if (o.isMesh) m = o; }); return m; };

describe('aliviarModelo', () => {
  it('fica bem mais pequeno e continua a abrir, com as mesmas animações', async () => {
    const original = await modelo();
    const leve = await aliviarModelo(original);
    assert.ok(leve.byteLength < original.byteLength / 3, `${original.byteLength} → ${leve.byteLength}`);

    const [antes, depois] = [await abrir(original), await abrir(leve)];
    assert.deepEqual(depois.animations.map(a => a.name), ['Andar', 'Correr']);
    depois.animations.forEach((a, i) => assert.ok(Math.abs(a.duration - antes.animations[i].duration) < 1e-3));
    assert.equal(malhaDe(depois).isSkinnedMesh, true);
    assert.equal(malhaDe(depois).skeleton.bones.length, 1);
  });

  it('ocupa o mesmo espaço, também a meio da animação', async () => {
    const original = await modelo();
    const medir = async bytes => {
      const { scene, animations } = await abrir(bytes);
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(animations[0]).play();
      mixer.setTime(0.75);
      scene.updateMatrixWorld(true);
      return new THREE.Box3().expandByObject(scene, true);
    };
    const [a, b] = [await medir(original), await medir(await aliviarModelo(original))];
    assert.ok(a.max.y > 1.5); // a animação conta mesmo para a medida
    assert.ok(a.min.distanceTo(b.min) < 0.01 && a.max.distanceTo(b.max) < 0.01);
  });

  it('sem normais no ficheiro, as faces continuam planas', async () => {
    const leve = await aliviarModelo(await modelo({ normais: false }));
    const { geometry: g } = malhaDe(await abrir(leve));
    const v = [0, 1, 2].map(() => new THREE.Vector3()), nv = new THREE.Vector3();
    for (let i = 0; i < g.index.count; i += 300) {
      const cantos = [0, 1, 2].map(k => g.index.getX(i + k));
      cantos.forEach((c, k) => v[k].fromBufferAttribute(g.attributes.position, c));
      const face = new THREE.Triangle(...v).getNormal(new THREE.Vector3());
      cantos.forEach(c => assert.ok(nv.fromBufferAttribute(g.attributes.normal, c).normalize().dot(face) > 0.95));
    }
  });

  it('troca a textura só se a nova for mais pequena', async () => {
    const original = await modelo({ textura: new Uint8Array(5000).fill(7) });
    const texturas = async bytes => {
      const io = new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
      return (await io.readBinary(bytes)).getRoot().listTextures().map(t => [t.getMimeType(), t.getImage().byteLength]);
    };
    const pedidos = [];
    const com = n => aliviarModelo(original, { reduzirImagem: async (_, o) => { pedidos.push(o); return n && new Uint8Array(n); } });
    assert.deepEqual(await texturas(await com(900)), [['image/webp', 900]]);
    assert.deepEqual(await texturas(await com(9000)), [['image/png', 5000]]);
    assert.deepEqual(await texturas(await com(null)), [['image/png', 5000]]);
    assert.deepEqual([pedidos[0].mime, pedidos[0].lado], ['image/png', 2048]);
  });

  it('deixa como está o que já vem comprimido e o que não é um GLB', async () => {
    assert.equal(await aliviarModelo(await aliviarModelo(await modelo())), null);
    assert.equal(await aliviarModelo(new Uint8Array(100)), null);
    assert.equal(await aliviarModelo(new Uint8Array(0)), null);
  });
});

describe('o que se pode aliviar', () => {
  it('não mexe em ficheiros com Draco, com extensões desconhecidas ou com partes de fora', () => {
    assert.equal(podeAliviar({ extensionsUsed: ['KHR_materials_unlit'] }), true);
    assert.equal(podeAliviar({ extensionsUsed: ['KHR_draco_mesh_compression'] }), false);
    assert.equal(podeAliviar({ extensionsUsed: ['VRM'] }), false);
    assert.equal(podeAliviar({ images: [{ uri: 'cor.png' }] }), false);
    assert.equal(podeAliviar({ images: [{ uri: 'data:image/png;base64,AA' }] }), true);
    assert.equal(podeAliviar(null), false);
  });

  it('lê o cabeçalho de um GLB e recusa um cortado a meio', async () => {
    const m = await modelo();
    assert.equal(jsonDoGlb(m).asset.version, '2.0');
    assert.equal(jsonDoGlb(m.subarray(0, 60)), null);
  });

  it('só compensa com um ganho de 5% ou mais', () => {
    assert.equal(compensa(100, 95), true);
    assert.equal(compensa(100, 96), false);
    assert.equal(compensa(100, 0), false);
  });
});

describe('erroDoOriginal', () => {
  const texto = (chave, v) => `${chave}:${v?.mb ?? ''}`;
  const f = (name, mb) => ({ name, size: mb * 1024 * 1024 });
  it('um modelo pode passar o limite, porque ainda vai ser aliviado; os outros ficheiros não', () => {
    assert.equal(erroDoOriginal(f('a.glb', LIMITE_MB + 10), texto), '');
    assert.equal(erroDoOriginal(f('a.glb', LIMITE_ORIGINAL_MB + 1), texto), `originalGrande:${LIMITE_ORIGINAL_MB}`);
    assert.equal(erroDoOriginal(f('a.mp4', LIMITE_MB + 1), texto), `grandeReduz:${LIMITE_MB}`);
    assert.equal(erroDoOriginal(f('a.glb', 0), texto), 'vazio:');
    assert.equal(erroDoOriginal(null, texto), '');
  });
});
