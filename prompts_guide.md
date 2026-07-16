# Developer Prompts Guide: QUANTUM NDT Digital Twin Web App

This guide contains the complete set of sequential prompts used to develop the QUANTUM Structural Health Digital Twin prototype. You can use these prompts in any standard large language model (LLM) to regenerate or extend the codebase.

---

## Phase 1: The Sensor Fusion Engine (`kalman.js`)

**Prompt:**
> Write a self-contained JavaScript file (`kalman.js`) implementing a multi-sensor Kalman Filter and calibration formulas for structural health monitoring of concrete. It must run in the browser without Node.js imports.
> 
> Implement the following mathematical equations:
> 
> 1. **Formula 1: Angle-Corrected Rebound Number ($R_c$)**
>    $R_c = R_m + \Delta R(\theta)$
>    *Implement a lookup or interpolation where $\theta$ (rebound angle in degrees) ranges from $-90^\circ$ (vertical down) to $+90^\circ$ (vertical up). Horizontal is $0^\circ$. For $\theta < 0$, $\Delta R \approx -3.5 \cdot \sin(\theta)$. For $\theta > 0$, $\Delta R \approx 3.0 \cdot \sin(\theta)$.*
> 
> 2. **Formula 2: Compressive Strength Estimation ($f_{ck}$)**
>    $f_{ck} = a \cdot R_c^b$
>    *Where $a \approx 1.2 \times 10^{-3}$ and $b \approx 2.3$ by default.*
> 
> 3. **Formula 4: Crack Severity Index ($CSI$)**
>    $CSI = w_1 \cdot (L/L_{ref}) + w_2 \cdot (W/W_{ref}) + w_3 \cdot D_{conf}$
>    *Where $L$ (length) and $W$ (width) are real-world dimensions in mm, and $D_{conf}$ is the computer vision model confidence. Bound CSI to $[0.0, 1.0]$.*
> 
> 4. **Formula 3 & 9: Kalman Filter State & Updates**
>    *   **State Vector ($x_i$):** $x_i = [ f_{ck,i}, CSI_i, \dot{c}_i ]^T$ where $\dot{c}_i$ is the degradation rate.
>    *   **Predict Step:** $\hat{x}_i(t|t-1) = F \cdot \hat{x}_i(t-1|t-1)$ and $P(t|t-1) = F \cdot P(t-1|t-1) \cdot F^T + Q$. Define state transition matrix $F = \begin{bmatrix} 1 & 0 & -0.05 \cdot \Delta t \\ 0 & 1 & \Delta t \\ 0 & 0 & 1 \end{bmatrix}$ (degradation velocity decays strength and increases cracks).
>    *   **Correct Step:** General measurement update equations using Kalman Gain $K = P H^T (H P H^T + R)^{-1}$. Implement asynchronous observation handling:
>        *   *Rebound Hammer Only (RH):* $z(t) = [ f_{ck,est} ]$, $H = [1, 0, 0]$, $R = [ \sigma_{RH}^2 ]$ where $\sigma_{RH} = k \cdot f_{ck}$ (Formula 3).
>        *   *Computer Vision Only (CV):* $z(t) = [ CSI ]$, $H = [0, 1, 0]$, $R = [ \sigma_{CV}^2 ]$ where $\sigma_{CV} = 0.05 \cdot (2 - D_{conf})$.
>        *   *Joint RH + CV:* $z(t) = [ f_{ck,est}, CSI ]^T$, $H = \begin{bmatrix} 1 & 0 & 0 \\ 0 & 1 & 0 \end{bmatrix}$, $R = \begin{bmatrix} \sigma_{RH}^2 & 0 \\ 0 & \sigma_{CV}^2 \end{bmatrix}$.
> 
> 5. **Formula 10: Structural Health Index ($SHI_i$)**
>    $SHI_i = 100 \cdot [ \alpha \cdot (f_{ck,i} / f_{ck,design}) + \beta \cdot (1 - CSI_i) + \gamma \cdot (1 - \rho_i) ]$
> 
> 6. **Formula 11: Twin Fidelity Metric ($TFM$)**
>    $TFM = 1 - (RMSE(twin, gt) / RMSE(design, gt))$
> 
> Write a helper matrix math object (`Matrix`) for transposition, multiplication, addition, and inversion of 1x1, 2x2, and 3x3 matrices to support the Kalman operations without external dependencies. Export the `KalmanFusionEngine` class globally.

---

## Phase 2: UI Design System & Styling (`styles.css`)

**Prompt:**
> Design a premium vanilla CSS stylesheet (`styles.css`) for a dark-themed Digital Twin structural dashboard. Use modern aesthetics, typography, and glassmorphism.
> 
> Key styling requirements:
> - **Theme colors:** Dark deep slate/indigo background (`#0b0f19` to `#131b2e`), with emerald green for healthy status (`#10b981`), amber gold for cautions (`#f59e0b`), and crimson red for danger/inspections (`#ef4444`).
> - **Typography:** Import and use Google Font 'Outfit' for titles and 'JetBrains Mono' for numeric values and matrices.
> - **Layout:** A grid-based responsive dashboard:
>   - Grid row 1: 3D model viewport (60% width) and Interactive Inspector (40% width), height around 550px.
>   - Grid row 2: Time-series historical charts, real-time JSON log console, and ranked priority actions list.
> - **Glassmorphism:** Apply semi-transparent cards with borders (`rgba(255,255,255,0.08)`) and backing blur (`backdrop-filter: blur(12px)`).
> - **Animations:** Floating toast notifications, pulsing state-dot indicators, settings drawer slide-out transition from the right side of the screen (`right: -420px` to `right: 0`), and hover transitions on buttons and list items.

---

## Phase 3: Dashboard Skeleton (`index.html`)

**Prompt:**
> Write an HTML5 page (`index.html`) for the QUANTUM NDT Digital Twin dashboard. Include the layout containers and script integrations:
> 
> - **Header:** Logo area, connection status badge with pulsing green light, and button to open the calibration drawer.
> - **3D Viewport:** Block container with absolute positioning overlays for active zone status metrics (Selected Zone Name, Current SHI) and color legends.
> - **Inspector Card:** Tabbed panel containing:
>   - *Zone Inspector Tab:* Displays the selected zone's states ($f_{ck}$, $CSI$, $\dot{c}$, $SHI$) and the 3x3 $P$ covariance matrix in a clear grid format.
>   - *Sensor Simulator Tab:* Form sliders to input mock sensor readings ($R_m$, $\theta$, crack length $L$, crack width $W$, confidence $D_{conf}$) and buttons to fuse them (RH stream, CV stream, Joint stream).
>   - *R&D Testbed Tab:* Scenario run buttons.
> - **Bottom Row Layout:**
>   - *Trends Card:* Canvas container for Chart.js history plots with metric selector buttons.
>   - *Telemetry Log:* Pre-formatted monospace scrolling container for live debugging logs.
>   - *Priority Card:* Scrollable container showing sorted maintenance priorities.
> - **Global Panel:** Display overall asset SHI, average strength, and Twin Fidelity Metric.
> - **Calibration Setup Drawer:** A sidebar panel with overlay backdrop. Includes sliders and numeric fields to customize regression values ($a, b, k$), CSI weights ($w_1, w_2, w_3, L_{ref}, W_{ref}$), and index weights ($\alpha, \beta, \gamma$).
> - **Libraries:** Pull in Three.js (r128), OrbitControls, Chart.js, and FontAwesome icons from standard CDNs.

---

## Phase 4: App Orchestration (`app.js`)

**Prompt:**
> Write `app.js` to coordinate the 3D model rendering, state engine, charts, and user interaction.
> 
> Requirements:
> 1. **Three.js girder construction:** Render a 3D concrete girder segmented into 10 separate blocks (zones) aligned horizontally. Attach user data indexes (`0` to `9`) to each mesh. Add wireframe borders.
> 2. **Raycasting Selection:** Implement raycasting to detect mouse clicks on the girder blocks. Highlight the clicked zone (opacity changes and emissive glow) and update global `selectedZone`.
> 3. **Kalman Linking:** Initialize 10 `KalmanFusionEngine` instances. Map their SHI metrics to color-code the girder blocks in the 3D scene (green for $\ge 80$, amber for $50 \le \text{SHI} < 80$, red for $< 50$).
> 4. **Chart.js integration:** Plot time-series state history dynamically for the selected zone. Support toggling between SHI, compressive strength ($f_{ck}$), and CSI.
> 5. **Simulation events:** Attach event listeners to the simulator buttons. When a user clicks "Fuse RH" or "Fuse CV", perform the time prediction (`predict()`), execute the measurement update (`correct()`), append a timestamped entry to the telemetry log detailing the raw and corrected values, and refresh the UI.
> 6. **R&D Scenarios:**
>    - *Scenario A:* Simulate 10 iterations of gradual concrete carbonation aging.
>    - *Scenario B:* Instantly inject severe cracking and low rebound values into Zones 3 and 7 to show Kalman filter convergence.
>    - *Scenario C:* Simulate 6 cycles of alternating asynchronous updates (even steps CV, odd steps RH).
> 7. **Calibration panel:** Link drawer inputs. When "Apply" is clicked, recalculate all history values with updated coefficients and refresh the charts, 3D colors, and priority lists.
