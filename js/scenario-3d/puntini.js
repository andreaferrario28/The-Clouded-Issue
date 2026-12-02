// Pallini istanziati, condivisi da comunità, posti di lavoro, flora e fauna.
// Ogni pallino è un disco che con "spike" (0–1) diventa una stella a poche punte corte.
// Pieno (fill) oppure con contorno (stroke) e riempimento bianco.
import * as THREE from 'three';

const TAU = Math.PI * 2;

function makeGeometry() {
  const K = 140; // multiplo di 5 e di 7: le punte cadono sui vertici
  const pos = [0, 0, 0], ang = [0], rim = [0], idx = [];
  for (let i = 0; i < K; i++) {
    const a = (i / K) * TAU;
    pos.push(Math.cos(a), 0, Math.sin(a)); ang.push(a); rim.push(1);
    idx.push(0, 1 + i, 1 + ((i + 1) % K));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAng', new THREE.Float32BufferAttribute(ang, 1));
  g.setAttribute('aRim', new THREE.Float32BufferAttribute(rim, 1));
  g.setIndex(idx);
  return g;
}

// plane: 'xz' (modello 3D, tavola in [-0.25, 0.25]) oppure 'xy' (mini-mappa, tavola in [0, 1])
export function createDotMesh({ max, color, stroke = null, strokeWidth = 0.34, radius, plane = 'xz', scale = 1, lift = 0, order = 100 }) {
  const g = makeGeometry();
  const info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // punte, opacità, rotazione, dimensione
  info.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aInfo', info);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uFill: { value: new THREE.Color(stroke ? '#ffffff' : color) },
      uStroke: { value: new THREE.Color(stroke || color) },
      uStrokeW: { value: stroke ? strokeWidth : 0 },
      uSize: { value: radius * scale },
      uXZ: { value: plane === 'xz' ? 1 : 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute float aAng;
      attribute float aRim;
      attribute vec4 aInfo;
      uniform float uSize;
      uniform float uXZ;
      varying float vAlpha;
      varying float vRim;
      // 1 sulle punte, 0 tra una punta e l'altra
      float spikes(float a, float n) { return 1.0 - abs(fract(a * n / 6.2831853) * 2.0 - 1.0); }
      void main() {
        float s = aInfo.x;
        float many = smoothstep(0.6, 1.0, s);                      // da 5 a 7 punte
        float star = mix(spikes(aAng, 5.0), spikes(aAng, 7.0), many);
        float r = mix(1.0, 0.82 + 0.5 * star * star, s) * aRim * uSize * aInfo.w;
        float a = aAng + aInfo.z;
        vec2 p = vec2(cos(a), sin(a)) * r;
        vec3 local = uXZ > 0.5 ? vec3(p.x, 0.0, p.y) : vec3(p, 0.0);
        vAlpha = aInfo.y;
        vRim = aRim;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(local, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uFill;
      uniform vec3 uStroke;
      uniform float uStrokeW;
      varying float vAlpha;
      varying float vRim;
      void main() {
        float aa = fwidth(vRim);
        float ring = uStrokeW > 0.0 ? smoothstep(1.0 - uStrokeW - aa, 1.0 - uStrokeW + aa, vRim) : 1.0;
        gl_FragColor = vec4(mix(uFill, uStroke, ring), vAlpha);
      }`,
  });
  const mesh = new THREE.InstancedMesh(g, mat, max);
  mesh.renderOrder = order;
  mesh.count = 0;
  mesh.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  // put(k, u, v, punte, opacità, rotazione, dimensione) — u, v sulla tavola (0–1)
  mesh.userData.put = (k, u, v, spike, alpha, rot = 0, size = 1) => {
    if (plane === 'xz') m4.makeTranslation(u * 0.5 - 0.25, lift, v * 0.5 - 0.25);
    else m4.makeTranslation(u, v, lift);
    mesh.setMatrixAt(k, m4);
    info.setXYZW(k, spike, alpha, rot, size);
  };
  mesh.userData.commit = (count) => {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    info.needsUpdate = true;
  };
  return mesh;
}
