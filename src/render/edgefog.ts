import type { Color, Material, Object3D } from 'three';

const PATCHABLE = new Set(['MeshBasicMaterial', 'MeshLambertMaterial', 'MeshStandardMaterial', 'MeshPhongMaterial']);

/**
 * Fades everything near the map's edge into the sky, so streets and homes dissolve into haze
 * rather than stopping at a hard line. Patches the materials of what is in the scene now; meshes
 * made later reuse those materials. `fog` is shared: change it and every material follows.
 */
export function fogEdges(scene: Object3D, size: number, fog: Color, widthM: number): void {
  const seen = new Set<Material>();
  scene.traverse((o) => {
    const m = (o as { material?: Material | Material[] }).material;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      if (seen.has(mat) || !PATCHABLE.has(mat.type)) continue;
      seen.add(mat);
      patch(mat, size, fog, widthM);
    }
  });
}

function patch(mat: Material, size: number, fog: Color, widthM: number): void {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.uniforms.edgeSize = { value: size };
    shader.uniforms.edgeWidth = { value: widthM };
    shader.uniforms.edgeColour = { value: fog };
    shader.vertexShader = `varying vec2 vEdgeXZ;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 edgeP = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        edgeP = instanceMatrix * edgeP;
      #endif
      vEdgeXZ = (modelMatrix * edgeP).xz;`,
    );
    shader.fragmentShader = `uniform float edgeSize;\nuniform float edgeWidth;\nuniform vec3 edgeColour;\nvarying vec2 vEdgeXZ;\n${shader.fragmentShader}`.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      float edgeD = min(min(vEdgeXZ.x, vEdgeXZ.y), min(edgeSize - vEdgeXZ.x, edgeSize - vEdgeXZ.y));
      gl_FragColor.rgb = mix(edgeColour, gl_FragColor.rgb, smoothstep(0.0, edgeWidth, edgeD));`,
    );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|edgefog`;
  mat.needsUpdate = true;
}
