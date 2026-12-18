'use client';

import React from 'react';
import dynamic from 'next/dynamic';

const ShakeTableScene = dynamic(() => import('./ShakeTableScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#080d16] text-slate-400">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent" />
        <p className="text-xs font-medium tracking-wider uppercase">Initializing 3D Shake-Table...</p>
      </div>
    </div>
  ),
});

interface BoundaryState {
  hasError: boolean;
}

class WebGLErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  public state: BoundaryState = { hasError: false };

  public static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#080d16] text-slate-300">
          <div className="max-w-sm rounded-xl border border-rose-500/40 bg-slate-900/90 p-5 text-center">
            <h2 className="text-sm font-semibold text-rose-400">3D Renderer Unavailable</h2>
            <p className="mt-1.5 text-xs text-slate-400">
              Hardware acceleration or WebGL appears disabled in this browser window. Enable WebGL and refresh.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function ShakeTableViewport() {
  return (
    <WebGLErrorBoundary>
      <div className="h-full w-full">
        <ShakeTableScene />
      </div>
    </WebGLErrorBoundary>
  );
}