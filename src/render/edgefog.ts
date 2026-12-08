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
      // A soft minimum of the distances to the four sides rounds the corners off.
      vec4 edgeSides = clamp(vec4(vEdgeXZ, edgeSize - vEdgeXZ), 0.0, edgeWidth * 3.0);
      float edgeK = edgeWidth * 0.18;
      vec4 edgeE = exp(-edgeSides / edgeK);
      float edgeD = max(0.0, -edgeK * log(edgeE.x + edgeE.y + edgeE.z + edgeE.w));
      gl_FragColor.rgb = mix(edgeColour, gl_FragColor.rgb, pow(smoothstep(0.0, edgeWidth, edgeD), 0.75));`,
    );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|edgefog`;
  mat.needsUpdate = true;
}
