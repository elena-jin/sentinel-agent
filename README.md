# Pelagia South

Pelagia South is an Antarctic and Southern Ocean Earth intelligence demo for the TCC AI Agent Challenge.

## What it does

- renders a cinematic 3D polar Earth experience centered on Antarctica
- simulates satellite-derived layers for Sentinel-2 RGB, phytoplankton indicators, sea ice, seascapes, and change detection
- demonstrates an AI agent workflow that detects environmental change, retrieves imagery, analyzes signals, and emits a concise insight card
- frames the value for fisheries forecasting, ecosystem monitoring, climate research, and environmental risk teams

## Running

```bash
node server.mjs
```

Then open `http://localhost:4173`.

## Notes

- Three.js and Zustand are loaded from CDN at runtime in the browser.
- The satellite overlays are procedurally rendered so the demo remains self-contained in this workspace.
