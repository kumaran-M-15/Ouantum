# QUANTUM — Structural Health Digital Twin NDT Platform

This is a high-fidelity web-based prototype implementing a real-time **Kalman Fusion Engine** for concrete Non-Destructive Testing (NDT). It merges point-based Rebound Hammer (RH) readings and surface-level Computer Vision (CV) defects onto a spatial 3D structural model.

## Features Implemented
1. **Mathematical Fusion Engine (`kalman.js`)**: Implements Formulas 1–11 from the OUANTUM R&D methodology report, including:
   - Angle orientation correction for Rebound Hammer.
   - Compressive strength estimation ($f_{ck}$).
   - Crack Severity Index ($CSI$) derived from GSD and camera parameters.
   - Discrete Asynchronous Kalman Filter tracking zone states (strength, defect index, and degradation velocity).
   - Structural Health Index ($SHI$) and Twin Fidelity Metric ($TFM$).
2. **Interactive 3D Viewport (`app.js`)**: Rendered using Three.js, displaying a bridge girder divided into 10 clickable zones that reflect live health statuses via dynamic color mapping.
3. **Sensor Simulator**: Test inputs for RH (measured rebound and orientation angle) and CV (crack width, crack length, and detection confidence).
4. **Interactive R&D Testbed**: Run mock field campaigns (carbonation aging, rapid spalling, asynchronous inspections) to see the Kalman filter converge in real time.
5. **System Calibration Control**: Dynamic weights, regression multipliers, and noise scales which update the state engine on the fly.
6. **Telemetry Ingestion Log**: Displays live calculation details, residuals, covariances, and measurements.

## File Structure
- `index.html` - Dashboard HTML skeleton.
- `styles.css` - Custom styling sheet (dark mode, glassmorphism, responsive grids).
- `kalman.js` - Kalman filter algorithm and matrix algebra helpers.
- `app.js` - Viewport rendering, charts, and interface bindings.
- `prompts_guide.md` - Complete prompt sequence to recreate or extend this app.

## Quickstart: How to Run Locally

Since this is a client-side web application, you can serve it using any simple local server.

### Option 1: Python (Recommended, no installation required)
Open your terminal inside this directory and run:
```bash
python -m http.server 8000
```
Then navigate to: **[http://localhost:8000](http://localhost:8000)**

### Option 2: Node.js (http-server)
If you have Node.js installed, run:
```bash
npx http-server -p 8000
```
Then navigate to: **[http://localhost:8000](http://localhost:8000)**

### Option 3: Direct Browser File Opening
You can double-click `index.html` to open it in your browser directly. Note: Some browsers restrict loading CDN assets or local scripts via `file://` protocols, so a local server (Python/Node) is highly recommended for full feature support.
