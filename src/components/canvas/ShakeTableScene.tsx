'use client';

import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import { useSeismicStore } from '@/store/useSeismicStore';
import BuildingAssembly, { UNIT_FLOOR_H } from './BuildingAssembly';

function DynamicCameraRig({ stories }: { stories: number }) {
  const { camera } = useThree();

  useEffect(() => {
    const height = stories * UNIT_FLOOR_H;
    const dist = Math.max(16, height * 1.45 + 6);
    camera.position.set(dist * 0.72, Math.max(6, height * 0.62), dist * 0.88);
    camera.updateProjectionMatrix();
  }, [stories, camera]);

  const targetY = Math.max(2.2, stories * UNIT_FLOOR_H * 0.48);

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.06}
      target={[0, targetY, 0]}
      minDistance={7}
      maxDistance={65}
      maxPolarAngle={Math.PI * 0.49}
    />
  );
}

export default function ShakeTableScene() {
  const stories = useSeismicStore((s) => s.buildingConfig.stories);
  const material = useSeismicStore((s) => s.buildingConfig.material);
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#080d16] text-slate-300">
        <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-6 text-center">
          <p className="text-sm font-semibold text-amber-400">WebGL context lost</p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-3 rounded-lg bg-cyan-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-cyan-500"
          >
            Reload 3D Viewport
          </button>
        </div>
      </div>
    );
  }

  return (
<Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ fov: 42, near: 0.1, far: 160, position: [14, 9, 18] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          setContextLost(true);
        });
      }}
      className="h-full w-full"
    >
      <color attach="background" args={['#080d16']} />
      <fog attach="fog" args={['#080d16', 32, 95]} />

      {/* 100% Offline Procedural 3-Point Engineering Studio Lighting */}
      <ambientLight intensity={0.45} />
      <hemisphereLight args={['#bae6fd', '#0f172a', 0.6]} />
      <directionalLight
        position={[18, 28, 20]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={32}
        shadow-camera-bottom={-8}
      />
      <directionalLight position={[-14, 10, -12]} intensity={0.55} color="#38bdf8" />
      <directionalLight position={[10, 6, -16]} intensity={0.35} color="#f59e0b" />

      {/* Engineering Floor Grid */}
      <Grid
        position={[0, -0.98, 0]}
        args={[80, 80]}
        cellSize={1.5}
        cellThickness={0.6}
        cellColor="#1e293b"
        sectionSize={6}
        sectionThickness={1.2}
        sectionColor="#0e7490"
        fadeDistance={55}
        fadeStrength={1.2}
        infiniteGrid
      />

      {/* Keyed by stories & material so React cleanly disposes & rebuilds geometry on change */}
      <BuildingAssembly key={`${stories}-${material}`} stories={stories} material={material} />

      <DynamicCameraRig stories={stories} />
    </Canvas>
  );
}