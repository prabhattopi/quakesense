# QuakeSense — 3D Seismic Wave & Structural Resonance Lab

<p align="center">
  <img src="./docs/quakesense_thumbnail.png" alt="QuakeSense — 3D Seismic Wave & Structural Resonance Lab" width="840" />
</p>

An interactive browser-based shake-table simulator for **STEM for Tomorrow 2026** (*Engineering & Infrastructure* / *Mathematics & Physics*). QuakeSense streams live **USGS M5.0+ earthquake metadata** onto a real-time 3D multi-story shear frame, solves coupled structural dynamics with a **4th-order Runge-Kutta (RK4)** integrator, visualizes inter-story drift and **Tuned Mass Damper (TMD)** mitigation, sonifies seismic waves via the **Web Audio API**, and generates structural failure diagnostics with **Google Gemini AI**.

- **Repository:** https://github.com/prabhattopi/quakesense
- **Live Demo:** https://quakesense-phi.vercel.app

---

## Key Features

- **Real-Time MDOF Structural Solver:** Coupled mass-spring-damper physics across 3–20 stories (`Steel`, `Reinforced Concrete`, `Engineered Bamboo-Composite`, `Unreinforced Brick Masonry`).
- **Den Hartog Roof Tuned Mass Damper (TMD):** Toggleable overhead pendulum with adjustable mass ratio ($\mu = 1\%–8\%$) tuned to counter the structure's fundamental natural frequency ($f_n$).
- **Live USGS Earthquake Hazards Feed + Benchmarks:** Fetches recent global M5.0+ events directly from the public USGS GeoJSON API with timeout handling and curated historical benchmarks (`1985 Mexico City`, `1995 Kobe`, `2011 Tohoku`, `2015 Gorkha`, `2023 Turkey-Syria`).
- **Soil Amplification & Wave Isolation:** Compare `Hard Granite Bedrock`, `Alluvial Stiff Clay`, and `Soft Lakebed Basin`, and isolate `P-Wave`, `S-Wave`, or `P + S` ground excitation.
- **Dual-Trace Seismograph & Stress Heatmap:** High-DPI live oscilloscope tracking P/S acceleration, inter-story drift against Yield/Collapse thresholds, and resonance proximity ($f_{eq}/f_n$).
- **Procedural Seismic Sonification:** Zero-asset Web Audio API synthesizer converting P-waves, S-waves, and yield stress into real-time audio telemetry.
- **AI Structural Failure Analyst:** Secure server-side `/api/analyze` route powered by `@google/genai` (`gemini-3.5-flash-lite` / `gemini-3.8-flash`) with a deterministic modal-physics fallback when no API key is configured.

---

## System Architecture

```mermaid
flowchart LR
    USGS["USGS GeoJSON API (M5.0+ Live)"] --> Service["USGS Client + Historical Fallbacks"]
    Service --> Store["Zustand Global Store"]
    Store --> Solver["RK4 MDOF + TMD Physics Engine"]
    Solver --> Scene["3D Shake-Table (R3F / Three.js)"]
    Solver --> Audio["Web Audio Seismic Synth"]
    Solver --> Scope["Dual-Trace Seismograph"]
    Store --> API["Next.js Route (/api/analyze)"]
    API --> Gemini["Google Gemini AI"]
    API --> Fallback["Deterministic Modal Fallback"]
```

---

## STEM & Mathematical Model

Each floor $i \in \{1, \dots, N\}$ is modeled as a coupled horizontal shear degree of freedom driven by base ground acceleration $\ddot{u}_g(t)$:

$$m_i \ddot{x}_i + c_i(\dot{x}_i - \dot{x}_{i-1}) - c_{i+1}(\dot{x}_{i+1} - \dot{x}_i) + k_i(x_i - x_{i-1}) - k_{i+1}(x_{i+1} - x_i) = -m_i \ddot{u}_g(t)$$

When the roof Tuned Mass Damper (mass ratio $\mu = m_d / M_{\text{total}}$) is enabled, parameters follow Den Hartog optimal tuning:

$$f_{\text{opt}} = \frac{f_n}{1 + \mu}, \qquad \zeta_{\text{opt}} = \sqrt{\frac{3\mu}{8(1 + \mu)}}$$

**Sample Verification (10-story Steel Frame, Soft Lakebed Basin, M 7.4 lab test, $f_n = 1.026\text{ Hz}$, resonance ratio $= 0.96$):**
- **TMD Disabled:** Peak inter-story drift reached **17.23%**
- **TMD Enabled ($\mu = 4.0\%$):** Peak inter-story drift dropped to **4.66%** (~**73% drift reduction**)

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Framework & Runtime | Next.js `16.5.1` (App Router, Turbopack), React `19`, TypeScript |
| 3D Graphics | Three.js `0.187.0`, `@react-three/fiber` `9.8.2`, `@react-three/drei` `10.7.9` |
| State & UI | Zustand, Tailwind CSS, Lucide React |
| Scientific Data | USGS Earthquake Hazards FDSNWS GeoJSON API |
| Audio | Web Audio API (procedural brown-noise & oscillator synthesis) |
| AI Analysis | `@google/genai` (`gemini-3.5-flash-lite` / `gemini-3.8-flash`) |
| Deployment | Vercel |

---

## Local Development

```bash
git clone [https://github.com/prabhattopi/quakesense.git](https://github.com/prabhattopi/quakesense.git)
cd quakesense
npm install
cp .env.example .env.local
```

Add a free Google AI Studio key to `.env.local` (optional — the app automatically falls back to deterministic modal-physics analysis without one):

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

Run the development server:

```bash
npm run dev
```

Verify TypeScript and physics unit tests directly:

```bash
npx tsc --noEmit
npm run build
```

---

## Educational Disclaimer & Acknowledgments

- **Simulation Disclaimer:** Seismic attenuation curves, soil basin parameters, and structural collapse limits are simplified educational models. QuakeSense is designed for interactive learning and demonstration, not certified civil/structural engineering design or hazard assessment.
- **External Data & APIs:** Live earthquake event metadata provided by the public [USGS Earthquake Hazards Program API](https://earthquake.usgs.gov/fdsnws/event/1/).
- **AI Assistance:** Uses Google Gemini (`@google/genai`) for runtime structural failure commentary. Development assistance was provided by AI coding tools for architecture scaffolding, physics debugging, and documentation review.