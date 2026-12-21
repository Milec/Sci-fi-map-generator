# Aether — Sci-Fi Galaxy Map & History Generator

**Live Website:** [https://milec.github.io/Sci-fi-map-generator/](https://milec.github.io/Sci-fi-map-generator/)

An Azgaar-inspired interactive sci-fi galaxy map generator and procedural galactic history simulator built with **Vite + React + TypeScript**.

## Key Features

- **Gravitational Vector Galaxy Formation (`src/sim/gravity.ts`)**
  - Simulates proto-stars under a central supermassive black hole, dark matter halo potential, logarithmic spiral/bar/ring density waves, and local particle-mesh self-gravity clumping.
  - Supports **Grand Spiral**, **Barred Spiral**, **Resonant Ring**, **Elliptical Halo**, and **Colliding Galaxies** presets.
  - Includes a **Replay Gravity Formation** animation and a toggleable **Gravity Vector Field** overlay.
- **Exact 5-Tier Galactic Hierarchy (`src/sim/hierarchy.ts`)**
  - **Galaxy → 4 Quadrants → Super Sectors → Sectors → Sub-Sectors → Star Systems**
  - Watertight hierarchical Voronoi subdivision via Sutherland–Hodgman half-plane clipping and k-means clustering over the gravity-simulated star distribution.
  - Zoom-adaptive Level of Detail (LOD) borders & labels + collapsible **5-Tier Galactic Atlas** tree.
- **Procedural History Simulation (`src/sim/history.ts`)**
  - Starts at **Year 0 (Galactic Coalescence)**, simulates **abiogenesis and evolution** on eligible habitable worlds, progresses sapient species through **Stone → Bronze → Industrial → Atomic → Early Space → FTL**, and simulates **empire founding, hyperlane exploration, colonization, diplomacy, wars, megastructures, schisms, and fallen empires**.
  - Interactive **Timeline Scrubber** (Play/Pause/Scrub Year 0–4000) and searchable **Galactic Chronicle & Legends** drawer.
- **System Drill-Down (`src/components/SystemModal.tsx`)**
  - Double-click any star system (or click *Open System Orbital View*) to inspect its spectral class, orbital diagram, planets, biomes, habitability, moons, anomalies, biosphere/tech stage, and orbital installations.
- **Map Editor & Export (`src/export/exporters.ts`)**
  - Rename & add lore to any Quadrant, Super Sector, Sector, Sub-Sector, Star System, Planet, or Empire.
  - Paint empire territories onto star systems, create custom empires, and add/remove hyperlanes.
  - Save/Load `.json` galaxy files, export `.png` snapshots, and export layered `.svg` vector maps.

## Getting Started

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run build
```
