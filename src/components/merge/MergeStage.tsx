"use client";

// React Three Fiber mutates three.js objects (materials, uniforms, instance buffers) every frame by
// design; the React Compiler immutability rule does not model that.
/* eslint-disable react-hooks/immutability */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clamp01, fx, kick, particleQueue } from "@/components/canvas/fx";
import { blockGeometry, cellEdges, gradientTexture, makeBlockMaterial, unitPlane, white } from "@/components/canvas/kit";
import { wake } from "@/components/canvas/pace";
import { type AuroraPalette, StageCanvas } from "@/components/canvas/StageCanvas";
import type { WellLayout } from "@/lib/layout";
import { LAUNCH_ROW, MERGE_COLS, MERGE_ROWS } from "@/lib/merge/constants";
import { isOutgrown } from "@/lib/merge/economy";
import { landingRow, tileLabel } from "@/lib/merge/engine";
import type { Cell, Merge, MergeBoard, Tile } from "@/lib/merge/types";
import { useGraphicsStore } from "@/store/graphicsStore";
import { useMergeStore } from "@/store/mergeStore";
import { cellToWorld, HALF_H, HALF_W, OUTGROWN_COLOR, tileColor, WELL_MIDDLE, WELL_TOP } from "./board";

/** Seconds the consumed blocks take to fly into the one that grows. */
const FLY_TIME = 0.1;

/* Ember tones, so the game looks like its own place next to the blue of Tetris. */
const PALETTES: AuroraPalette[] = [
  ["#b4530a", "#a3195b", "#3b1fa8"],
  ["#0f766e", "#b45309", "#7e22ce"],
  ["#be123c", "#6d28d9", "#c2620c"],
  ["#4d7c0f", "#0e7490", "#a21caf"],
];

/* ------------------------------------------------------------------------------------------------
 * Numbers: one texture and material per number, shared by all blocks that carry it
 * ---------------------------------------------------------------------------------------------- */

const LABEL_PX = 256;
const labelCache = new Map<number, THREE.MeshBasicMaterial>();

const labelMaterial = (exp: number) => {
  const cached = labelCache.get(exp);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = LABEL_PX;
  canvas.height = LABEL_PX;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const text = tileLabel(exp);
  const size = [150, 150, 132, 104, 86, 72][text.length] ?? 72;
  const font = `700 ${size}px "Chakra Petch"`;
  const draw = () => {
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, LABEL_PX, LABEL_PX);
    ctx.font = `${font}, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    // Centre the digits themselves; the font's own middle sits too high.
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = ctx.measureText(text);
    const y = LABEL_PX / 2 + (up - down) / 2;
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, LABEL_PX / 2, y);
    texture.needsUpdate = true;
    wake();
  };
  draw();
  // The web font may still be loading; draw again once it is there.
  void document.fonts?.load(font, text).then(draw);
  // Just under the bloom threshold: a glowing number would blur.
  const material = new THREE.MeshBasicMaterial({ map: texture, color: "#e6e6e6", transparent: true, depthWrite: false });
  labelCache.set(exp, material);
  return material;
};

const colorCache = new Map<number, THREE.Color>();
const colorOf = (exp: number) => {
  let color = colorCache.get(exp);
  if (!color) {
    color = new THREE.Color(tileColor(exp));
    colorCache.set(exp, color);
  }
  return color;
};

const outgrownColor = new THREE.Color(OUTGROWN_COLOR);

/* ------------------------------------------------------------------------------------------------
 * Blocks
 * ---------------------------------------------------------------------------------------------- */

const useTileMaterial = () => {
  const material = useMemo(() => makeBlockMaterial(0).material, []);
  useEffect(() => () => material.dispose(), [material]);
  return material;
};

interface TileMeshProps {
  tile: Tile;
  x: number;
  y: number;
  waiting: boolean;
  /** Its number is no longer dealt: drawn grey. */
  outgrown: boolean;
  aimed: boolean;
  over: boolean;
}

/** One block, from the launch row to the merge that swallows it: it glides wherever its cell is. */
const TileMesh = ({ tile, x, y, waiting, outgrown, aimed, over }: TileMeshProps) => {
  const group = useRef<THREE.Group>(null);
  const material = useTileMaterial();
  const pop = useRef(0);
  const greyness = useRef(0);
  const overAt = useRef<number | null>(null);
  // A block that grows keeps its old number until the others have flown into it.
  const [shownExp, setShownExp] = useState(tile.exp);
  const [wx, wy] = cellToWorld(x, y);

  useEffect(() => {
    if (tile.exp === shownExp) return;
    const id = window.setTimeout(() => {
      setShownExp(tile.exp);
      pop.current = 1;
    }, FLY_TIME * 1000);
    return () => window.clearTimeout(id);
  }, [tile.exp, shownExp]);

  useLayoutEffect(() => {
    group.current?.position.set(wx, wy, 0);
    group.current?.scale.setScalar(0.5);
    // Only where the block first appears; from then on every frame moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    overAt.current = over ? performance.now() : null;
  }, [over]);

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const k = 1 - Math.exp(-delta * 26);
    const t = state.clock.elapsedTime;
    const hover = waiting ? 0.05 + Math.sin(t * 3) * 0.04 : 0;
    g.position.x += (wx - g.position.x) * k;
    g.position.y += (wy + hover - g.position.y) * k;
    pop.current = Math.max(0, pop.current - delta * 5);
    const bump = Math.sin(pop.current * Math.PI) * 0.18;
    g.scale.setScalar(g.scale.x + (1 + bump - g.scale.x) * (1 - Math.exp(-delta * 30)));
    // While a booster is aimed the blocks tremble a little: these can be touched.
    g.rotation.z = aimed ? Math.sin(t * 16 + tile.id * 1.7) * 0.025 : g.rotation.z * (1 - k);

    greyness.current += ((outgrown ? 1 : 0) - greyness.current) * (1 - Math.exp(-delta * 8));
    material.color.copy(colorOf(shownExp)).lerp(outgrownColor, greyness.current);
    if (overAt.current !== null) {
      const fade = clamp01(((performance.now() - overAt.current) / 1000 - (MERGE_ROWS - y) * 0.06) / 0.3);
      const grey = (material.color.r + material.color.g + material.color.b) / 3;
      material.color.lerp(new THREE.Color(grey * 0.3, grey * 0.3, grey * 0.35), fade);
    }
    material.emissive.copy(material.color);
    material.emissiveIntensity = (waiting ? 0.45 : 0.25) + pop.current * 1.6;
  });

  return (
    <group ref={group}>
      <mesh geometry={blockGeometry} material={material} dispose={null} />
      <mesh geometry={unitPlane} material={labelMaterial(shownExp)} position={[0, 0, 0.475]} scale={0.9} dispose={null} />
    </group>
  );
};

/** The blocks a merge swallows: already gone from the board, on their way into the bigger one. */
const FlyingTile = ({ exp, from, to }: { exp: number; from: Cell; to: Cell }) => {
  const group = useRef<THREE.Group>(null);
  const material = useTileMaterial();
  const elapsed = useRef(0);
  const [ax, ay] = cellToWorld(from.x, from.y);
  const [bx, by] = cellToWorld(to.x, to.y);
  useLayoutEffect(() => {
    material.color.copy(colorOf(exp));
    material.emissive.copy(material.color);
    material.emissiveIntensity = 0.5;
  }, [exp, material]);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    elapsed.current += delta;
    const k = clamp01(elapsed.current / FLY_TIME);
    g.visible = k < 1;
    // Slightly behind the block it joins, so the two never fight for the same pixels.
    g.position.set(ax + (bx - ax) * k * k, ay + (by - ay) * k * k, -0.06);
    g.scale.setScalar(1 - 0.2 * k);
  });
  return (
    <group ref={group} position={[ax, ay, -0.06]}>
      <mesh geometry={blockGeometry} material={material} dispose={null} />
      <mesh geometry={unitPlane} material={labelMaterial(exp)} position={[0, 0, 0.475]} scale={0.9} dispose={null} />
    </group>
  );
};

const burst = (x: number, y: number, exp: number, count: number, power: number) => {
  const [wx, wy] = cellToWorld(x, y);
  particleQueue.push({ x: wx, y: wy, color: colorOf(exp), count, spread: 0.8, power, up: 3 });
};

const MergeFx = () => {
  const effect = useMergeStore((s) => s.effect);
  const smash = useMergeStore((s) => s.smash);
  const lastDrop = useMergeStore((s) => s.lastDrop);

  useEffect(() => {
    if (!effect) return;
    const biggest = Math.max(...effect.merges.map((merge) => merge.exp));
    const strength = Math.min(1, effect.chain * 0.15 + Math.max(0, biggest - 5) * 0.06);
    const id = window.setTimeout(() => {
      kick(0.08 + strength * 0.4, 0.15 + strength * 0.7, strength * 0.5);
      effect.merges.forEach(({ at, exp, consumed }) => burst(at.x, at.y, exp, 8 + consumed.length * 6 + effect.chain * 4, 3 + strength * 5));
    }, FLY_TIME * 1000);
    return () => window.clearTimeout(id);
  }, [effect]);

  useEffect(() => {
    if (!smash) return;
    kick(0.5, 0.5, 0.4);
    burst(smash.x, smash.y, smash.exp, 60, 7);
  }, [smash]);

  useEffect(() => {
    if (lastDrop) kick(0.1, 0.08);
  }, [lastDrop]);

  return (
    <group key={effect?.id}>
      {effect?.merges.flatMap(({ at, consumed }: Merge) => consumed.map((cell) => <FlyingTile key={cell.id} exp={cell.exp} from={cell} to={at} />))}
    </group>
  );
};

/* ------------------------------------------------------------------------------------------------
 * The well, the aimed column and the booster's frames
 * ---------------------------------------------------------------------------------------------- */

const slotGeometry = new THREE.PlaneGeometry(0.94, WELL_TOP + HALF_H);

const Well = ({ board, over }: { board: MergeBoard; over: boolean }) => {
  const black = useGraphicsStore((s) => s.black);
  const rails = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1c0d08", emissive: "#ffa04d", emissiveIntensity: 1.3, roughness: 0.3 }), []);
  const danger = useRef<THREE.MeshBasicMaterial>(null);
  const height = useMemo(() => {
    const top = board.findIndex((row, y) => y > LAUNCH_ROW && row.some(Boolean));
    return top < 0 ? 0 : MERGE_ROWS + 1 - top;
  }, [board]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    rails.emissiveIntensity = 1.3 + Math.sin(t * 1.4) * 0.12 + fx.energy * 3;
    if (danger.current) danger.current.opacity = over ? 0 : clamp01(height - MERGE_ROWS + 2) * (0.1 + Math.sin(t * 5) * 0.05);
  });

  const wellHeight = WELL_TOP + HALF_H;
  return (
    <group>
      <mesh visible={!black} position={[0, WELL_MIDDLE, -0.58]} geometry={unitPlane} scale={[MERGE_COLS, wellHeight, 1]} renderOrder={-4}>
        <meshStandardMaterial color="#0c0610" roughness={0.6} metalness={0.2} transparent opacity={0.85} />
      </mesh>
      {/* Five separate slots instead of a grid: here only the column matters. */}
      {Array.from({ length: MERGE_COLS }, (_, x) => (
        <mesh key={x} visible={!black || x % 2 === 0} geometry={slotGeometry} position={[x - HALF_W + 0.5, WELL_MIDDLE, -0.55]} renderOrder={-3}>
          <meshBasicMaterial color="#ffd9b8" transparent opacity={x % 2 ? 0.035 : 0.06} depthWrite={false} />
        </mesh>
      ))}
      <mesh position={[0, WELL_TOP - 1, -0.53]} rotation-z={Math.PI} geometry={unitPlane} scale={[MERGE_COLS, 2, 1]} renderOrder={-2}>
        <meshBasicMaterial ref={danger} color="#ff2350" transparent opacity={0} alphaMap={gradientTexture ?? undefined} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (HALF_W + 0.08), WELL_MIDDLE - 0.04, 0]} material={rails}>
          <boxGeometry args={[0.07, wellHeight + 0.08, 0.96]} />
        </mesh>
      ))}
      <mesh position={[0, -HALF_H - 0.08, 0]} material={rails}>
        <boxGeometry args={[MERGE_COLS + 0.23, 0.07, 0.96]} />
      </mesh>
    </group>
  );
};

/** Shows where the waiting block will land; turns red when it does not fit. */
const Target = ({ board, current, column, outgrown }: { board: MergeBoard; current: Tile; column: number; outgrown: boolean }) => {
  const frame = useMemo(() => new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }), []);
  const beam = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, alphaMap: gradientTexture ?? undefined }),
    [],
  );
  const row = landingRow(board, column, current.exp);
  useLayoutEffect(() => {
    const color = row === null ? new THREE.Color("#ff2350") : (outgrown ? outgrownColor : colorOf(current.exp)).clone().lerp(white, 0.35);
    frame.color.copy(color);
    beam.color.copy(color);
  }, [row, current.exp, outgrown, frame, beam]);
  const [wx, wy] = cellToWorld(column, row ?? LAUNCH_ROW);
  const height = row === null ? WELL_TOP + HALF_H : row - LAUNCH_ROW;
  return (
    <group>
      {height > 0 && <mesh geometry={unitPlane} material={beam} position={[wx, WELL_TOP - height / 2, -0.5]} scale={[0.94, height, 1]} dispose={null} />}
      {row !== null && row > LAUNCH_ROW && <lineSegments geometry={cellEdges} material={frame} position={[wx, wy, 0]} dispose={null} />}
    </group>
  );
};

const Frame = ({ cell, color, strong = false }: { cell: Cell; color: string; strong?: boolean }) => {
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const [wx, wy] = cellToWorld(cell.x, cell.y);
  useFrame((state) => {
    if (material.current) material.current.opacity = strong ? 0.95 : 0.6 + Math.sin(state.clock.elapsedTime * 6) * 0.2;
  });
  return (
    <mesh position={[wx, wy, 0.56]} rotation-z={Math.PI / 4}>
      {/* A ring with four segments is a square frame standing on its corner. */}
      <ringGeometry args={[0.66, strong ? 0.75 : 0.71, 4]} />
      <meshBasicMaterial ref={material} color={color} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Backdrop: numbered blocks drifting far away
 * ---------------------------------------------------------------------------------------------- */

const DRIFTERS = [1, 5, 3, 7, 4, 10, 6].map((exp, i) => ({
  exp,
  x: (i % 2 ? 1 : -1) * (24 + ((i * 7) % 5) * 4),
  y: -18 + i * 6,
  z: -32 - (i % 3) * 8,
  speed: 0.3 + (i % 4) * 0.08,
  scale: 3 + (i % 3) * 0.9,
}));

const Drifters = () => {
  const group = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    group.current?.children.forEach((child, i) => {
      child.position.y += delta * DRIFTERS[i].speed;
      if (child.position.y > 30) child.position.y = -30;
      // Rock instead of spinning, so the number stays in view.
      child.rotation.set(Math.sin(state.clock.elapsedTime * 0.21 + i) * 0.5, Math.sin(state.clock.elapsedTime * 0.17 + i * 2) * 0.6, Math.sin(i * 3) * 0.3);
    });
  });
  return (
    <group ref={group}>
      {DRIFTERS.map(({ exp, x, y, z, scale }) => (
        <group key={exp} position={[x, y, z]} scale={scale}>
          <mesh geometry={blockGeometry} dispose={null}>
            <meshPhysicalMaterial color={tileColor(exp)} roughness={0.4} clearcoat={1} clearcoatRoughness={0.3} transparent opacity={0.4} />
          </mesh>
          <mesh geometry={unitPlane} material={labelMaterial(exp)} position={[0, 0, 0.475]} scale={0.8} dispose={null} />
        </group>
      ))}
    </group>
  );
};

/* ------------------------------------------------------------------------------------------------
 * Stage
 * ---------------------------------------------------------------------------------------------- */

const Blocks = () => {
  const board = useMergeStore((s) => s.board);
  const current = useMergeStore((s) => s.current);
  const column = useMergeStore((s) => s.column);
  const phase = useMergeStore((s) => s.phase);
  const aiming = useMergeStore((s) => s.aiming);
  const picked = useMergeStore((s) => s.picked);
  const cursor = useMergeStore((s) => s.cursor);
  const bestExp = useMergeStore((s) => s.bestExp);
  const over = phase === "over";

  // One flat list keyed by id, so a block keeps its mesh when it leaves the launch row.
  const tiles = board.flatMap((row, y) => row.flatMap((tile, x) => (tile ? [{ tile, x, y, waiting: false }] : [])));
  // While a booster is aimed the waiting block steps aside for the prompt.
  if (current && !aiming) tiles.push({ tile: current, x: column, y: LAUNCH_ROW, waiting: true });

  return (
    <>
      <Well board={board} over={over} />
      {current && !over && !aiming && <Target board={board} current={current} column={column} outgrown={isOutgrown(current.exp, bestExp)} />}
      {tiles.map(({ tile, x, y, waiting }) => (
        <TileMesh key={tile.id} tile={tile} x={x} y={y} waiting={waiting} outgrown={isOutgrown(tile.exp, bestExp)} aimed={!!aiming && !waiting} over={over} />
      ))}
      {aiming && picked && <Frame cell={picked} color="#ffffff" strong />}
      {aiming && <Frame cell={cursor} color={aiming === "hammer" ? "#ff5a6e" : "#5ee7ff"} />}
      <MergeFx />
    </>
  );
};

export const MergeStage = ({ layout }: { layout: WellLayout }) => {
  const still = useMergeStore((s) => s.phase === "paused" || s.phase === "over");
  useEffect(() => useMergeStore.subscribe(() => wake()), []);
  const bestExp = useMergeStore((s) => s.bestExp);
  // New colours in the sky with every other number from 128 up.
  const palette = PALETTES[Math.floor(Math.max(0, bestExp - 5) / 2) % PALETTES.length];
  return (
    <StageCanvas layout={layout} palette={palette} backdrop={<Drifters />} still={still}>
      <Blocks />
    </StageCanvas>
  );
};
