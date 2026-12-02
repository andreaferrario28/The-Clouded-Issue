// Effetti proiettati dall'alto sul modello.
// Le immagini degli effetti sono disegnate da js/disegno.js a partire dall'OBJ.
//
// Ogni ambito ha 4 tacche (0–3 = scenari 1–4).
// Animazione: P = visibilità (0→1) × (tacca + 1). Un elemento della tacca k compare quando P supera
// k + 0.9·r, dove r è la sua distanza (relativa) dal data center: ogni passaggio parte dal sito e si allarga.
import * as THREE from 'three';

export const CAT_KEYS = ['salute', 'economia', 'energia', 'ambiente']; // = componenti x,y,z,w

// Velocità delle animazioni
const STEP_SPEED = 1.6; // tacche al secondo
const SHOW_SPEED = 0.9; // comparsa di un ambito (0→1) al secondo
export function makeEffectTextures(fx, renderer) {
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  const tex = {};
  const image = (arr, size, premultiply) => {
    const t = new THREE.DataTexture(arr, size, size, THREE.RGBAFormat);
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.premultiplyAlpha = premultiply;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  };
  CAT_KEYS.forEach((k) => {
    const c = fx[k];
    const data = (arr) => {
      const d = new THREE.DataTexture(arr, c.N, c.N, THREE.RGBAFormat);
      d.magFilter = d.minFilter = THREE.NearestFilter;
      d.generateMipmaps = false;
      d.flipY = false;
      d.needsUpdate = true;
      return d;
    };
    tex[k] = {
      C: c.atlas && image(c.atlas, 2 * c.N, true),
      A: c.aux1 && data(c.aux1),
      B: c.aux2 && data(c.aux2),
    };
  });
  return tex;
}

export function effectUniforms(tex, origin, effect = -1, town = origin) {
  return {
    uSA: { value: tex.salute.A }, uSB: { value: tex.salute.B },
    uEC: { value: tex.economia.C },
    uNC: { value: tex.energia.C }, uNA: { value: tex.energia.A }, uNB: { value: tex.energia.B },
    uAC: { value: tex.ambiente.C }, uAA: { value: tex.ambiente.A }, uAB: { value: tex.ambiente.B },
    uStep: { value: new THREE.Vector4(0, 0, 0, 0) }, // tacca (0–3), animata
    uShow: { value: new THREE.Vector4(0, 0, 0, 0) }, // visibilità dell'ambito (0–1), animata
    uTime: { value: 0 },
    uEffect: { value: effect },
    uOrigin: { value: new THREE.Vector2(...origin) },
    uTown: { value: new THREE.Vector2(...town) },
  };
}

export const FX_GLSL = /* glsl */`
uniform sampler2D uSA; uniform sampler2D uSB;
uniform sampler2D uEC;
uniform sampler2D uNC; uniform sampler2D uNA; uniform sampler2D uNB;
uniform sampler2D uAC; uniform sampler2D uAA; uniform sampler2D uAB;
uniform vec4 uStep;
uniform vec4 uShow;
uniform float uTime;
uniform vec2 uTown;
uniform int uEffect;
bool allowsEffect(int effect) { return uEffect < 0 || uEffect == effect; }
uniform vec2 uOrigin;

vec4 fxCol(sampler2D t, vec2 uv, int i) {
  vec2 q = vec2(float(i - (i / 2) * 2), float(i / 2));
  return texture(t, (q + uv) * 0.5);           // premoltiplicato
}
// 0 → 1 quando P supera la soglia codificata (v = 1: mai)
float reach(float v, float P) { return v > 0.985 ? 0.0 : smoothstep(v * 4.0, v * 4.0 + 0.14, P); }
// peso della tacca k (1 sulla tacca, 0 a una tacca di distanza)
float near(float s, float k) { return max(0.0, 1.0 - abs(s - k)); }
// tacca "locale": durante un passaggio, gli elementi vicini al data center cambiano per primi
float locS(float s, float r) {
  if (s >= 3.0) return 3.0;
  float k = floor(s);
  return k + clamp((s - k - r * 0.6) / 0.4, 0.0, 1.0);
}
vec3 tbl3(vec3 a, vec3 b, vec3 c, vec3 d, float s) {
  if (s < 1.0) return mix(a, b, s);
  if (s < 2.0) return mix(b, c, s - 1.0);
  return mix(c, d, min(s - 2.0, 1.0));
}
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float vnoise0(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// spento a scatti, a caso: rate = cambi al secondo, p = probabilità di essere spento
float off(float seed, float rate, float p) {
  float t = floor(uTime * rate + seed * 17.0);
  return step(hash1(t + seed * 91.7), p);
}
// blackout "vero": durata irregolare degli stati, e a ogni cambio la luce sfarfalla a scatti
// prima di spegnersi o riaccendersi. 1 = spento.
float blink(float seed, float rate, float p) {
  float t = uTime * rate + 1.6 * vnoise0(vec2(uTime * 0.37, seed * 13.0)) + seed * 17.0;
  float i = floor(t), f = fract(t);
  float st = step(hash1(i + seed * 91.7), p);
  float prev = step(hash1(i - 1.0 + seed * 91.7), p);
  float fast = step(0.45, hash1(floor(uTime * (9.0 + 9.0 * hash1(i + seed))) + seed * 7.3));
  float shake = f < 0.06 + 0.2 * hash1(i * 3.1 + seed) ? fast : st;
  // ogni tanto, anche acceso, un calo improvviso di un istante
  float dip = step(0.985, hash1(floor(uTime * 7.0) + seed * 5.1));
  return st != prev ? shake : max(st, dip);
}
// pulsazione lenta 0–1 diversa per ogni elemento
float puff(float seed, float speed) { return smoothstep(0.25, 0.85, 0.5 + 0.5 * sin(uTime * speed + seed * 40.0)); }
vec3 over(vec3 col, vec4 c, float vis) { return col * (1.0 - c.a * vis) + c.rgb * vis; }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}

vec3 applyEffects(vec3 col, vec2 uv) {
  const float diamondDensity = 40.0;
  float diamondEdge = clamp(diamondDensity * (fwidth(uv.x) + fwidth(uv.y)) * 0.5, 0.001, 0.12);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return col;
  uv = clamp(uv, vec2(0.0006), vec2(0.9994));
  vec4 c;

  vec4 p = uShow * (uStep + 1.0);
  vec4 aa = uShow.w > 0.001 ? texture(uAA, uv) : vec4(1.0);
  vec4 ab = uShow.w > 0.001 ? texture(uAB, uv) : vec4(1.0);

  // Dal livello più basso al più alto.
  if (uShow.x > 0.001) {
    // Calore: retino di pallini su griglia; la dimensione dei pallini disegna le zone più calde.
    // L'estensione segue lo slider e le macchie calde si spostano e respirano piano.
    if (allowsEffect(0)) {
      const float pitch = 7.0 / 2048.0;
      vec2 cc = (floor(uv / pitch) + 0.5) * pitch;
      float h = texture(uSB, cc).r * 4.5;                    // da che tacca si scalda (sfumato, senza bordi)
      // segue le zone di calore (tacche 2, 3, 4); il bordo è sfumato e un po' irregolare
      float blobs = fbm(cc * 9.0 + vec2(uTime * 0.012, -uTime * 0.009));
      // resta dentro l'area: il bordo si sfuma solo verso l'interno, con un'irregolarità morbida
      float heat = smoothstep(h + 0.05, h + 0.75, p.x - 0.35 * blobs);
      float far = smoothstep(0.10, 0.45, texture(uSB, cc).a * 0.5);
      float swell = 0.5 + 0.5 * sin(uTime * 0.35 + blobs * 6.0);
      // più macchie: dentro le zone il retino ha chiazze più piene e più vuote; fuori qualche chiazza isolata
      float spots = fbm(cc * 16.0 + vec2(-uTime * 0.01, uTime * 0.014));
      heat *= mix(0.75, 1.0, smoothstep(0.35, 0.6, spots));   // solo un po' di variazione dentro l'area
      float k = heat * (0.82 + 0.2 * swell);
      // nelle parti esterne il retino si dirada: le celle dispari si spengono (passo doppio)
      vec2 odd = mod(floor(uv / pitch), 2.0);
      k *= 1.0 - far * max(odd.x, odd.y);
      float rad = pitch * 0.5 * clamp(k, 0.0, 1.02);
      float soft = max(fwidth(uv.x), fwidth(uv.y)) * 0.7;
      float dotA = 1.0 - smoothstep(rad - soft, rad + soft, length(uv - cc));
      if (rad > pitch * 0.05) col = over(col, vec4(1.0, 0.353, 0.212, 1.0), dotA * 0.95);
      // vicino al data center il retino si infittisce: pallini anche negli spazi tra quelli della griglia
      float close = 1.0 - smoothstep(0.03, 0.22, texture(uSB, uv).a * 0.5);
      if (close > 0.01) {
        vec2 c2 = floor(uv / pitch) * pitch;                 // centri sfalsati di mezzo passo
        float h2 = texture(uSB, c2).r * 4.5;
        float b2 = fbm(c2 * 9.0 + vec2(uTime * 0.012, -uTime * 0.009));
        float heat2 = smoothstep(h2 + 0.05, h2 + 0.75, p.x - 0.35 * b2);
        float rad2 = pitch * 0.42 * clamp(heat2 * close * (0.7 + 0.4 * b2), 0.0, 1.0);
        float dot2 = 1.0 - smoothstep(rad2 - soft, rad2 + soft, length(uv - c2));
        if (rad2 > pitch * 0.05) col = over(col, vec4(1.0, 0.353, 0.212, 1.0), dot2 * 0.95);
      }

      // i 5 edifici del data center diventano rossi incandescenti salendo di livello
      float hall = texture(uSA, uv).a;
      if (hall > 0.5) {
        float t = clamp((p.x - 0.6) / 3.4, 0.0, 1.0);
        // rosso scuro, sempre più profondo e acceso (senza arrivare all'arancio)
        vec3 glow = t < 0.5 ? mix(vec3(0.86, 0.36, 0.30), vec3(0.76, 0.16, 0.10), t / 0.5)
                            : mix(vec3(0.76, 0.16, 0.10), vec3(0.64, 0.06, 0.04), (t - 0.5) / 0.5);
        glow *= 0.94 + 0.06 * sin(uTime * (1.5 + 2.5 * t) + uv.x * 300.0);   // brace che tremola
        col = over(col, vec4(glow, 1.0), smoothstep(0.15, 0.6, p.x));
      }
    }
    // Rumore: tratteggio di linee dritte inclinate, intere e ferme; la traccia è più spessa vicino al
    // data center e si assottiglia allontanandosi. Bordi della zona sfumati.
    if (allowsEffect(1)) {
      float hn = texture(uSB, uv).g * 4.5;
      float zone = smoothstep(hn - 0.4, hn + 0.9, p.x);
      if (zone > 0.001) {
        const float gap = 11.0;                                  // distanza tra le linee (pixel di tavola)
        float q = dot(uv * 2048.0, vec2(0.5, 0.8660254)) / gap;
        float dist = abs(fract(q) - 0.5) * gap;
        float prox = clamp(1.0 - distance(uv, uOrigin) / 0.32, 0.0, 1.0);
        // ▼ SPESSORE: 3.2 = spessore minimo (lontano), 9.5 = quanto si ingrossa vicino al data center
        //   (spessore massimo = 3.2 + 10.5 = 12.7 px; non oltre ~11 = gap, sennò le linee si fondono)
        float w = zone * (3.2 + 9.5 * prox * prox);
        float soft = fwidth(q) * gap;
        float line = (1.0 - smoothstep(w * 0.5 - soft, w * 0.5 + soft, dist)) * smoothstep(0.0, 0.5, zone);
        col = over(col, vec4(0.596, 0.133, 0.408, 1.0), line);
      }
    }
  }

  if (uShow.y > 0.001 && allowsEffect(8)) {
    // Valore delle case: reticolato di rombi (solo contorno) su centro abitato, zone commerciali e cascine.
    // Tacca 0: rombi piccoli; 1: più grandi; 2: si toccano; 3: una seconda trama sfalsata, più fitta.
    // Il colore passa da baby blue a blu scuro / grigiastro.
    c = fxCol(uEC, uv, 0);
    if (c.a > 0.001) {
      float sv = uStep.y;
      vec2 g = uv * 30.0;
      vec2 q1 = fract(g) - 0.5, q2 = fract(g + vec2(0.5, 0.0)) - 0.5;
      float d1 = abs(q1.x) + abs(q1.y), d2 = abs(q2.x) + abs(q2.y);
      float R = tbl3(vec3(0.13), vec3(0.25), vec3(0.5), vec3(0.5), sv).r;
      float lw = 0.032, e = fwidth(g.x) * 0.9 + 1e-4;
      float l1 = 1.0 - smoothstep(lw - e, lw + e, abs(d1 - R));
      float l2 = (1.0 - smoothstep(lw - e, lw + e, abs(d2 - 0.5))) * clamp(sv - 2.0, 0.0, 1.0);
      vec3 tint = tbl3(vec3(0.62, 0.81, 0.96), vec3(0.45, 0.61, 0.82), vec3(0.30, 0.40, 0.58), vec3(0.20, 0.24, 0.34), sv);
      float opacity = tbl3(vec3(1.0), vec3(0.9), vec3(0.78), vec3(0.66), sv).r;   // più fitto → un po' più trasparente
      col = over(col, vec4(tint * c.a, c.a), max(l1, l2) * opacity * uShow.y);
    }
  }

  if (uShow.w > 0.001) {
    c = fxCol(uAC, uv, 1);                                                   // consumo di suolo
    float start = ab.g * 3.0;
    float brown = smoothstep(start, start + 0.12, uStep.w);
    c.rgb *= mix(vec3(0.21, 0.62, 0.32), vec3(0.46, 0.26, 0.12), brown);
    if (allowsEffect(3)) col = over(col, c, uShow.w * 0.85);

    c = fxCol(uAC, uv, 0);                                                   // falda e pozzi
    float water = 1.0 - aa.a;
    float dirtyRadius = tbl3(vec3(0.0), vec3(0.40), vec3(0.67), vec3(1.02), uStep.w).r;
    float dirt = smoothstep(0.0, 0.075, dirtyRadius - distance(uv, uOrigin));
    float row = uv.y * 220.0;
    float brick = fract(uv.x * 78.0 + mod(floor(row), 2.0) * 0.5);
    bool stripe = fract(row) < 0.70 && brick < 0.87;
    vec3 turquoise = vec3(0.10, 0.76, 0.80);
    vec3 waterColor = stripe ? mix(turquoise, vec3(0.48, 0.25, 0.06), dirt) : turquoise;
    if (fract(row) > 0.90) waterColor = vec3(0.79, 0.96, 0.95);
    vec3 wellColor = mix(turquoise, vec3(0.48, 0.25, 0.06), max(reach(ab.r, p.w), dirt));
    c.rgb *= mix(wellColor, waterColor, water);
    if (allowsEffect(5)) col = over(col, c, mix(reach(aa.r, p.w), uShow.w, water) * 0.95);
  }

  // posti di lavoro e flora e fauna sono pallini animati (js/entita.js)

  if (uShow.z > 0.001) {
    vec4 na = texture(uNA, uv), nb = texture(uNB, uv);
    float s = uStep.z;
    float pLine = clamp(near(s, 2.0) * blink(nb.g, 0.7, 0.30) + near(s, 3.0) * blink(nb.g, 1.3, 0.70), 0.0, 1.0);
    c = fxCol(uNC, uv, 1);                                                   // pressione sulle case
    vec3 outlineTint = tbl3(vec3(1.0, 0.85, 0.08), vec3(1.0, 0.77, 0.04), vec3(1.0, 0.69, 0.04), vec3(0.99, 0.61, 0.04), s);
    vec3 litOutline = outlineTint * c.a;
    c.rgb = mix(litOutline, vec3(0.04, 0.04, 0.05) * c.a, pLine);         // blackout: nero
    if (allowsEffect(9)) col = over(col, c, reach(na.g, p.z));

    c = fxCol(uNC, uv, 0);                                                   // bollette
    float billStage = locS(s, nb.r) * mix(0.87, 1.0, nb.r);
    c.rgb *= tbl3(vec3(1.0, 0.87, 0.08), vec3(1.0, 0.78, 0.03), vec3(0.99, 0.68, 0.02), vec3(0.97, 0.58, 0.02), billStage);
    if (allowsEffect(10)) col = over(col, c, reach(na.r, p.z));

    c = fxCol(uNC, uv, 2);                                                   // tralicci
    // la corrente scorre lungo le linee dai tralicci vicini al data center verso le case
    // (nb.b = fase lungo la linea, cresce allontanandosi); ben evidente nelle prime due tacche.
    // Dalla tacca 2 alcuni tratti di rete si spengono (blackout, neri).
    float stretch = floor(na.b * 16.0);
    float blackout = clamp(near(s, 2.0) * blink(stretch + 0.4, 0.6, 0.35) + near(s, 3.0) * blink(stretch + 0.4, 1.2, 0.6), 0.0, 1.0);
    float early = 1.0 - smoothstep(1.0, 2.0, s);
    float wave = 0.5 + 0.5 * sin((nb.b - uTime * 0.6) * 6.2831853);
    float flow = smoothstep(mix(0.55, 0.62, early), 1.0, wave);
    vec3 towerTint = tbl3(vec3(0.96, 0.84, 0.08), vec3(1.0, 0.80, 0.05), vec3(1.0, 0.74, 0.05), vec3(1.0, 0.68, 0.04), s);
    vec3 base = mix(towerTint, vec3(0.80, 0.52, 0.03), early * 0.55);       // tra un impulso e l'altro più spento
    vec3 current = mix(base, vec3(1.0, 1.0, 0.86), flow * mix(0.85, 1.0, early));
    vec3 litTowers = mix(c.rgb, current * c.a, mix(0.86, 1.0, early));
    c.rgb = mix(litTowers, vec3(0.04, 0.04, 0.05) * c.a, blackout);
    if (allowsEffect(11)) col = over(col, c, reach(na.b, p.z));
  }

  return col;
}

// Emissioni: gruppetti di quadratini che partono dal data center e si allontanano, più verso il paese
// (vento). Tutti i quadratini hanno la stessa opacità; i gruppi sono piccoli e radi, con buchi.
// Salendo di tacca i gruppi sono di più e arrivano più lontano. Non coprono il data center.
// ▼ REGOLAZIONI EMISSIONI
// EMI_CLUMP: grandezza dei gruppi. Numero più BASSO = gruppi più GRANDI (es. 18 grandi, 48 piccoli).
// EMI_SPEED: quanto in fretta i gruppi nascono e svaniscono (cambi al secondo).
const float EMI_CLUMP = 24.0;
const float EMI_SPEED = 0.12;
// EMI_GAP: distanza tra i gruppi alla tacca massima. Più ALTO = più radi (0.6 fitti, 0.75 molto radi).
const float EMI_GAP = 0.737;   // = quantità che prima c'era alla tacca 2, ora è il massimo
vec4 emissions(vec2 uv) {
  if (uShow.x <= 0.001 || !allowsEffect(2)) return vec4(0.0);
  float lvl = uShow.x * uStep.x;
  if (lvl < 0.01) return vec4(0.0);
  const float sq = 14.0 / 2048.0;
  vec2 cell = floor(uv / sq);
  vec2 cc = (cell + 0.5) * sq;
  float dcd = texture(uSB, cc).a * 0.5;                   // distanza dal bordo del data center
  if (dcd < 0.006) return vec4(0.0);
  // gruppi sparsi su tutto il modello, senza partire dal data center e senza una direzione:
  // ogni gruppo nasce e svanisce sul posto (due disegni che si scambiano piano nel tempo)
  float lv = clamp(lvl / 3.0, 0.0, 1.0);                  // 0 alla tacca 1, 1 alla tacca 4
  float tt = uTime * EMI_SPEED;
  float i0 = floor(tt), f = smoothstep(0.0, 1.0, fract(tt));
  vec2 g = cc * EMI_CLUMP;
  float n0 = 0.7 * vnoise(g + hash1(i0) * 97.0) + 0.3 * vnoise(g * 2.3 + hash1(i0 + 0.5) * 53.0);
  float n1 = 0.7 * vnoise(g + hash1(i0 + 1.0) * 97.0) + 0.3 * vnoise(g * 2.3 + hash1(i0 + 1.5) * 53.0);
  // a metà scambio i due disegni si mediano: si riporta il contrasto, così il numero di gruppi resta costante
  float clump = 0.5 + (mix(n0, n1, f) - 0.5) / sqrt(f * f + (1.0 - f) * (1.0 - f));
  // EMI_GAP alto = gruppi più radi e distanziati; salendo di tacca ce ne sono un po' di più
  float th = EMI_GAP + 0.07 * (1.0 - lv);
  float prob = 0.9 * smoothstep(th - 0.02, th + 0.02, clump);
  float keep = hash2(cell + floor(uTime * 0.5 + hash2(cell * 1.7) * 9.0) * 0.37);
  float coverage = smoothstep(0.0, 0.04, prob - keep);
  float a = 0.72 * min(1.0, uShow.x * 2.0) * min(1.0, lvl * 2.0) * coverage;
  return vec4(vec3(1.0, 0.62, 0.875) * a, a);
}
`;

// Le emissioni sono una passata trasparente sopra i pallini (comunità, lavoro, flora e fauna).
export function createEmissionsLayer(uniforms, lift) {
  const geometry = new THREE.PlaneGeometry(0.5, 0.5);
  geometry.rotateX(Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vMap;
      void main() {
        vMap = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vMap;
      ${FX_GLSL}
      void main() {
        gl_FragColor = emissions(vMap);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = lift;
  mesh.renderOrder = 101;
  return mesh;
}

// Avanza tacche e visibilità verso i valori scelti
export function advance(step, stepTarget, show, showTarget, dt) {
  for (let i = 0; i < 4; i++) {
    const c = step.getComponent(i), t = stepTarget.getComponent(i), d = STEP_SPEED * dt;
    step.setComponent(i, Math.abs(t - c) <= d ? t : c + Math.sign(t - c) * d);
    const sc = show.getComponent(i), st = showTarget.getComponent(i), sd = SHOW_SPEED * dt;
    show.setComponent(i, Math.abs(st - sc) <= sd ? st : sc + Math.sign(st - sc) * sd);
  }
}
