"use client";

// React Three Fiber mutates three.js objects (materials, uniforms, instance buffers) every frame by
// design; the React Compiler immutability rule does not model that.
/* eslint-disable react-hooks/immutability */

import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { Bloom, ChromaticAberration, EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import type { WellLayout } from "@/lib/layout";
import { useGraphicsStore } from "@/store/graphicsStore";
import { fx, particleQueue } from "./fx";
import { makeInstanced, tmp, unitPlane, white } from "./kit";
import { frameGap, onWake, wake } from "./pace";

const FOV = 30;
const particleGeometry = new THREE.BoxGeometry(1, 1, 1);
const tmpVec = new THREE.Vector3();

/** The three colours the aurora is mixed from. */
export type AuroraPalette = [string, string, string];

/* ------------------------------------------------------------------------------------------------
 * Frame pacing: draws the scene as often as it needs, see pace.ts
 * ---------------------------------------------------------------------------------------------- */

const FramePacer = ({ still }: { still: boolean }) => {
  const { advance, gl, size } = useThree();
  // The scene's own clock, in seconds. It stands still while nothing is drawn, so nothing jumps after.
  const time = useRef(0);
  const last = useRef(0);

  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      raf = 0;
      const gap = frameGap(now, still, useGraphicsStore.getState().smooth);
      if (gap === null) return;
      // Booked before drawing: a wake() from inside the frame must not start a second loop.
      raf = requestAnimationFrame(loop);
      if (now - last.current >= gap) {
        time.current += Math.min((now - last.current) / 1000, 0.1);
        last.current = now;
        advance(time.current);
      }
    };
    const start = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const off = onWake(start);
    const onEvent = () => wake();
    const canvas = gl.domElement;
    // The scene tilts after the mouse, except behind a paused game.
    if (!still) window.addEventListener("pointermove", onEvent, { passive: true });
    document.addEventListener("visibilitychange", onEvent);
    canvas.addEventListener("webglcontextrestored", onEvent);
    // Also covers a new size, which clears the canvas.
    wake();
    return () => {
      off();
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onEvent);
      document.removeEventListener("visibilitychange", onEvent);
      canvas.removeEventListener("webglcontextrestored", onEvent);
    };
  }, [still, advance, gl, size]);

  return null;
};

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
 * Backdrop: slow aurora and dust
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
  uniform float uPlain;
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
    // Without post-processing nothing else darkens the sky and its corners.
    col *= mix(1.0, 0.32 * (1.0 - smoothstep(0.3, 0.85, length(vUv - 0.5))), uPlain);
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
    // Both do nothing under post-processing, which does the same for the whole picture.
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const Aurora = ({ palette, plain }: { palette: AuroraPalette; plain: boolean }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const { camera, size } = useThree();
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uAspect: { value: 1 },
      uPlain: { value: 0 },
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uC: { value: new THREE.Color() },
    }),
    [],
  );
  const targets = useMemo(() => [new THREE.Color(), new THREE.Color(), new THREE.Color()], []);

  useEffect(() => {
    palette.forEach((hex, i) => targets[i].set(hex));
  }, [palette, targets]);

  useFrame((state, delta) => {
    const depth = 60;
    const cam = camera as THREE.PerspectiveCamera;
    const height = 2 * (cam.position.z + depth) * Math.tan((FOV * Math.PI) / 360);
    mesh.current?.position.set(cam.position.x, cam.position.y, -depth);
    mesh.current?.scale.set(height * (size.width / size.height) * 1.1, height * 1.1, 1);
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uEnergy.value = fx.energy;
    uniforms.uPlain.value = plain ? 1 : 0;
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
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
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

/* ------------------------------------------------------------------------------------------------
 * Particles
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
    if (visible) wake(200);
    mesh.count = visible;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={mesh} />;
};

/* ------------------------------------------------------------------------------------------------
 * Post-processing and tilt
 * ---------------------------------------------------------------------------------------------- */

const Post = () => {
  const offset = useMemo(() => new THREE.Vector2(0, 0), []);
  // The composer only notices a new size, not a new resolution, so it is built again for one.
  const dpr = useThree((state) => state.viewport.dpr);
  useFrame(() => {
    const a = fx.aberration * 0.004;
    offset.set(a, a * 0.6);
  });
  return (
    <EffectComposer key={dpr} multisampling={4} enableNormalPass={false}>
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

export interface StageCanvasProps {
  layout: WellLayout;
  /** Colours of the aurora; it drifts to new ones when they change. */
  palette: AuroraPalette;
  /** Drawn far behind the well, outside the tilt. */
  backdrop?: ReactNode;
  /** Nothing moves (paused or over): the last frame stays on the screen and drawing stops. */
  still: boolean;
  children: ReactNode;
}

/** The scene both games play in: camera, light, backdrop, particles and post-processing. */
export const StageCanvas = ({ layout, palette, backdrop, still, children }: StageCanvasProps) => {
  const { glow, sharp, black } = useGraphicsStore();

  useEffect(() => useGraphicsStore.subscribe(() => wake()), []);
  // For the parts of the page that are plain CSS, see globals.css.
  useEffect(() => {
    document.documentElement.dataset.glow = String(glow);
    document.documentElement.dataset.black = String(black);
  }, [glow, black]);

  return (
    <Canvas
      // Antialiasing can only be chosen when the canvas is created; with effects the composer does it.
      key={glow ? "glow" : "plain"}
      frameloop="never"
      dpr={[1, sharp ? 2 : 1.25]}
      gl={{ antialias: !glow, toneMapping: THREE.NeutralToneMapping, powerPreference: glow ? "high-performance" : "low-power" }}
      camera={{ position: [0, 0, 40], fov: FOV, near: 1, far: 200 }}
      style={{ position: "fixed", inset: 0 }}
    >
      <color attach="background" args={[black ? "#000000" : "#010208"]} />
      <fog attach="fog" args={["#02030c", 55, 110]} />
      <FramePacer still={still} />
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

      {!black && (
        <>
          <Aurora palette={palette} plain={!glow} />
          {backdrop}
          <Dust />
        </>
      )}

      <Tilt>
        {children}
        <Particles />
      </Tilt>

      {glow && <Post />}
    </Canvas>
  );
};
