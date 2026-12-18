'use client';

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createInitialSolverState,
  SOIL_SPECS,
  stepSeismicSimulation,
} from '@/lib/physics/seismicEngine';
import { seismicAudio } from '@/lib/audio/seismicAudio';
import { useSeismicStore } from '@/store/useSeismicStore';
import type { MaterialType, SoilType, SolverState } from '@/types/seismic';

export const UNIT_FLOOR_H = 1.15;
const SLAB_W = 4.6;
const SLAB_D = 4.6;
const SLAB_H = 0.22;
const COL_HALF_X = 1.95;
const COL_HALF_Z = 1.95;
const COL_RADIUS = 0.16;
const PENDULUM_LENGTH = 1.65;

const TABLE_HALF_W = 3.9;
const ACTUATOR_ANCHOR_X = 7.2;
const ACTUATOR_REST_LEN = ACTUATOR_ANCHOR_X - TABLE_HALF_W;

const MATERIAL_BASE_HEX: Record<MaterialType, string> = {
  steel: '#64748b',
  concrete: '#94a3b8',
  bamboo: '#b08956',
  masonry: '#a35244',
};

const SOIL_BASE_HEX: Record<SoilType, string> = {
  bedrock: '#2d3748',
  stiff_clay: '#6b4f3a',
  soft_basin: '#23444e',
};

const COLUMN_OFFSETS: ReadonlyArray<[number, number]> = [
  [-COL_HALF_X, -COL_HALF_Z],
  [COL_HALF_X, -COL_HALF_Z],
  [-COL_HALF_X, COL_HALF_Z],
  [COL_HALF_X, COL_HALF_Z],
];

// Pre-allocated colors to avoid per-frame allocations inside useFrame
const COLOR_SAFE_TINT = new THREE.Color('#22c55e');
const COLOR_YIELD = new THREE.Color('#f59e0b');
const COLOR_CRITICAL = new THREE.Color('#ef4444');
const COLOR_WINDOW_CALM = new THREE.Color('#38bdf8');
const COLOR_EMISSIVE_OFF = new THREE.Color('#000000');

function clampVisual(rawMeters: number, scale: number, maxUnits: number): number {
  const scaled = rawMeters * scale;
  return maxUnits * Math.tanh(scaled / maxUnits);
}

interface BuildingAssemblyProps {
  stories: number;
  material: MaterialType;
}

export default function BuildingAssembly({ stories, material }: BuildingAssemblyProps) {
  const buildingConfig = useSeismicStore((s) => s.buildingConfig);
  const selectedQuake = useSeismicStore((s) => s.selectedQuake);
  const waveMode = useSeismicStore((s) => s.waveMode);
  const isRunning = useSeismicStore((s) => s.isRunning);
  const playbackSpeed = useSeismicStore((s) => s.playbackSpeed);
  const resetToken = useSeismicStore((s) => s.resetToken);
  const pushTelemetryFrame = useSeismicStore((s) => s.pushTelemetryFrame);

  // Mutable physics state kept outside React render cycle for 60fps performance
  const solverRef = useRef<SolverState>(createInitialSolverState(stories));
  const hudAccumRef = useRef<number>(0);

  // Imperative Three.js refs
  const shakeTableRef = useRef<THREE.Group | null>(null);
  const leftPistonRef = useRef<THREE.Mesh | null>(null);
  const rightPistonRef = useRef<THREE.Mesh | null>(null);
  const pRingRef = useRef<THREE.Mesh | null>(null);
  const pRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const sRingRef = useRef<THREE.Mesh | null>(null);
  const sRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const floorGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const colStoryGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const colMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const windowMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);

  const tmdPivotRef = useRef<THREE.Group | null>(null);
  const tmdBobMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const baseColorRef = useRef<THREE.Color>(new THREE.Color(MATERIAL_BASE_HEX[material]));
  const tmpColorRef = useRef<THREE.Color>(new THREE.Color());
  const tmpWindowRef = useRef<THREE.Color>(new THREE.Color());

  // Keep soil visual sync lightweight
  const soilColor = SOIL_BASE_HEX[buildingConfig.soil];
  const soilLabel = SOIL_SPECS[buildingConfig.soil].label;

  // Reset solver cleanly whenever resetToken triggers (restart / quake change / soil change)
  useEffect(() => {
    solverRef.current = createInitialSolverState(stories);
    hudAccumRef.current = 0;

    if (shakeTableRef.current) shakeTableRef.current.position.x = 0;
    if (tmdPivotRef.current) tmdPivotRef.current.rotation.z = 0;

    for (let i = 0; i < stories; i++) {
      const fGroup = floorGroupRefs.current[i];
      if (fGroup) fGroup.position.x = 0;

      const cGroup = colStoryGroupRefs.current[i];
      if (cGroup) {
        cGroup.position.x = 0;
        cGroup.rotation.z = 0;
        cGroup.scale.y = 1;
      }

      const cMat = colMatRefs.current[i];
      if (cMat) {
        cMat.color.copy(baseColorRef.current);
        cMat.emissive.copy(COLOR_EMISSIVE_OFF);
        cMat.emissiveIntensity = 0;
      }

      const wMat = windowMatRefs.current[i];
      if (wMat) {
        wMat.color.copy(COLOR_WINDOW_CALM);
        wMat.emissive.copy(COLOR_WINDOW_CALM);
        wMat.emissiveIntensity = 0.25;
      }
    }
  }, [resetToken, stories]);

  // Fade procedural audio cleanly when unmounting (without closing AudioContext)
  useEffect(() => {
    return () => {
      seismicAudio.update(0, 0, 0, false);
    };
  }, []);

  useFrame((_, rawDelta) => {
    if (!isRunning) {
      seismicAudio.update(0, 0, 0, false);
      return;
    }

    const dt = Math.min(rawDelta, 0.033) * playbackSpeed;
    const { nextState, frame } = stepSeismicSimulation(
      solverRef.current,
      buildingConfig,
      selectedQuake,
      waveMode,
      dt
    );
    solverRef.current = nextState;

    // 1. Move shake-table base slab & hydraulic actuators
    const groundVisual = clampVisual(frame.groundDispM, 2.2, 2.2);
    if (shakeTableRef.current) {
      shakeTableRef.current.position.x = groundVisual;
    }

    if (leftPistonRef.current) {
      const leftLen = Math.max(0.6, ACTUATOR_REST_LEN + groundVisual);
      leftPistonRef.current.position.x = (-ACTUATOR_ANCHOR_X + (-TABLE_HALF_W + groundVisual)) * 0.5;
      leftPistonRef.current.scale.y = leftLen / ACTUATOR_REST_LEN;
    }

    if (rightPistonRef.current) {
      const rightLen = Math.max(0.6, ACTUATOR_REST_LEN - groundVisual);
      rightPistonRef.current.position.x = (TABLE_HALF_W + groundVisual + ACTUATOR_ANCHOR_X) * 0.5;
      rightPistonRef.current.scale.y = rightLen / ACTUATOR_REST_LEN;
    }

    // 2. Pulse P-wave (cyan) and S-wave (amber) ground rings
    const pStrength = Math.min(1, Math.abs(frame.groundAccelP) / 3.5);
    if (pRingRef.current && pRingMatRef.current) {
      const pulseScale = 1 + ((frame.timeSec * 2.8) % 1) * 1.45;
      pRingRef.current.scale.set(pulseScale, pulseScale, 1);
      pRingMatRef.current.opacity = pStrength * 0.65 * (1 - ((frame.timeSec * 2.8) % 1));
    }

    const sStrength = Math.min(1, Math.abs(frame.groundAccelS) / 6.5);
    if (sRingRef.current && sRingMatRef.current) {
      const pulseScale = 1 + ((frame.timeSec * 1.45) % 1) * 1.85;
      sRingRef.current.scale.set(pulseScale, pulseScale, 1);
      sRingMatRef.current.opacity = sStrength * 0.72 * (1 - ((frame.timeSec * 1.45) % 1));
    }

    // 3. Update every floor slab, tilted column bay, and stress heatmap color
    let prevVisualX = 0;
    for (let i = 0; i < stories; i++) {
      const floorData = frame.floors[i];
      if (!floorData) continue;

      // Exaggerate elastic motion cleanly while softly clamping extreme collapse drift
      const currVisualX = clampVisual(floorData.displacementM, 1.45, 5.8);

      const fGroup = floorGroupRefs.current[i];
      if (fGroup) {
        fGroup.position.x = currVisualX;
      }

      const cGroup = colStoryGroupRefs.current[i];
      if (cGroup) {
        const dx = currVisualX - prevVisualX;
        const colLength = Math.hypot(dx, UNIT_FLOOR_H);
        cGroup.position.x = (prevVisualX + currVisualX) * 0.5;
        cGroup.rotation.z = -Math.atan2(dx, UNIT_FLOOR_H);
        cGroup.scale.y = colLength / UNIT_FLOOR_H;
      }

      // Stress color interpolation: Base/Safe -> Yield Amber -> Critical Crimson
      const s = floorData.stressNormalized;
      const cMat = colMatRefs.current[i];
      const wMat = windowMatRefs.current[i];
      if (cMat) {
        if (s < 0.4) {
          tmpColorRef.current.copy(baseColorRef.current);
          cMat.emissive.copy(COLOR_EMISSIVE_OFF);
          cMat.emissiveIntensity = 0;
        } else if (s < 0.75) {
          const t = (s - 0.4) / 0.35;
          tmpColorRef.current.lerpColors(COLOR_SAFE_TINT, COLOR_YIELD, t);
          cMat.emissive.copy(COLOR_YIELD);
          cMat.emissiveIntensity = t * 0.25;
        } else {
          const t = Math.min(1, (s - 0.75) / 0.35);
          tmpColorRef.current.lerpColors(COLOR_YIELD, COLOR_CRITICAL, t);
          cMat.emissive.copy(COLOR_CRITICAL);
          cMat.emissiveIntensity = 0.25 + t * 0.85;
        }
        cMat.color.copy(tmpColorRef.current);
      }

      if (wMat) {
        if (s < 0.6) {
          tmpWindowRef.current.copy(COLOR_WINDOW_CALM);
          wMat.emissiveIntensity = 0.28;
        } else if (s < 1.0) {
          const t = (s - 0.6) / 0.4;
          tmpWindowRef.current.lerpColors(COLOR_WINDOW_CALM, COLOR_YIELD, t);
          wMat.emissiveIntensity = 0.3 + t * 0.45;
        } else {
          tmpWindowRef.current.copy(COLOR_CRITICAL);
          wMat.emissiveIntensity = 0.85;
        }
        wMat.color.copy(tmpWindowRef.current);
        wMat.emissive.copy(tmpWindowRef.current);
      }

      prevVisualX = currVisualX;
    }

    // 4. Swing Taipei 101-style Roof Tuned Mass Damper (anti-phase pendulum)
    if (tmdPivotRef.current && buildingConfig.tmdEnabled) {
      const clampedTmd = Math.max(-1.45, Math.min(1.45, frame.tmdDisplacementM * 1.15));
      const sinTheta = Math.max(-0.88, Math.min(0.88, clampedTmd / PENDULUM_LENGTH));
      tmdPivotRef.current.rotation.z = Math.asin(sinTheta);
    }

    if (tmdBobMatRef.current && buildingConfig.tmdEnabled) {
      const activeEnergy = Math.min(1, Math.abs(frame.tmdDisplacementM) / 0.8);
      tmdBobMatRef.current.emissiveIntensity = 0.3 + activeEnergy * 0.85;
    }

    // 5. Feed procedural Web Audio seismic synthesizer
    seismicAudio.update(
      frame.groundAccelP,
      frame.groundAccelS,
      frame.maxStressNormalized,
      isRunning
    );

    // 6. Throttle telemetry push to Zustand store (~15 Hz) so React HUD stays silky
    hudAccumRef.current += dt;
    if (hudAccumRef.current >= 0.066) {
      pushTelemetryFrame(frame);
      hudAccumRef.current = 0;
    }
  });

  const floorIndices = Array.from({ length: stories }, (_, idx) => idx);
  const tmdBobRadius = 0.36 + buildingConfig.tmdMassRatio * 3.8; // scales visibly with mass ratio

  return (
    <group>
      {/* Fixed Ground Hydraulic Anchor Blocks */}
      <mesh position={[-ACTUATOR_ANCHOR_X - 0.5, -0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 1.35, 3.2]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.35} />
      </mesh>
      <mesh position={[ACTUATOR_ANCHOR_X + 0.5, -0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 1.35, 3.2]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.35} />
      </mesh>

      {/* Left Hydraulic Actuator Rod */}
      <mesh
        ref={leftPistonRef}
        position={[-(ACTUATOR_ANCHOR_X + TABLE_HALF_W) * 0.5, -0.45, 0]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
      >
        <cylinderGeometry args={[0.18, 0.18, ACTUATOR_REST_LEN, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.22} />
      </mesh>

      {/* Right Hydraulic Actuator Rod */}
      <mesh
        ref={rightPistonRef}
        position={[(ACTUATOR_ANCHOR_X + TABLE_HALF_W) * 0.5, -0.45, 0]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
      >
        <cylinderGeometry args={[0.18, 0.18, ACTUATOR_REST_LEN, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.22} />
      </mesh>

      {/* P-Wave & S-Wave Ground Pulse Rings (fixed beneath shake-table) */}
      <mesh ref={pRingRef} position={[0, -0.95, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.9, 4.3, 64]} />
        <meshBasicMaterial
          ref={pRingMatRef}
          color="#22d3ee"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={sRingRef} position={[0, -0.96, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4.4, 5.1, 64]} />
        <meshBasicMaterial
          ref={sRingMatRef}
          color="#f59e0b"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Oscillating Shake-Table Reference Frame (ground + building shear relative to it) */}
      <group ref={shakeTableRef}>
        {/* Steel Shake-Table Platter */}
        <mesh position={[0, -0.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[TABLE_HALF_W * 2, 0.55, 7.2]} />
          <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.45} />
        </mesh>

        {/* Soil Stratum Block (colored dynamically by selected soil type) */}
        <mesh position={[0, -0.09, 0]} receiveShadow name={soilLabel}>
          <boxGeometry args={[6.4, 0.18, 6.4]} />
          <meshStandardMaterial color={soilColor} roughness={0.88} metalness={0.05} />
        </mesh>

        {/* Continuous Multi-Story Shear Columns (each bay tilts smoothly between floor i-1 and i) */}
       {/* Continuous Multi-Story Shear Columns (each bay tilts smoothly between floor i-1 and i) */}
        {floorIndices.map((i) => (
          <group
            key={`cols-${i}`}
            ref={(el) => {
              colStoryGroupRefs.current[i] = el;
            }}
            position={[0, i * UNIT_FLOOR_H + UNIT_FLOOR_H * 0.5, 0]}
          >
            {COLUMN_OFFSETS.map(([cx, cz], colIdx) => (
              <ColumnWithSharedMat
                key={`c-${i}-${colIdx}`}
                position={[cx, 0, cz]}
                radius={COL_RADIUS}
                height={UNIT_FLOOR_H}
                materialHex={MATERIAL_BASE_HEX[material]}
                isFirst={colIdx === 0}
                onMatReady={(mat) => {
                  colMatRefs.current[i] = mat;
                }}
                sharedMatRef={colMatRefs}
                storyIndex={i}
              />
            ))}
          </group>
        ))}

        {/* Floor Slabs & Illuminated Curtain-Wall Windows */}
        {floorIndices.map((i) => {
          const isRoof = i === stories - 1;
          return (
            <group
              key={`slab-${i}`}
              ref={(el) => {
                floorGroupRefs.current[i] = el;
              }}
              position={[0, (i + 1) * UNIT_FLOOR_H, 0]}
            >
              {/* Structural Floor Slab */}
              <mesh castShadow receiveShadow>
                <boxGeometry args={[SLAB_W, SLAB_H, SLAB_D]} />
                <meshStandardMaterial
                  color={MATERIAL_BASE_HEX[material]}
                  metalness={material === 'steel' ? 0.6 : 0.15}
                  roughness={material === 'bamboo' ? 0.68 : 0.45}
                />
              </mesh>

              {/* Glowing Perimeter Facade Strip (reflects real-time floor stress) */}
              <mesh position={[0, -UNIT_FLOOR_H * 0.34, 0]}>
                <boxGeometry args={[SLAB_W - 0.55, UNIT_FLOOR_H * 0.36, SLAB_D - 0.55]} />
                <meshStandardMaterial
                  ref={(el) => {
                    windowMatRefs.current[i] = el;
                  }}
                  color="#38bdf8"
                  emissive="#38bdf8"
                  emissiveIntensity={0.28}
                  transparent
                  opacity={0.42}
                  roughness={0.2}
                  metalness={0.35}
                />
              </mesh>

              {/* Roof-Mounted Tuned Mass Damper (TMD) Open Gantry & Pendulum */}
              {isRoof && buildingConfig.tmdEnabled && (
                <group position={[0, SLAB_H * 0.5, 0]}>
                  {/* 4 Open Gantry Support Posts */}
                  {[
                    [-1.65, -1.35],
                    [1.65, -1.35],
                    [-1.65, 1.35],
                    [1.65, 1.35],
                  ].map(([gx, gz], idx) => (
                    <mesh key={`gantry-${idx}`} position={[gx, 1.25, gz]} castShadow>
                      <boxGeometry args={[0.14, 2.5, 0.14]} />
                      <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
                    </mesh>
                  ))}

                  {/* Overhead Steel Crossbeam Truss */}
                  <mesh position={[0, 2.5, 0]} castShadow>
                    <boxGeometry args={[3.6, 0.22, 2.95]} />
                    <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.28} />
                  </mesh>

                  {/* Pivoting Golden-Amber TMD Pendulum */}
                  <group ref={tmdPivotRef} position={[0, 2.4, 0]}>
                    {/* Steel Hanger Cable */}
                    <mesh position={[0, -PENDULUM_LENGTH * 0.5, 0]}>
                      <cylinderGeometry args={[0.045, 0.045, PENDULUM_LENGTH, 12]} />
                      <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
                    </mesh>
                    {/* Heavy Damper Mass Sphere */}
                    <mesh position={[0, -PENDULUM_LENGTH, 0]} castShadow>
                      <sphereGeometry args={[tmdBobRadius, 32, 32]} />
                      <meshStandardMaterial
                        ref={tmdBobMatRef}
                        color="#f59e0b"
                        emissive="#d97706"
                        emissiveIntensity={0.35}
                        metalness={0.88}
                        roughness={0.18}
                      />
                    </mesh>
                  </group>
                </group>
              )}
            </group>
          );
        })}
      </group>
    </group>
  );
}

/**
 * Tiny helper so we cleanly share one MeshStandardMaterial across all 4 corner
 * columns of a single floor story (1 material per floor instead of 4).
 */
interface ColumnWithSharedMatProps {
  position: [number, number, number];
  radius: number;
  height: number;
  materialHex: string;
  isFirst: boolean;
  onMatReady: (mat: THREE.MeshStandardMaterial | null) => void;
  sharedMatRef: React.MutableRefObject<Array<THREE.MeshStandardMaterial | null>>;
  storyIndex: number;
}

function ColumnWithSharedMat({
  position,
  radius,
  height,
  materialHex,
  isFirst,
  onMatReady,
  sharedMatRef,
  storyIndex,
}: ColumnWithSharedMatProps) {
  const meshRef = useRef<THREE.Mesh | null>(null);

  useEffect(() => {
    const mat = sharedMatRef.current[storyIndex];
    if (!isFirst && meshRef.current && mat) {
      meshRef.current.material = mat;
    }
  });

  if (isFirst) {
    return (
      <mesh ref={meshRef} position={position} castShadow>
        <cylinderGeometry args={[radius, radius, height, 12]} />
        <meshStandardMaterial
          ref={onMatReady}
          color={materialHex}
          metalness={0.45}
          roughness={0.38}
        />
      </mesh>
    );
  }

  return (
    <mesh ref={meshRef} position={position} castShadow>
      <cylinderGeometry args={[radius, radius, height, 12]} />
      <meshStandardMaterial color={materialHex} metalness={0.45} roughness={0.38} />
    </mesh>
  );
}