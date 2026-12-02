import { loadMappa, meshArrays } from './mappa.js';
import { buildEffects } from './disegno.js';

export async function prepareModel({ size }, onProgress) {
  const map = await loadMappa(undefined, fraction => onProgress(fraction * 0.6));
  const effects = buildEffects(map, size, fraction => onProgress(0.6 + fraction * 0.28));
  const meshes = meshArrays({
    ...map,
    objects: map.objects.filter(({ name }) => !/^(calore|rumore)/i.test(name)),
  });
  onProgress(0.94);
  return { effects, meshes };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try {
      const result = await prepareModel(data, progress => self.postMessage({ progress }));
      const transfers = result.meshes.flatMap(mesh => [mesh.pos.buffer, mesh.nor.buffer, mesh.indices.buffer]);
      for (const { atlas, aux1, aux2 } of Object.values(result.effects)) {
        for (const texture of [atlas, aux1, aux2]) {
          if (texture) transfers.push(texture.buffer);
        }
      }
      self.postMessage({ result }, transfers);
    } catch (error) {
      self.postMessage({ error: error.message });
    }
  };
}
