"use client";

// React Three Fiber mutates three.js objects (materials, uniforms, instance buffers) every frame by
// design; the React Compiler immutability rule does not model that.
/* eslint-disable react-hooks/immutability */

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { Bloom, ChromaticAberration, EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { RoundedBoxGeometry } from "three-stdlib";
import * as THREE from "three";
import {
  BOARD_COLS,
  BOARD_ROWS,
  HIDDEN_ROWS,
  TETROMINOES,
  TETROMINO_KEYS,
  VISIBLE_ROWS,
  WIND_DISSOLVE_MS,
} from "@/lib/tetris/constants";
import type { Board } from "@/lib/tetris/engine";
import type { ActivePiece, GamePhase, HardDropEffect, LineClearEffect, WindClearEffect } from "@/lib/tetris/types";
import type { WellLayout } from "@/lib/layout";
import { useTetrisStore } from "@/store/tetrisStore";
import { cellToWorld, clamp01, easeOutCubic, fx, kick, particleQueue, pieceColor } from "./fx";

const FOV = 30;
const HALF_W = BOARD_COLS / 2;
const HALF_H = VISIBLE_ROWS / 2;

/* ------------------------------------------------------------------------------------------------
 * Shared geometry & materials
 *
 * These live for the whole session and are shared between meshes. React Three Fiber disposes a
 * mesh's geometry and material when the mesh unmounts, so any mesh that can unmount while using
 * one of them needs `dispose={null}`; otherwise the GPU buffers of everything sharing it (the
 * full-screen backdrop included) are torn down mid-game and the screen blinks.
 * ---------------------------------------------------------------------------------------------- */

const blockGeometry = new RoundedBoxGeometry(0.92, 0.92, 0.92, 4, 0.13);
const particleGeometry = new THREE.BoxGeometry(1, 1, 1);
const cellEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.9, 0.9));
const unitPlane = new THREE.PlaneGeometry(1, 1);

/**
 * A glossy, jewel-like block whose glow comes from its own per-instance colour, so one instanced
 * mesh can draw every colour and still light up individually (lock flash, clears).
 */
const makeBlockMaterial = (glow: number) => {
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

const makeInstanced = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number) => {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  // Create the colour buffer up front so the shader is compiled with instance colours enabled.
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
};

const gradientTexture = (() => {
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
const streakTexture = (() => {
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
const puffTexture = (() => {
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

const LEVEL_PALETTES: [string, string, string][] = [
  ["#1d4dff", "#b0279a", "#0aa3c2"],
  ["#0f7ad1", "#6b2bd9", "#0fb8a0"],
  ["#6420d6", "#d12f6b", "#2a63ff"],
  ["#0c9a7a", "#2457ff", "#a12cc9"],
  ["#c2410c", "#9d1fbf", "#1556d6"],
  ["#d1206b", "#4b2be0", "#0f9fbf"],
];

const tmp = new THREE.Object3D();
const tmpColor = new THREE.Color();
const tmpVec = new THREE.Vector3();
const white = new THREE.Color("#ffffff");

/* ------------------------------------------------------------------------------------------------
 * Camera: fitted so one board cell is exactly `layout.unit` CSS pixels at z = 0
 * ---------------------------------------------------------------------------------------------- */

const CameraRig = ({ layout }: { layout: WellLayout }) => {
  const { camera, size } = useThree();
  useFrame((_, delta) => {
    const cam = camera as THREE.PerspectiveCamera;
    const distance = size.height / (2 * layout.unit * Math.tan((FOV * Math.PI) / 360));
    const baseY = (layout.centerY - size.height / 2) / layout.unit;
    const s = fx.shake * fx.shake * 0.6;
    const t = performance.now() / 1000;
    cam.position.set(Math.sin(t * 61) * s, baseY + Math.cos(t * 53) * s, distance);
    cam.far = distance + 120;
    cam.updateProjectionMatrix();
    fx.shake = Math.max(0, fx.shake - delta * 2.6);
    fx.energy = Math.max(0, fx.energy - delta * 0.9);
    fx.aberration = Math.max(0, fx.aberration - delta * 2.2);
  });
  return null;
};

/* ------------------------------------------------------------------------------------------------
 * Backdrop: slow aurora, drifting ghost tetrominoes and dust
 * ---------------------------------------------------------------------------------------------- */

const auroraVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const auroraFragment = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uAspect;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  varying vec2 vUv;

  float blob(vec2 p, vec2 c, float r) {
    float d = length(p - c);
    return exp(-d * d / (r * r));
  }

  void main() {
    vec2 p = vUv - 0.5;
    p.x *= uAspect;
    float t = uTime * 0.04;
    vec3 col = vec3(0.003, 0.004, 0.014);
    col += uA * blob(p, vec2(-0.55 + sin(t * 1.3) * 0.2, 0.25 + cos(t * 1.1) * 0.12), 0.42) * 0.55;
    col += uB * blob(p, vec2(0.6 + cos(t * 0.9) * 0.18, 0.3 + sin(t * 1.4) * 0.1), 0.4) * 0.45;
    col += uC * blob(p, vec2(sin(t * 0.7 + 2.0) * 0.4, -0.45 + cos(t * 1.7) * 0.08), 0.5) * 0.3;
    // Faint horizon line of light below the well.
    float h = (p.y + 0.36) * 9.0; // squared by hand: pow() with a negative base is undefined in GLSL
    col += mix(uA, uB, vUv.x) * exp(-h * h) * 0.05;
    col *= 0.85 + uEnergy * 0.7;
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const Aurora = ({ level }: { level: number }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const { camera, size } = useThree();
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uAspect: { value: 1 },
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uC: { value: new THREE.Color() },
    }),
    [],
  );
  const targets = useMemo(() => [new THREE.Color(), new THREE.Color(), new THREE.Color()], []);

  useEffect(() => {
    const palette = LEVEL_PALETTES[(level - 1) % LEVEL_PALETTES.length];
    palette.forEach((hex, i) => targets[i].set(hex));
  }, [level, targets]);

  useFrame((state, delta) => {
    const depth = 60;
    const cam = camera as THREE.PerspectiveCamera;
    const height = 2 * (cam.position.z + depth) * Math.tan((FOV * Math.PI) / 360);
    mesh.current?.position.set(cam.position.x, cam.position.y, -depth);
    mesh.current?.scale.set(height * (size.width / size.height) * 1.1, height * 1.1, 1);
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uEnergy.value = fx.energy;
    uniforms.uAspect.value = size.width / size.height;
    const k = 1 - Math.exp(-delta * 1.2);
    uniforms.uA.value.lerp(targets[0], k);
    uniforms.uB.value.lerp(targets[1], k);
    uniforms.uC.value.lerp(targets[2], k);
  });

  return (
    <mesh ref={mesh} geometry={unitPlane} renderOrder={-10}>
      <shaderMaterial
        vertexShader={auroraVertex}
        fragmentShader={auroraFragment}
        uniforms={uniforms}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
};

/**
 * Floating dust. Replaces drei's <Sparkles>, whose shader divides by the distance to the point's
 * centre: when a pixel lands exactly on it the result is Inf, bloom spreads it across the whole
 * frame and the screen blinks black.
 */
const dustVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSeed;
  varying float vTwinkle;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.15 + aSeed * 6.28) * 0.8;
    p.y += mod(uTime * (0.12 + aSeed * 0.2) + aSeed * 40.0, 40.0) - 20.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vTwinkle = 0.55 + 0.45 * sin(uTime * (0.8 + aSeed * 1.7) + aSeed * 30.0);
    gl_PointSize = (2.0 + aSeed * 3.0) * uPixelRatio * (60.0 / -mv.z);
  }
`;

const dustFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;
  void main() {
    float d = distance(gl_PointCoord, vec2(0.5));
    // Same soft falloff as before, but bounded: max() keeps it finite at the very centre.
    float strength = clamp(0.05 / max(d, 0.025) - 0.1, 0.0, 1.5);
    gl_FragColor = vec4(uColor, strength * uOpacity * vTwinkle);
  }
`;

const Dust = ({ count = 90 }: { count?: number }) => {
  const { gl } = useThree();
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    // Deterministic scatter (pure, so renders stay idempotent).
    const rand = (n: number) => {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < count; i += 1) {
      positions.set([(rand(i) - 0.5) * 46, 0, -12 + (rand(i + 500) - 0.5) * 16], i * 3);
      seeds[i] = rand(i + 1000);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    return g;
  }, [count]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color("#a9c6ff") },
      uOpacity: { value: 0.45 },
    }),
    [],
  );
  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uPixelRatio.value = gl.getPixelRatio();
  });
  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={dustVertex}
        fragmentShader={dustFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

const DriftingPieces = () => {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const seeds = useMemo(
    () =>
      TETROMINO_KEYS.map((type, i) => {
        const side = i % 2 === 0 ? -1 : 1;
        return {
          type,
          x: side * (26 + ((i * 7) % 5) * 4),
          y: -16 + i * 5.2,
          z: -34 - (i % 3) * 8,
          speed: 0.25 + (i % 4) * 0.08,
          spin: new THREE.Vector3(0.11 + i * 0.013, 0.17 - i * 0.011, 0.05 + i * 0.01),
          scale: 1.6 + (i % 3) * 0.4,
        };
      }),
    [],
  );
  useFrame((state, delta) => {
    seeds.forEach((seed, i) => {
      const g = groups.current[i];
      if (!g) return;
      g.position.y += delta * seed.speed;
      if (g.position.y > 30) g.position.y = -30;
      g.rotation.x += delta * seed.spin.x;
      g.rotation.y += delta * seed.spin.y;
      g.rotation.z += delta * seed.spin.z;
      g.position.x = seed.x + Math.sin(state.clock.elapsedTime * 0.2 + i) * 0.8;
    });
  });
  return (
    <group>
      {seeds.map((seed, i) => {
        const matrix = TETROMINOES[seed.type].rotations[0];
        const n = matrix.length;
        const color = pieceColor(seed.type);
        return (
          <group
            key={seed.type}
            ref={(el) => {
              groups.current[i] = el;
            }}
            position={[seed.x, seed.y, seed.z]}
            scale={seed.scale}
          >
            {matrix.flatMap((row, r) =>
              row.map((v, c) =>
                v ? (
                  <mesh key={`${r}-${c}`} geometry={blockGeometry} position={[c + 0.5 - n / 2, -(r + 0.5 - n / 2), 0]}>
                    <meshPhysicalMaterial
                      color={color}
                      roughness={0.4}
                      clearcoat={1}
                      clearcoatRoughness={0.3}
                      emissive={color}
                      emissiveIntensity={0.05}
                      transparent
                      opacity={0.35}
                    />
                  </mesh>
                ) : null,
              ),
            )}
          </group>
        );
      })}
    </group>
  );
};

/* ------------------------------------------------------------------------------------------------
 * The well: back glass, grid and glowing rails
 * ---------------------------------------------------------------------------------------------- */

const gridGeometry = (() => {
  const points: number[] = [];
  for (let x = -HALF_W; x <= HALF_W; x += 1) points.push(x, -HALF_H, 0, x, HALF_H, 0);
  for (let y = -HALF_H; y <= HALF_H; y += 1) points.push(-HALF_W, y, 0, HALF_W, y, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return geometry;
})();

const Well = ({ board, phase }: { board: Board; phase: GamePhase }) => {
  const leftRail = useRef<THREE.MeshStandardMaterial>(null);
  const rightRail = useRef<THREE.MeshStandardMaterial>(null);
  const floorRail = useRef<THREE.MeshStandardMaterial>(null);
  const danger = useRef<THREE.MeshBasicMaterial>(null);
  const grid = useRef<THREE.LineBasicMaterial>(null);

  const stackHeight = useMemo(() => {
    for (let y = 0; y < BOARD_ROWS; y += 1) if (board[y].some(Boolean)) return BOARD_ROWS - y;
    return 0;
  }, [board]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const base = 1.4 + Math.sin(t * 1.4) * 0.15 + fx.energy * 4;
    if (leftRail.current) leftRail.current.emissiveIntensity = base;
    if (rightRail.current) rightRail.current.emissiveIntensity = base;
    if (floorRail.current) floorRail.current.emissiveIntensity = base * 0.9;
    if (grid.current) grid.current.opacity = 0.07 + fx.energy * 0.15;
    if (danger.current) {
      const level = phase === "playing" || phase === "paused" ? clamp01((stackHeight - 13) / 5) : 0;
      danger.current.opacity = level * (0.12 + Math.sin(t * 5) * 0.06);
    }
  });

  return (
    <group>
      <mesh position={[0, 0, -0.56]} geometry={unitPlane} scale={[BOARD_COLS, VISIBLE_ROWS, 1]} renderOrder={-3}>
        <meshStandardMaterial color="#050918" roughness={0.6} metalness={0.2} transparent opacity={0.82} />
      </mesh>
      {/* Rotated half a turn so the shared gradient is brightest at the top. */}
      <mesh position={[0, HALF_H - 3, -0.54]} rotation-z={Math.PI} geometry={unitPlane} scale={[BOARD_COLS, 6, 1]} renderOrder={-2}>
        <meshBasicMaterial
          ref={danger}
          color="#ff2350"
          transparent
          opacity={0}
          alphaMap={gradientTexture ?? undefined}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={gridGeometry} position={[0, 0, -0.5]} renderOrder={-1}>
        <lineBasicMaterial ref={grid} color="#7d9bff" transparent opacity={0.08} depthWrite={false} />
      </lineSegments>
      <mesh position={[-HALF_W - 0.11, -0.06, 0]}>
        <boxGeometry args={[0.12, VISIBLE_ROWS + 0.12, 0.96]} />
        <meshStandardMaterial ref={leftRail} color="#081028" emissive="#38d9ff" emissiveIntensity={1.4} roughness={0.3} />
      </mesh>
      <mesh position={[HALF_W + 0.11, -0.06, 0]}>
        <boxGeometry args={[0.12, VISIBLE_ROWS + 0.12, 0.96]} />
        <meshStandardMaterial ref={rightRail} color="#081028" emissive="#c25bff" emissiveIntensity={1.4} roughness={0.3} />
      </mesh>
      <mesh position={[0, -HALF_H - 0.11, 0]}>
        <boxGeometry args={[BOARD_COLS + 0.34, 0.12, 0.96]} />
        <meshStandardMaterial ref={floorRail} color="#081028" emissive="#7b8cff" emissiveIntensity={1.3} roughness={0.3} />
      </mesh>
    </group>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Locked stack
 * ---------------------------------------------------------------------------------------------- */

/** Seconds the stack hangs after a line clear while the cleared line shatters. */
const CLEAR_HANG = 0.14;
/** Seconds the stack hangs after a wind clear while the top rows blow away. */
const WIND_HANG = WIND_DISSOLVE_MS / 1000;
/** Seconds the stack takes to fall into the room, the same for both. */
const FALL_TIME = 0.22;

const LockedBlocks = ({
  board,
  effect,
  wind,
  phase,
}: {
  board: Board;
  effect: LineClearEffect | null;
  wind: WindClearEffect | null;
  phase: GamePhase;
}) => {
  const { material } = useMemo(() => makeBlockMaterial(0.22), []);
  const mesh = useMemo(() => makeInstanced(blockGeometry, material, BOARD_ROWS * BOARD_COLS), [material]);
  const fall = useRef<{ id: string; start: number; shifts: number[]; hang: number }>({ id: "", start: -1e9, shifts: [], hang: CLEAR_HANG });
  const overAt = useRef<number | null>(null);

  const cells = useMemo(() => {
    const out: { x: number; y: number; color: THREE.Color; lockedAt: number }[] = [];
    for (let y = HIDDEN_ROWS; y < BOARD_ROWS; y += 1) {
      for (let x = 0; x < BOARD_COLS; x += 1) {
        const cell = board[y][x];
        if (cell) out.push({ x, y, color: pieceColor(cell.type), lockedAt: cell.lockedAt });
      }
    }
    return out;
  }, [board]);

  useLayoutEffect(() => {
    if (effect && effect.id !== fall.current.id && effect.timestamp > fall.current.start) {
      fall.current = { id: effect.id, start: effect.timestamp, shifts: effect.shifts, hang: CLEAR_HANG };
    }
  }, [effect]);

  useLayoutEffect(() => {
    if (wind && wind.id !== fall.current.id && wind.timestamp > fall.current.start) {
      fall.current = { id: wind.id, start: wind.timestamp, shifts: wind.shifts, hang: WIND_HANG };
    }
  }, [wind]);

  useEffect(() => {
    overAt.current = phase === "over" ? performance.now() : null;
  }, [phase]);

  useFrame(() => {
    const now = performance.now();
    const sinceClear = (now - fall.current.start) / 1000;
    // Rows hang for a beat while the cleared line shatters (or blows away), then drop with gravity.
    const { hang } = fall.current;
    const fallK = sinceClear < hang ? 1 : 1 - clamp01((sinceClear - hang) / FALL_TIME) ** 2;
    const sinceOver = overAt.current === null ? -1 : (now - overAt.current) / 1000;

    mesh.count = cells.length;
    cells.forEach((cell, i) => {
      const [wx, wy] = cellToWorld(cell.x, cell.y);
      const shift = sinceClear < hang + FALL_TIME + 0.04 ? (fall.current.shifts[cell.y] ?? 0) * fallK : 0;
      tmp.position.set(wx, wy + shift, 0);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(1);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);

      const flash = clamp01(1 - (now - cell.lockedAt) / 260);
      tmpColor.copy(cell.color).multiplyScalar(1 + flash * 2.2);
      if (sinceOver >= 0) {
        const fade = clamp01((sinceOver - (BOARD_ROWS - cell.y) * 0.035) / 0.25);
        const grey = cell.color.r * 0.3 + cell.color.g * 0.5 + cell.color.b * 0.2;
        tmpColor.lerp(tmpColor.clone().setScalar(grey * 0.16), fade);
      }
      mesh.setColorAt(i, tmpColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={mesh} />;
};

/* ------------------------------------------------------------------------------------------------
 * Falling piece, its ghost and the light beam between them
 * ---------------------------------------------------------------------------------------------- */

const ActivePieceMesh = ({ piece }: { piece: ActivePiece }) => {
  const { material, uniforms } = useMemo(() => makeBlockMaterial(0.5), []);
  const mesh = useMemo(() => makeInstanced(blockGeometry, material, 4), [material]);
  const group = useRef<THREE.Group>(null);
  const last = useRef({ id: -1, rotation: 0 });
  const n = piece.matrix.length;
  const target = useMemo(
    () => new THREE.Vector3(piece.position.x + n / 2 - HALF_W, HALF_H + HIDDEN_ROWS - (piece.position.y + n / 2), 0),
    [piece.position.x, piece.position.y, n],
  );

  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    if (last.current.id !== piece.id) {
      g.position.copy(target).add(new THREE.Vector3(0, 0.6, 0));
      g.rotation.z = 0;
      g.scale.setScalar(0.6);
    } else if (last.current.rotation !== piece.rotationIndex) {
      const cw = (piece.rotationIndex - last.current.rotation + 4) % 4 === 1;
      g.rotation.z = cw ? 0.45 : -0.45;
    }
    last.current = { id: piece.id, rotation: piece.rotationIndex };

    let i = 0;
    const color = pieceColor(piece.type);
    piece.matrix.forEach((row, r) =>
      row.forEach((v, c) => {
        // Cells far above the well are skipped, not scaled to zero: a zero instance scale makes
        // three.js divide the normals by zero, and one NaN pixel turns the whole screen black
        // once bloom blurs it.
        if (!v || piece.position.y + r < HIDDEN_ROWS - 1) return;
        tmp.position.set(c + 0.5 - n / 2, -(r + 0.5 - n / 2), 0);
        tmp.rotation.set(0, 0, 0);
        tmp.scale.setScalar(1);
        tmp.updateMatrix();
        mesh.setMatrixAt(i, tmp.matrix);
        mesh.setColorAt(i, color);
        i += 1;
      }),
    );
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [piece, mesh, n, target]);

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const k = 1 - Math.exp(-delta * 26);
    g.position.lerp(target, k);
    g.rotation.z += (0 - g.rotation.z) * (1 - Math.exp(-delta * 22));
    g.scale.setScalar(g.scale.x + (1 - g.scale.x) * (1 - Math.exp(-delta * 18)));
    const { lockTimer } = useTetrisStore.getState();
    const lockRatio = clamp01(lockTimer / 500);
    uniforms.uGlow.value = 0.5 + Math.sin(state.clock.elapsedTime * 4) * 0.06 + lockRatio * 0.9;
  });

  return (
    <group ref={group}>
      <primitive object={mesh} />
    </group>
  );
};

const GhostAndBeam = ({ piece, ghostY }: { piece: ActivePiece; ghostY: number }) => {
  const color = pieceColor(piece.type, "glow");
  const lineMaterial = useMemo(() => new THREE.LineBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false }), []);
  const fillMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending }),
    [],
  );
  const beamMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.09,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        alphaMap: gradientTexture ?? undefined,
      }),
    [],
  );
  useEffect(() => {
    lineMaterial.color.copy(color).multiplyScalar(1.4);
    fillMaterial.color.copy(color);
    beamMaterial.color.copy(color);
  }, [color, lineMaterial, fillMaterial, beamMaterial]);

  useFrame((state) => {
    lineMaterial.opacity = 0.55 + Math.sin(state.clock.elapsedTime * 3) * 0.12;
  });

  const ghostCells: [number, number][] = [];
  const columns = new Map<number, { bottom: number; ghostTop: number }>();
  piece.matrix.forEach((row, r) =>
    row.forEach((v, c) => {
      if (!v) return;
      const x = piece.position.x + c;
      const gy = ghostY + r;
      if (gy >= HIDDEN_ROWS) ghostCells.push([x, gy]);
      const col = columns.get(x) ?? { bottom: -1, ghostTop: 99 };
      col.bottom = Math.max(col.bottom, piece.position.y + r);
      col.ghostTop = Math.min(col.ghostTop, gy);
      columns.set(x, col);
    }),
  );
  const distance = ghostY - piece.position.y;

  return (
    <group>
      {distance > 0 &&
        ghostCells.map(([x, y]) => {
          const [wx, wy] = cellToWorld(x, y);
          return (
            <group key={`g-${x}-${y}`} position={[wx, wy, 0]}>
              <lineSegments geometry={cellEdges} material={lineMaterial} dispose={null} />
              <mesh geometry={unitPlane} material={fillMaterial} scale={[0.9, 0.9, 1]} dispose={null} />
            </group>
          );
        })}
      {[...columns.entries()].map(([x, { bottom, ghostTop }]) => {
        const top = Math.max(bottom + 1, HIDDEN_ROWS);
        const height = ghostTop - top;
        if (height <= 0) return null;
        const [wx] = cellToWorld(x, 0);
        const [, wyTop] = cellToWorld(0, top);
        return (
          <mesh
            key={`b-${x}`}
            dispose={null}
            geometry={unitPlane}
            material={beamMaterial}
            position={[wx, wyTop + 0.5 - height / 2, -0.45]}
            scale={[0.7, height, 1]}
          />
        );
      })}
    </group>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Effects: line clears, hard-drop trails, particles
 * ---------------------------------------------------------------------------------------------- */

const MAX_PARTICLES = 900;

const Particles = () => {
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const mesh = useMemo(() => makeInstanced(particleGeometry, material, MAX_PARTICLES), [material]);
  const pool = useMemo(
    () =>
      Array.from({ length: MAX_PARTICLES }, () => ({
        life: 0,
        maxLife: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        size: 0.1,
        gravity: 14,
        color: new THREE.Color(),
      })),
    [],
  );
  const cursor = useRef(0);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    while (particleQueue.length) {
      const spawn = particleQueue.shift()!;
      for (let i = 0; i < spawn.count; i += 1) {
        const p = pool[cursor.current];
        cursor.current = (cursor.current + 1) % MAX_PARTICLES;
        const [minLife, maxLife] = spawn.life ?? [0.6, 1.5];
        p.maxLife = minLife + Math.random() * (maxLife - minLife);
        p.life = p.maxLife;
        p.pos.set(spawn.x + (Math.random() - 0.5) * spawn.spread, spawn.y + (Math.random() - 0.5) * spawn.spread, (Math.random() - 0.5) * 0.6);
        const angle = Math.random() * Math.PI * 2;
        const power = spawn.power * (0.3 + Math.random());
        p.vel.set(Math.cos(angle) * power, Math.sin(angle) * power * 0.6 + spawn.up * Math.random(), Math.random() * power * 0.8);
        if (spawn.drift) p.vel.add(tmpVec.set(spawn.drift.x * (0.6 + Math.random() * 0.8), spawn.drift.y * Math.random(), 0));
        p.gravity = spawn.gravity ?? 14;
        p.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
        p.size = 0.06 + Math.random() * 0.14;
        p.color.copy(spawn.color).lerp(white, Math.random() * 0.5).multiplyScalar(2 + Math.random() * 3);
      }
    }

    let visible = 0;
    for (const p of pool) {
      if (p.life <= 0) continue;
      p.life -= delta;
      p.vel.y -= p.gravity * delta;
      p.vel.multiplyScalar(1 - delta * 0.8);
      p.pos.addScaledVector(p.vel, delta);
      p.rot.x += p.spin.x * delta;
      p.rot.y += p.spin.y * delta;
      p.rot.z += p.spin.z * delta;
      const k = p.life / p.maxLife;
      if (k <= 0.01) continue;
      tmp.position.copy(p.pos);
      tmp.rotation.copy(p.rot);
      tmp.scale.setScalar(p.size * Math.sqrt(k));
      tmp.updateMatrix();
      mesh.setMatrixAt(visible, tmp.matrix);
      mesh.setColorAt(visible, p.color);
      visible += 1;
    }
    mesh.count = visible;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={mesh} />;
};

const LineClearFx = ({ effect }: { effect: LineClearEffect | null }) => {
  const { material } = useMemo(() => makeBlockMaterial(1.5), []);
  const shards = useMemo(() => makeInstanced(blockGeometry, material, BOARD_ROWS * BOARD_COLS), [material]);
  const flashMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [],
  );
  const ringMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#bfefff", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [],
  );
  const flashes = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const active = useRef<LineClearEffect | null>(null);

  useLayoutEffect(() => {
    if (!effect || effect.id === active.current?.id) return;
    active.current = effect;
    const tetris = effect.rows.length === 4;
    const strength = effect.rows.length / 4;
    kick(0.18 + strength * 0.45, 0.4 + strength * 0.8, tetris ? 0.8 : strength * 0.3);
    effect.cells.forEach((cell) => {
      const [x, y] = cellToWorld(cell.x, cell.y);
      particleQueue.push({ x, y, color: pieceColor(cell.type), count: tetris ? 16 : 10, spread: 0.8, power: tetris ? 9 : 6, up: 5 });
    });
    shards.count = effect.cells.length;
    effect.cells.forEach((cell, i) => shards.setColorAt(i, pieceColor(cell.type)));
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
  }, [effect, shards]);

  useFrame(() => {
    const fxState = active.current;
    const t = fxState ? (performance.now() - fxState.timestamp) / 1000 : 99;
    const live = t < 0.5;
    shards.visible = live;
    if (flashes.current) flashes.current.visible = live;
    if (ring.current) ring.current.visible = !!fxState && fxState.rows.length === 4 && t < 0.8;
    if (!fxState || t > 0.8) return;

    const shrink = 1 - easeOutCubic(clamp01((t - 0.04) / 0.26));
    shards.visible = live && shrink > 0.02;
    fxState.cells.forEach((cell, i) => {
      const [x, y] = cellToWorld(cell.x, cell.y);
      const center = (cell.x - BOARD_COLS / 2 + 0.5) / HALF_W;
      tmp.position.set(x + center * t * 0.8, y, t * 2);
      tmp.rotation.set(t * 3 * center, t * 4, 0);
      tmp.scale.setScalar(Math.max(0.02, (t < 0.04 ? 1.08 : 1) * shrink));
      tmp.updateMatrix();
      shards.setMatrixAt(i, tmp.matrix);
    });
    shards.instanceMatrix.needsUpdate = true;

    flashMaterial.opacity = 0.9 * (1 - easeOutCubic(clamp01(t / 0.35)));
    flashes.current?.children.forEach((child, i) => {
      const row = fxState.rows[i];
      child.visible = row !== undefined && row >= HIDDEN_ROWS;
      if (!child.visible) return;
      const [, y] = cellToWorld(0, row);
      child.position.set(0, y, 0.55);
      child.scale.set(BOARD_COLS * (1 + easeOutCubic(clamp01(t / 0.35)) * 0.5), Math.max(0.02, 1 - t * 2.4), 1);
    });

    if (ring.current) {
      const k = easeOutCubic(clamp01(t / 0.8));
      const [, y] = cellToWorld(0, fxState.rows[fxState.rows.length - 1] ?? BOARD_ROWS - 1);
      ring.current.position.set(0, y + 1.5, 0.6);
      ring.current.scale.setScalar(0.5 + k * 20);
      ringMaterial.opacity = (1 - k) * 0.8;
    }
  });

  return (
    <group>
      <primitive object={shards} />
      <group ref={flashes}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} geometry={unitPlane} material={flashMaterial} visible={false} dispose={null} />
        ))}
      </group>
      <mesh ref={ring} material={ringMaterial} visible={false}>
        <ringGeometry args={[0.92, 1, 96]} />
      </mesh>
    </group>
  );
};

/** Deterministic 0..1 noise, so a cell dissolves the same way on every frame. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const PUFFS_PER_CELL = 3;
const STREAKS = 6;
const WIND_BLOCK_TIME = 0.62;
const PUFF_TIME = 0.95;

/**
 * Relax mode: the top rows of the stack come apart like clouds in the wind. A gust sweeps in from the left,
 * every block trembles, then slides off to the right, shrinking and paling into soft puffs of its
 * own colour, while thin streaks of air rush across the well.
 */
const WindFx = ({ wind }: { wind: WindClearEffect | null }) => {
  const { material } = useMemo(() => makeBlockMaterial(0.45), []);
  const blocks = useMemo(() => makeInstanced(blockGeometry, material, BOARD_ROWS * BOARD_COLS), [material]);
  const puffMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        alphaMap: puffTexture ?? undefined,
        toneMapped: false,
      }),
    [],
  );
  const puffs = useMemo(() => makeInstanced(unitPlane, puffMaterial, BOARD_ROWS * BOARD_COLS * PUFFS_PER_CELL), [puffMaterial]);
  const streakMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#cfe6ff",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        alphaMap: streakTexture ?? undefined,
        toneMapped: false,
      }),
    [],
  );
  const streaks = useMemo(() => makeInstanced(unitPlane, streakMaterial, STREAKS), [streakMaterial]);
  const active = useRef<WindClearEffect | null>(null);
  const sparkled = useRef(new Set<number>());

  useLayoutEffect(() => {
    if (!wind) {
      // Back to the menu mid-gust: nothing left to blow away.
      active.current = null;
      return;
    }
    if (wind.id === active.current?.id) return;
    active.current = wind;
    sparkled.current = new Set();
    // A soft swell of light, no shake: nothing went wrong, the well just breathes out.
    kick(0, 0.6, 0);
  }, [wind]);

  useFrame(() => {
    const w = active.current;
    const t = w ? (performance.now() - w.timestamp) / 1000 : 99;
    const live = !!w && t < WIND_HANG + 0.9;
    blocks.visible = live;
    puffs.visible = live;
    streaks.visible = live;
    if (!w || !live) return;

    let blockCount = 0;
    let puffCount = 0;
    w.cells.forEach((cell, i) => {
      const seed = cell.y * BOARD_COLS + cell.x;
      const r1 = hash(seed);
      const r2 = hash(seed + 91);
      const r3 = hash(seed + 177);
      // The gust arrives from the left; higher rows go a little earlier.
      const delay = (cell.x / BOARD_COLS) * 0.36 + (BOARD_ROWS - 1 - cell.y) * 0.03 + r1 * 0.1 + 0.08;
      const k = clamp01((t - delay) / WIND_BLOCK_TIME);
      const [x, y] = cellToWorld(cell.x, cell.y);
      const color = pieceColor(cell.type);

      if (k > 0 && !sparkled.current.has(i)) {
        sparkled.current.add(i);
        particleQueue.push({
          x,
          y,
          color: pieceColor(cell.type, "glow"),
          count: 4,
          spread: 0.7,
          power: 0.6,
          up: 0.4,
          gravity: -0.5,
          drift: { x: 6, y: 0.8 },
          life: [0.7, 1.4],
        });
      }

      // The block: trembles as the gust nears, then lifts off and slides away, fading to nothing.
      if (k < 1) {
        const ease = k * k;
        const anticipation = clamp01(1 - (delay - t) / 0.25);
        const tremble = (k === 0 ? anticipation : 1 - k) * 0.035;
        const now = t * 38 + r2 * 10;
        tmp.position.set(
          x + ease * (4 + r2 * 2) + Math.sin(now) * tremble,
          y + Math.sin(k * Math.PI) * 0.3 + ease * (0.4 + r3 * 0.6) + Math.cos(now * 1.3) * tremble,
          ease * 1.2,
        );
        tmp.rotation.set(ease * (r3 - 0.5) * 1.6, ease * 1.4, -ease * (0.3 + r1 * 0.6));
        // Never a zero scale: it would turn the normals into NaN and bloom would black out the screen.
        tmp.scale.setScalar(Math.max(0.03, 1 - easeOutCubic(k) * 0.97));
        tmp.updateMatrix();
        blocks.setMatrixAt(blockCount, tmp.matrix);
        tmpColor.copy(color).lerp(white, k * 0.55).multiplyScalar(1 + k * 1.6);
        blocks.setColorAt(blockCount, tmpColor);
        blockCount += 1;
      }

      // Its cloud: a few soft puffs that bloom from where the block was and drift downwind.
      for (let j = 0; j < PUFFS_PER_CELL; j += 1) {
        const start = delay + 0.06 + j * 0.13;
        const u = (t - start) / PUFF_TIME;
        if (u <= 0 || u >= 1) continue;
        const rj = hash(seed * 7 + j * 13);
        const travel = easeOutCubic(u);
        tmp.position.set(x + 0.6 + travel * (3.5 + rj * 3) + j * 0.4, y + travel * (0.5 + rj * 0.9) + (rj - 0.5) * 0.4, 0.3 + j * 0.05);
        tmp.rotation.set(0, 0, rj * Math.PI);
        const size = 0.7 + u * (1.4 + rj);
        tmp.scale.set(size * 1.35, size, 1);
        tmp.updateMatrix();
        puffs.setMatrixAt(puffCount, tmp.matrix);
        tmpColor.copy(color).lerp(white, 0.45).multiplyScalar(Math.sin(u * Math.PI) * 0.22);
        puffs.setColorAt(puffCount, tmpColor);
        puffCount += 1;
      }
    });
    blocks.count = blockCount;
    puffs.count = puffCount;
    blocks.instanceMatrix.needsUpdate = true;
    puffs.instanceMatrix.needsUpdate = true;
    if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;

    // Streaks of air rushing across the rows being blown away.
    let streakCount = 0;
    const lowestRow = w.cells.reduce((max, c) => Math.max(max, c.y), 0);
    const [, floorY] = cellToWorld(0, lowestRow);
    for (let j = 0; j < STREAKS; j += 1) {
      const u = (t - j * 0.16) / 0.75;
      if (u <= 0 || u >= 1) continue;
      const rj = hash(j * 31 + 5);
      tmp.position.set(-HALF_W - 3 + easeOutCubic(u) * (BOARD_COLS + 7), floorY + rj * 5.5, 0.7);
      tmp.rotation.set(0, 0, 0.04 + rj * 0.06);
      tmp.scale.set(2.5 + rj * 2.5, 0.05 + rj * 0.04, 1);
      tmp.updateMatrix();
      streaks.setMatrixAt(streakCount, tmp.matrix);
      streaks.setColorAt(streakCount, tmpColor.setScalar(Math.sin(u * Math.PI)));
      streakCount += 1;
    }
    streaks.count = streakCount;
    streakMaterial.opacity = 0.55;
    streaks.instanceMatrix.needsUpdate = true;
    if (streaks.instanceColor) streaks.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={blocks} />
      <primitive object={puffs} />
      <primitive object={streaks} />
    </group>
  );
};

const DropTrail = ({ drop }: { drop: HardDropEffect | null }) => {
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        alphaMap: gradientTexture ?? undefined,
        toneMapped: false,
      }),
    [],
  );
  const group = useRef<THREE.Group>(null);
  const start = useRef(-1e9);

  const columns = useMemo(() => {
    if (!drop) return [];
    const byX = new Map<number, { top: number; bottom: number }>();
    drop.cells.forEach(({ x, fromY, toY }) => {
      const col = byX.get(x) ?? { top: 99, bottom: -1 };
      col.top = Math.min(col.top, Math.max(fromY, HIDDEN_ROWS));
      col.bottom = Math.max(col.bottom, toY);
      byX.set(x, col);
    });
    return [...byX.entries()].filter(([, c]) => c.bottom >= c.top);
  }, [drop]);

  useLayoutEffect(() => {
    if (!drop) return;
    start.current = performance.now();
    material.color.copy(pieceColor(drop.type, "glow")).multiplyScalar(2.2);
    const distance = drop.cells[0] ? drop.cells[0].toY - drop.cells[0].fromY : 0;
    kick(0.12 + Math.min(distance, 18) * 0.012, 0.15, 0);
    drop.cells.forEach(({ x, toY }) => {
      const [wx, wy] = cellToWorld(x, toY);
      particleQueue.push({ x: wx, y: wy - 0.45, color: pieceColor(drop.type, "glow"), count: 3, spread: 0.6, power: 2.5, up: 2 });
    });
  }, [drop, material]);

  useFrame(() => {
    const t = (performance.now() - start.current) / 1000;
    const k = clamp01(t / 0.3);
    if (group.current) {
      group.current.visible = k < 1;
      group.current.children.forEach((child) => {
        child.scale.x = 0.86 * (1 - k * 0.7);
      });
    }
    material.opacity = (1 - k) * 0.8;
  });

  return (
    <group ref={group}>
      {columns.map(([x, { top, bottom }]) => {
        const height = bottom - top + 1;
        const [wx] = cellToWorld(x, 0);
        const [, wyTop] = cellToWorld(0, top);
        return (
          <mesh
            key={`${drop?.id}-${x}`}
            dispose={null}
            geometry={unitPlane}
            material={material}
            position={[wx, wyTop + 0.5 - height / 2, 0.5]}
            scale={[0.86, height, 1]}
          />
        );
      })}
    </group>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Post-processing and tilt
 * ---------------------------------------------------------------------------------------------- */

const Post = () => {
  const offset = useMemo(() => new THREE.Vector2(0, 0), []);
  useFrame(() => {
    const a = fx.aberration * 0.004;
    offset.set(a, a * 0.6);
  });
  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      <Bloom mipmapBlur intensity={1.05} luminanceThreshold={0.82} luminanceSmoothing={0.2} radius={0.72} />
      <ChromaticAberration offset={offset} radialModulation={false} modulationOffset={0} />
      <Vignette eskil={false} offset={0.28} darkness={0.75} />
      <Noise premultiply opacity={0.35} blendFunction={BlendFunction.SOFT_LIGHT} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
    </EffectComposer>
  );
};

const Tilt = ({ children }: { children: ReactNode }) => {
  const group = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const k = 1 - Math.exp(-delta * 3);
    const idle = state.clock.elapsedTime * 0.35;
    g.rotation.y += (state.pointer.x * 0.07 + Math.sin(idle) * 0.015 - g.rotation.y) * k;
    g.rotation.x += (-state.pointer.y * 0.045 + Math.cos(idle * 0.8) * 0.01 - g.rotation.x) * k;
  });
  return <group ref={group}>{children}</group>;
};

/* ------------------------------------------------------------------------------------------------
 * Stage
 * ---------------------------------------------------------------------------------------------- */

export interface NeonStageProps {
  board: Board;
  active: ActivePiece | null;
  ghostY: number;
  effect: LineClearEffect | null;
  lastDrop: HardDropEffect | null;
  wind: WindClearEffect | null;
  phase: GamePhase;
  level: number;
  layout: WellLayout;
}

export const NeonStage = ({ board, active, ghostY, effect, lastDrop, wind, phase, level, layout }: NeonStageProps) => (
  <Canvas
    dpr={[1, 2]}
    gl={{ antialias: false, powerPreference: "high-performance" }}
    camera={{ position: [0, 0, 40], fov: FOV, near: 1, far: 200 }}
    style={{ position: "fixed", inset: 0 }}
  >
    <color attach="background" args={["#010208"]} />
    <fog attach="fog" args={["#02030c", 55, 110]} />
    <CameraRig layout={layout} />
    <Environment resolution={256} frames={1}>
      <Lightformer form="rect" intensity={3} position={[0, 6, 8]} scale={[14, 4, 1]} />
      <Lightformer form="rect" intensity={2.5} color="#4fd8ff" position={[-9, 0, 4]} rotation-y={Math.PI / 2} scale={[20, 3, 1]} />
      <Lightformer form="rect" intensity={2.5} color="#d06bff" position={[9, 0, 4]} rotation-y={-Math.PI / 2} scale={[20, 3, 1]} />
      <Lightformer form="ring" intensity={1.5} position={[0, -6, 6]} scale={4} />
    </Environment>
    <ambientLight intensity={0.25} />
    <directionalLight position={[-4, 10, 12]} intensity={1.6} />
    <pointLight position={[0, -12, 6]} intensity={30} distance={30} color="#6f7dff" />

    <Aurora level={level} />
    <DriftingPieces />
    <Dust />

    <Tilt>
      <Well board={board} phase={phase} />
      <LockedBlocks board={board} effect={effect} wind={wind} phase={phase} />
      {active && phase !== "over" && <GhostAndBeam piece={active} ghostY={ghostY} />}
      {active && phase !== "over" && <ActivePieceMesh piece={active} />}
      <LineClearFx effect={effect} />
      <DropTrail drop={lastDrop} />
      <WindFx wind={wind} />
      <Particles />
    </Tilt>

    <Post />
  </Canvas>
);
