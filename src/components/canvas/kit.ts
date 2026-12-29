"use client";

import { RoundedBoxGeometry } from "three-stdlib";
import * as THREE from "three";
import { useGraphicsStore } from "@/store/graphicsStore";

/* ------------------------------------------------------------------------------------------------
 * Shared geometry & materials
 *
 * These live for the whole session and are shared between meshes. React Three Fiber disposes a
 * mesh's geometry and material when the mesh unmounts, so any mesh that can unmount while using
 * one of them needs `dispose={null}`; otherwise the GPU buffers of everything sharing it (the
 * full-screen backdrop included) are torn down mid-game and the screen blinks.
 * ---------------------------------------------------------------------------------------------- */

export const blockGeometry = new RoundedBoxGeometry(0.92, 0.92, 0.92, 4, 0.13);
export const cellEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.9, 0.9));
export const unitPlane = new THREE.PlaneGeometry(1, 1);

/**
 * A glossy, jewel-like block whose glow comes from its own per-instance colour, so one instanced
 * mesh can draw every colour and still light up individually (lock flash, clears).
 */
export const makeBlockMaterial = (glow: number) => {
  const uniforms = { uGlow: { value: glow } };
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.32,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.1,
    sheen: 0.4,
    sheenColor: new THREE.Color("#ffffff"),
  });
  // Read on every draw, so the setting also reaches blocks already on the board. At zero three.js
  // leaves both layers out of the shader.
  material.onBeforeRender = () => {
    const { gloss } = useGraphicsStore.getState();
    material.clearcoat = gloss ? 1 : 0;
    material.sheen = gloss ? 0.4 : 0;
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = uniforms.uGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlow;")
      .replace(
        "#include <dithering_fragment>",
        // Hard ceiling on brightness, so no pixel can ever overflow the HDR buffer.
        "gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(48.0));\n#include <dithering_fragment>",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        #ifdef USE_COLOR
          totalEmissiveRadiance += vColor.rgb * uGlow;
        #endif`,
      );
  };
  material.customProgramCacheKey = () => "lumen-block";
  return { material, uniforms };
};

export const makeInstanced = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number) => {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  // Create the colour buffer up front so the shader is compiled with instance colours enabled.
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
};

export const gradientTexture = (() => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  // alphaMap reads the green channel, so this is a black-to-white ramp, not an alpha ramp.
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#000000");
  g.addColorStop(0.6, "#555555");
  g.addColorStop(1, "#ffffff");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
})();

/** Black-to-white-to-black along x: a soft streak of light, for alphaMap (green channel). */
export const streakTexture = (() => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 4;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, "#000000");
  g.addColorStop(0.7, "#ffffff");
  g.addColorStop(1, "#000000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
})();

/** A soft round puff, white in the middle fading to black, for alphaMap (green channel). */
export const puffTexture = (() => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, "#8a8a8a");
  g.addColorStop(1, "#000000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
})();

export const tmp = new THREE.Object3D();
export const tmpColor = new THREE.Color();
export const white = new THREE.Color("#ffffff");
