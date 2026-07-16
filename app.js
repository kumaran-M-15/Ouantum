/**
 * QUANTUM NDT Digital Twin - Application Orchestrator
 * Connects Three.js, Chart.js, Kalman Engine, and UI Events.
 */

// --- Global Application State ---
const state = {
  zonesCount: 10,
  zones: [], // Array of KalmanFusionEngine instances
  selectedZone: 0,
  timeStep: 0,
  chart: null,
  activeChartMetric: 'SHI', // 'SHI', 'fck', 'CSI'
  
  // Calibration settings (Formulas 2, 3, 4, 10)
  calibration: {
    a: 0.0012,
    b: 2.3,
    k: 0.15,
    w1: 0.3,
    w2: 0.5,
    w3: 0.2,
    L_ref: 500,
    W_ref: 0.3,
    alpha: 0.5,
    beta: 0.3,
    gamma: 0.2
  },
  
  // Mock ground truth for 4 zones to calculate TFM (Formula 11)
  groundTruth: {
    2: { fck: 24.5, CSI: 0.65 }, // Zone 3 (index 2) is weak/damaged
    6: { fck: 18.0, CSI: 0.85 }, // Zone 7 (index 6) is highly damaged
    0: { fck: 34.0, CSI: 0.05 }, // Zone 1 is healthy
    5: { fck: 35.5, CSI: 0.00 }  // Zone 6 is healthy
  }
};

// --- Initialize Kalman Engines ---
function initKalmanEngines() {
  state.zones = [];
  for (let i = 0; i < state.zonesCount; i++) {
    state.zones.push(new window.KalmanFusionEngine(i + 1, 35.0));
  }
  logTelemetry('sys', 'SYSTEM', 'Initialized 10 structural zones with Kalman filter states.');
}

// --- Three.js 3D Viewport Setup ---
let scene, camera, renderer, controls;
let zoneMeshes = [];
let raycaster, mouse;

function init3DViewport() {
  const container = document.getElementById('viewport-container');
  const width = container.clientWidth;
  const height = container.clientHeight;

  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080c14);
  scene.fog = new THREE.FogExp2(0x080c14, 0.015);

  // Camera
  camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
  camera.position.set(0, 8, 20);

  // Renderer
  renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('canvas3d'), antialias: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;

  // OrbitControls
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxPolarAngle = Math.PI / 2 + 0.1; // Don't orbit under floor
  controls.minDistance = 5;
  controls.maxDistance = 40;

  // Lights
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.15);
  scene.add(ambientLight);

  const dirLight1 = new THREE.DirectionalLight(0x818cf8, 0.8);
  dirLight1.position.set(10, 15, 10);
  dirLight1.castShadow = true;
  scene.add(dirLight1);

  const dirLight2 = new THREE.DirectionalLight(0x06b6d4, 0.4);
  dirLight2.position.set(-10, -5, -10);
  scene.add(dirLight2);

  const pointLight = new THREE.PointLight(0xffffff, 0.5, 30);
  pointLight.position.set(0, 4, 0);
  scene.add(pointLight);

  // Build the Bridge Girder
  buildGirderMesh();

  // Grid Helper & Floor
  const gridHelper = new THREE.GridHelper(30, 30, 0x1e293b, 0x0f172a);
  gridHelper.position.y = -1.5;
  scene.add(gridHelper);

  // Setup raycasting for click detection
  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  
  container.addEventListener('click', onViewportClick);
  window.addEventListener('resize', onWindowResize);

  animate();
}

function buildGirderMesh() {
  // Clear any existing meshes
  zoneMeshes.forEach(mesh => scene.add(mesh));
  zoneMeshes = [];

  const zoneLength = 1.8;
  const zoneGap = 0.05;
  const girderWidth = 1.0;
  const girderHeight = 1.2;
  const totalZones = state.zonesCount;

  // Calculate starting X coordinates so girder is centered
  const totalLength = (zoneLength + zoneGap) * totalZones - zoneGap;
  const startX = -totalLength / 2 + zoneLength / 2;

  // Box geometry for zones
  const geometry = new THREE.BoxGeometry(zoneLength, girderHeight, girderWidth);
  // Wireframe helper geometry
  const wireGeometry = new THREE.EdgesGeometry(geometry);

  for (let i = 0; i < totalZones; i++) {
    // Custom shader-like materials or clean mesh standard materials
    const material = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      roughness: 0.4,
      metalness: 0.2,
      transparent: true,
      opacity: 0.85
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(startX + i * (zoneLength + zoneGap), 0, 0);
    mesh.userData = { zoneIndex: i };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Add glowing wireframe boundary overlay
    const wireMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.15 });
    const wireframe = new THREE.LineSegments(wireGeometry, wireMat);
    mesh.add(wireframe);

    zoneMeshes.push(mesh);
  }

  // Add bridge support piers at the ends
  const pierGeo = new THREE.CylinderGeometry(0.4, 0.6, 3, 16);
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  
  const pierLeft = new THREE.Mesh(pierGeo, pierMat);
  pierLeft.position.set(startX - 0.5, -1.5, 0);
  scene.add(pierLeft);

  const pierRight = new THREE.Mesh(pierGeo, pierMat);
  pierRight.position.set(startX + (totalZones - 0.5) * (zoneLength + zoneGap), -1.5, 0);
  scene.add(pierRight);
  
  updateMeshColors();
}

function updateMeshColors() {
  zoneMeshes.forEach((mesh, index) => {
    const kf = state.zones[index];
    const shi = kf.getSHI(
      state.calibration.alpha,
      state.calibration.beta,
      state.calibration.gamma
    );

    // Color gradient mapping based on SHI (emerald -> amber -> rose)
    let colorHex = 0x10b981; // healthy
    if (shi < 50) {
      colorHex = 0xef4444; // danger
    } else if (shi < 80) {
      colorHex = 0xf59e0b; // warning
    }

    mesh.material.color.setHex(colorHex);

    // Highlight selected zone
    if (index === state.selectedZone) {
      mesh.material.opacity = 1.0;
      mesh.material.emissive.setHex(0x1e1b4b);
      mesh.children[0].material.color.setHex(0x6366f1);
      mesh.children[0].material.opacity = 0.8;
    } else {
      mesh.material.opacity = 0.8;
      mesh.material.emissive.setHex(0x000000);
      mesh.children[0].material.color.setHex(0xffffff);
      mesh.children[0].material.opacity = 0.15;
    }
  });
}

function onViewportClick(event) {
  const container = document.getElementById('viewport-container');
  const rect = renderer.domElement.getBoundingClientRect();
  
  // Calculate mouse position in normalized device coordinates (-1 to +1)
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObjects(zoneMeshes);

  if (intersects.length > 0) {
    const clickedMesh = intersects[0].object;
    const clickedIndex = clickedMesh.userData.zoneIndex;
    selectZone(clickedIndex);
  }
}

function selectZone(index) {
  state.selectedZone = index;
  
  // Update Dropdown in simulator tab
  document.getElementById('sim-target-zone').value = index;
  
  updateMeshColors();
  updateZoneInspectorUI();
  updateChart();
}

function onWindowResize() {
  const container = document.getElementById('viewport-container');
  if (!container) return;
  const width = container.clientWidth;
  const height = container.clientHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

// --- Chart.js Integration ---
function initChart() {
  const ctx = document.getElementById('historyChart').getContext('2d');
  
  // Custom theme gradients
  const gridColor = 'rgba(255, 255, 255, 0.05)';
  
  state.chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [0],
      datasets: [{
        label: 'Selected Metric Trend',
        data: [35.0],
        borderColor: '#6366f1',
        backgroundColor: 'rgba(99, 102, 241, 0.1)',
        borderWidth: 3,
        tension: 0.35,
        fill: true,
        pointBackgroundColor: '#818cf8',
        pointHoverRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { family: 'Outfit', size: 12 },
          bodyFont: { family: 'Outfit', size: 12 },
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1
        }
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: '#64748b', font: { family: 'Outfit' } },
          title: { display: true, text: 'Inspection Cycle / Step', color: '#64748b', font: { family: 'Outfit' } }
        },
        y: {
          grid: { color: gridColor },
          ticks: { color: '#64748b', font: { family: 'Outfit' } }
        }
      }
    }
  });
}

function updateChart() {
  if (!state.chart) return;
  
  const zoneIndex = state.selectedZone;
  const kf = state.zones[zoneIndex];
  
  const labels = kf.history.map(h => h.timestamp);
  let datasetData = [];
  let color = '#6366f1';
  let fillColor = 'rgba(99, 102, 241, 0.1)';
  let yLabel = '';

  if (state.activeChartMetric === 'SHI') {
    datasetData = kf.history.map(h => h.SHI);
    color = '#10b981';
    fillColor = 'rgba(16, 185, 129, 0.05)';
    yLabel = 'Structural Health Index (%)';
  } else if (state.activeChartMetric === 'fck') {
    datasetData = kf.history.map(h => h.fck);
    color = '#06b6d4';
    fillColor = 'rgba(6, 182, 212, 0.05)';
    yLabel = 'Compressive Strength (MPa)';
  } else if (state.activeChartMetric === 'CSI') {
    datasetData = kf.history.map(h => h.CSI);
    color = '#a855f7';
    fillColor = 'rgba(168, 85, 247, 0.05)';
    yLabel = 'Crack Severity Index (CSI)';
  }

  state.chart.data.labels = labels;
  state.chart.data.datasets[0].data = datasetData;
  state.chart.data.datasets[0].borderColor = color;
  state.chart.data.datasets[0].backgroundColor = fillColor;
  state.chart.data.datasets[0].pointBackgroundColor = color;
  state.chart.options.scales.y.title = { display: true, text: yLabel, color: '#64748b', font: { family: 'Outfit' } };
  
  // Set scale bounds
  if (state.activeChartMetric === 'SHI') {
    state.chart.options.scales.y.min = 0;
    state.chart.options.scales.y.max = 100;
  } else if (state.activeChartMetric === 'CSI') {
    state.chart.options.scales.y.min = 0;
    state.chart.options.scales.y.max = 1.0;
  } else {
    state.chart.options.scales.y.min = 0;
    state.chart.options.scales.y.max = 50;
  }
  
  state.chart.update();
}

// --- UI Sync Utilities ---

function updateZoneInspectorUI() {
  const index = state.selectedZone;
  const kf = state.zones[index];
  
  const shi = kf.getSHI(
    state.calibration.alpha,
    state.calibration.beta,
    state.calibration.gamma
  );
  
  // Inspector labels
  document.getElementById('selected-zone-badge').textContent = `Zone ${index + 1} (Girder Segment)`;
  document.getElementById('selected-shi-badge').textContent = `${shi.toFixed(1)}%`;
  
  document.getElementById('inspect-zone-name').textContent = `Zone ${index + 1} — Girder Segment`;
  
  const statusTag = document.getElementById('inspect-zone-status');
  const shiVal = document.getElementById('inspect-shi');
  
  // Status tag styling
  statusTag.className = 'inspector-zone-tag ';
  if (shi < 50) {
    statusTag.className += 'danger';
    statusTag.textContent = 'Action Required';
    shiVal.style.color = 'var(--color-danger)';
  } else if (shi < 80) {
    statusTag.className += 'warning';
    statusTag.textContent = 'Caution';
    shiVal.style.color = 'var(--color-warning)';
  } else {
    statusTag.className += 'healthy';
    statusTag.textContent = 'Healthy';
    shiVal.style.color = 'var(--color-healthy)';
  }
  
  // Values
  document.getElementById('inspect-fck').innerHTML = `${kf.x[0][0].toFixed(2)} <span style="font-size: 0.75rem; font-weight: normal; color: var(--text-muted);">MPa</span>`;
  document.getElementById('inspect-csi').innerHTML = `${kf.x[1][0].toFixed(3)} <span style="font-size: 0.75rem; font-weight: normal; color: var(--text-muted);">index</span>`;
  document.getElementById('inspect-cdot').innerHTML = `${kf.x[2][0].toFixed(4)} <span style="font-size: 0.75rem; font-weight: normal; color: var(--text-muted);">/cycle</span>`;
  shiVal.textContent = `${shi.toFixed(1)}%`;

  // Covariance P Display
  document.getElementById('p-00').textContent = kf.P[0][0].toFixed(3);
  document.getElementById('p-01').textContent = kf.P[0][1].toFixed(3);
  document.getElementById('p-02').textContent = kf.P[0][2].toFixed(4);
  document.getElementById('p-10').textContent = kf.P[1][0].toFixed(3);
  document.getElementById('p-11').textContent = kf.P[1][1].toFixed(3);
  document.getElementById('p-12').textContent = kf.P[1][2].toFixed(4);
  document.getElementById('p-20').textContent = kf.P[2][0].toFixed(3);
  document.getElementById('p-21').textContent = kf.P[2][1].toFixed(4);
  document.getElementById('p-22').textContent = kf.P[2][2].toFixed(6);

  updateGlobalMetrics();
  updatePriorityList();
}

function updateGlobalMetrics() {
  let sumSHI = 0;
  let sumFck = 0;
  
  state.zones.forEach(kf => {
    sumSHI += kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
    sumFck += kf.x[0][0];
  });
  
  const avgSHI = sumSHI / state.zonesCount;
  const avgFck = sumFck / state.zonesCount;

  // Update DOM
  const globalSHIEl = document.getElementById('global-shi');
  globalSHIEl.textContent = `${avgSHI.toFixed(1)}%`;
  globalSHIEl.className = 'metric-value ' + (avgSHI < 50 ? 'danger' : avgSHI < 80 ? 'warning' : 'healthy');
  
  document.getElementById('global-fck').textContent = `${avgFck.toFixed(1)} MPa`;

  // Compute Twin Fidelity Metric (TFM) - Formula 11
  // We extract estimated strength and real cores validation truth
  const estimates = [];
  const truth = [];
  
  Object.keys(state.groundTruth).forEach(zoneIdx => {
    estimates.push(state.zones[zoneIdx].x[0][0]); // estimated f_ck
    truth.push(state.groundTruth[zoneIdx].fck);     // ground truth f_ck
  });

  const tfm = window.KalmanFusionEngine.calculateTFM(estimates, truth);
  const tfmEl = document.getElementById('global-tfm');
  tfmEl.textContent = tfm.toFixed(2);
  tfmEl.className = 'metric-value ' + (tfm >= 0.70 ? 'healthy' : tfm >= 0.50 ? 'warning' : 'danger');
}

function updatePriorityList() {
  const container = document.getElementById('priority-list');
  container.innerHTML = '';

  // Copy and sort zones by SHI (lowest health = highest priority)
  const sorted = state.zones.map((kf, i) => {
    return {
      index: i,
      name: `Zone ${i + 1}`,
      shi: kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma),
      csi: kf.x[1][0]
    };
  }).sort((a, b) => a.shi - b.shi);

  sorted.forEach(item => {
    const el = document.createElement('div');
    el.className = 'priority-item';
    el.style.cursor = 'pointer';
    el.addEventListener('click', () => selectZone(item.index));

    // Recommend maintenance action based on SHI
    let recommendation = "Routine inspection - OK";
    let rankClass = "low";
    let rankText = "Low";

    if (item.shi < 50) {
      recommendation = "CRITICAL: Schedule structural repair";
      rankClass = "high";
      rankText = "High";
    } else if (item.shi < 80) {
      recommendation = "INSPECT: Rebound scan in 30 days";
      rankClass = "med";
      rankText = "Medium";
    }

    el.innerHTML = `
      <div class="priority-info">
        <span class="priority-zone">${item.name}</span>
        <span class="priority-rec">${recommendation}</span>
      </div>
      <div class="priority-metric">
        <span class="priority-shi" style="color: ${item.shi < 50 ? 'var(--color-danger)' : item.shi < 80 ? 'var(--color-warning)' : 'var(--color-healthy)'}">${item.shi.toFixed(1)}%</span>
        <span class="priority-rank ${rankClass}">${rankText}</span>
      </div>
    `;
    container.appendChild(el);
  });
}

function logTelemetry(type, source, message, details = '') {
  const log = document.getElementById('telemetry-log');
  const now = new Date();
  const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
  
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  
  let tagClass = 'sys';
  if (type === 'RH') tagClass = 'lh';
  else if (type === 'CV') tagClass = 'cv';
  else if (type === 'KF') tagClass = 'kf';

  entry.innerHTML = `
    <span class="log-time">${timeStr}</span>
    <span class="log-tag ${tagClass}">${source}</span>
    <span class="log-msg">${message}</span>
    ${details ? `<span class="log-details">${details}</span>` : ''}
  `;

  log.appendChild(entry);
  log.scrollTop = log.scrollHeight; // Auto scroll
}

function showToast(text, type = 'kf') {
  const toast = document.getElementById('toast-notification');
  const toastText = document.getElementById('toast-text');
  
  toast.className = 'toast ' + type;
  toastText.textContent = text;
  
  // Icon updates
  const icon = toast.querySelector('i');
  if (type === 'lh') icon.className = 'fa-solid fa-hammer';
  else if (type === 'cv') icon.className = 'fa-solid fa-camera';
  else icon.className = 'fa-solid fa-circle-check';

  toast.classList.add('show');
  
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// --- Calibration Setup Functions ---

function loadCalibrationInputs() {
  document.getElementById('cal-a').value = state.calibration.a;
  document.getElementById('cal-b').value = state.calibration.b;
  document.getElementById('cal-k').value = state.calibration.k;
  document.getElementById('cal-w1').value = state.calibration.w1;
  document.getElementById('cal-w2').value = state.calibration.w2;
  document.getElementById('cal-w3').value = state.calibration.w3;
  document.getElementById('cal-lref').value = state.calibration.L_ref;
  document.getElementById('cal-wref').value = state.calibration.W_ref;
  document.getElementById('cal-alpha').value = state.calibration.alpha;
  document.getElementById('cal-beta').value = state.calibration.beta;
  document.getElementById('cal-gamma').value = state.calibration.gamma;
}

function applyCalibration() {
  const a = parseFloat(document.getElementById('cal-a').value);
  const b = parseFloat(document.getElementById('cal-b').value);
  const k = parseFloat(document.getElementById('cal-k').value);
  const w1 = parseFloat(document.getElementById('cal-w1').value);
  const w2 = parseFloat(document.getElementById('cal-w2').value);
  const w3 = parseFloat(document.getElementById('cal-w3').value);
  const L_ref = parseFloat(document.getElementById('cal-lref').value);
  const W_ref = parseFloat(document.getElementById('cal-wref').value);
  const alpha = parseFloat(document.getElementById('cal-alpha').value);
  const beta = parseFloat(document.getElementById('cal-beta').value);
  const gamma = parseFloat(document.getElementById('cal-gamma').value);

  // Validate weights sum to 1.0
  if (Math.abs(w1 + w2 + w3 - 1.0) > 0.01) {
    alert("Warning: CSI Calibration weights (w1+w2+w3) should sum to 1.0. Current sum: " + (w1+w2+w3).toFixed(2));
  }
  if (Math.abs(alpha + beta + gamma - 1.0) > 0.01) {
    alert("Warning: SHI Composite weights (alpha+beta+gamma) should sum to 1.0. Current sum: " + (alpha+beta+gamma).toFixed(2));
  }

  state.calibration = { a, b, k, w1, w2, w3, L_ref, W_ref, alpha, beta, gamma };
  
  // Re-record histories with new SHI values
  state.zones.forEach(kf => {
    kf.history.forEach(hist => {
      // Re-evaluate history SHIs
      const tempX = kf.x;
      kf.x = [[hist.fck], [hist.CSI], [hist.c_dot]];
      hist.SHI = kf.getSHI(alpha, beta, gamma);
      kf.x = tempX;
    });
  });

  logTelemetry('sys', 'CALIBRATION', 'System calibration constants updated. Recomputed global SHIs.');
  showToast('Calibration Applied successfully', 'kf');
  
  updateZoneInspectorUI();
  updateMeshColors();
  updateChart();
  
  // Close drawer
  document.getElementById('settings-drawer').classList.remove('open');
  document.getElementById('settings-overlay-bg').classList.remove('open');
}

// --- Simulation Handlers ---

function fuseRH() {
  const targetIdx = parseInt(document.getElementById('sim-target-zone').value);
  const Rm = parseInt(document.getElementById('sim-rm').value);
  const theta = parseInt(document.getElementById('sim-theta').value);
  
  const kf = state.zones[targetIdx];
  
  // 1. Time Update (Formula 8)
  state.timeStep += 1;
  kf.predict(1.0);
  
  // 2. Correction Update (Formula 9)
  kf.correct('RH', { Rm, theta }, state.calibration);
  
  // Compute new SHI
  const shi = kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
  kf.recordHistory(state.timeStep, shi);
  
  // Log Details
  const Rc = Rm + window.KalmanFusionEngine.getAngleCorrection(Rm, theta);
  const fckEst = window.KalmanFusionEngine.estimateStrength(Rc, state.calibration.a, state.calibration.b);
  const sigma = window.KalmanFusionEngine.getRHUncertainty(fckEst, state.calibration.k);
  
  logTelemetry('RH', `ZONE ${targetIdx + 1} RH`, `Fused Rebound Hammer reading: Rm=${Rm}, Angle=${theta}°`, 
    `Angle-Corrected R_c=${Rc.toFixed(1)}, Estimated Strength=${fckEst.toFixed(1)} MPa, Uncertainty (σ_RH)=±${sigma.toFixed(2)} MPa. Kalman gain updated state.`);
  
  showToast(`Fused Rebound Hammer to Zone ${targetIdx + 1}`, 'lh');
  selectZone(targetIdx);
}

function fuseCV() {
  const targetIdx = parseInt(document.getElementById('sim-target-zone').value);
  const L = parseFloat(document.getElementById('sim-length').value);
  const W = parseFloat(document.getElementById('sim-width').value);
  const confidence = parseFloat(document.getElementById('sim-conf').value);

  const kf = state.zones[targetIdx];
  
  // 1. Time Update (Formula 8)
  state.timeStep += 1;
  kf.predict(1.0);
  
  // 2. Correction Update (Formula 9)
  kf.correct('CV', { L, W, confidence }, state.calibration);
  
  // Compute new SHI
  const shi = kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
  kf.recordHistory(state.timeStep, shi);

  const csi = window.KalmanFusionEngine.calculateCSI(L, W, confidence, state.calibration.w1, state.calibration.w2, state.calibration.w3, state.calibration.L_ref, state.calibration.W_ref);
  const csi_sigma = 0.05 * (2.0 - confidence);

  logTelemetry('CV', `ZONE ${targetIdx + 1} CV`, `Fused CV Defect Map: Crack L=${L}mm, W=${W}mm, Conf=${confidence.toFixed(2)}`,
    `CSI Raw Calculation=${csi.toFixed(3)}, Measurement Uncertainty (σ_CV)=±${csi_sigma.toFixed(3)}. Mesh spatially registered.`);

  showToast(`Fused Computer Vision to Zone ${targetIdx + 1}`, 'cv');
  selectZone(targetIdx);
}

function fuseJoint() {
  const targetIdx = parseInt(document.getElementById('sim-target-zone').value);
  
  const Rm = parseInt(document.getElementById('sim-rm').value);
  const theta = parseInt(document.getElementById('sim-theta').value);
  
  const L = parseFloat(document.getElementById('sim-length').value);
  const W = parseFloat(document.getElementById('sim-width').value);
  const confidence = parseFloat(document.getElementById('sim-conf').value);

  const kf = state.zones[targetIdx];
  
  // 1. Time Update
  state.timeStep += 1;
  kf.predict(1.0);
  
  // 2. Joint Correction (Formula 9 with 2D observations)
  kf.correct('JOINT', { Rm, theta, L, W, confidence }, state.calibration);
  
  // Compute SHI
  const shi = kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
  kf.recordHistory(state.timeStep, shi);

  const Rc = Rm + window.KalmanFusionEngine.getAngleCorrection(Rm, theta);
  const fckEst = window.KalmanFusionEngine.estimateStrength(Rc, state.calibration.a, state.calibration.b);
  const csi = window.KalmanFusionEngine.calculateCSI(L, W, confidence, state.calibration.w1, state.calibration.w2, state.calibration.w3, state.calibration.L_ref, state.calibration.W_ref);

  logTelemetry('KF', `ZONE ${targetIdx + 1} FUSION`, `Fused Joint Multi-Modal Ingestion. Time step=${state.timeStep}`,
    `RH Compressive Strength=${fckEst.toFixed(1)} MPa. CV Crack CSI=${csi.toFixed(3)}. Covariances updated and reconciled.`);

  showToast(`Fused Joint NDT Ingestion to Zone ${targetIdx + 1}`, 'kf');
  selectZone(targetIdx);
}

// --- R&D Scenario Executions ---

function runScenarioA() {
  // Gradual Aging over 10 steps
  logTelemetry('sys', 'SCENARIO A', 'Executing Scenario A: 10 cycles of concrete aging and decay.');
  
  for (let cycle = 1; cycle <= 10; cycle++) {
    state.timeStep += 1;
    
    // Simulate time updates with process noise for all zones
    state.zones.forEach((kf, idx) => {
      // Simulate minor degradation velocity setting in (c_dot increases slightly)
      if (idx === 2 || idx === 6) {
        kf.x[2][0] += 0.005; // Zone 3 and 7 degrade faster
      } else {
        kf.x[2][0] += 0.001; // Healthy zones degrade slower
      }
      
      kf.predict(1.0);
      
      // Periodically fuse weak RH data (simulating background checking)
      if (cycle % 3 === 0) {
        // Average concrete rebound numbers (Rm ~ 33, theta=0)
        kf.correct('RH', { Rm: idx === 2 ? 28 : idx === 6 ? 25 : 34, theta: 0 }, state.calibration);
      }
      
      const shi = kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
      kf.recordHistory(state.timeStep, shi);
    });
  }

  showToast("Scenario A Complete: 10 cycles simulated", "kf");
  selectZone(state.selectedZone);
}

function runScenarioB() {
  // Rapid defects in Zone 3 and Zone 7
  logTelemetry('sys', 'SCENARIO B', 'Executing Scenario B: Rapid structural crack development in Zone 3 & 7.');
  
  // Step 1: Time Predict
  state.timeStep += 1;
  state.zones.forEach(kf => kf.predict(1.0));
  
  // Step 2: Inject CV defect
  // Zone 3 has medium defect
  const kf3 = state.zones[2];
  kf3.correct('CV', { L: 350, W: 0.6, confidence: 0.90 }, state.calibration);
  let shi3 = kf3.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
  kf3.recordHistory(state.timeStep, shi3);
  logTelemetry('CV', 'ZONE 3 CV', 'CV flags medium structural cracking.', 'L=350mm, W=0.6mm, CSI=0.67');

  // Zone 7 has severe defect
  const kf7 = state.zones[6];
  kf7.correct('CV', { L: 720, W: 1.4, confidence: 0.98 }, state.calibration);
  let shi7 = kf7.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
  kf7.recordHistory(state.timeStep, shi7);
  logTelemetry('CV', 'ZONE 7 CV', 'CV flags SEVERE structural spalling/cracking.', 'L=720mm, W=1.4mm, CSI=0.95');

  // Step 3: Run follow-up RH confirmation 3 days later
  setTimeout(() => {
    state.timeStep += 1;
    state.zones.forEach(kf => kf.predict(1.0));
    
    // Core confirmation of low strength
    kf3.correct('RH', { Rm: 26, theta: 0 }, state.calibration); // f_ck ~ 22.5 MPa
    shi3 = kf3.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
    kf3.recordHistory(state.timeStep, shi3);
    logTelemetry('RH', 'ZONE 3 RH', 'Confirmation RH run validates low local hardness (Rm=26).');

    kf7.correct('RH', { Rm: 18, theta: 0 }, state.calibration); // f_ck ~ 10 MPa
    shi7 = kf7.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
    kf7.recordHistory(state.timeStep, shi7);
    logTelemetry('RH', 'ZONE 7 RH', 'Confirmation RH run validates CRITICAL surface degradation (Rm=18).');

    // Trigger UI updates
    selectZone(state.selectedZone);
    showToast("Scenario B Defect Injected!", "cv");
  }, 600);
}

function runScenarioC() {
  logTelemetry('sys', 'SCENARIO C', 'Executing Scenario C: 6 cycles of Asynchronous Multi-modal scans.');
  
  let currentCycle = 0;
  
  function executeAsyncStep() {
    if (currentCycle >= 6) {
      showToast("Scenario C Completed", "kf");
      return;
    }
    
    state.timeStep += 1;
    currentCycle += 1;
    
    state.zones.forEach((kf, idx) => {
      kf.predict(1.0);
      
      if (currentCycle % 2 === 0) {
        // Even cycles: run CV scan
        // Introduce small random cracks
        const L = idx === 2 || idx === 6 ? 120 * currentCycle : 10;
        const W = idx === 2 || idx === 6 ? 0.2 * currentCycle : 0.0;
        kf.correct('CV', { L, W, confidence: 0.90 }, state.calibration);
        logTelemetry('CV', `ZONE ${idx + 1} CV`, `Asynchronous CV sweep pass.`);
      } else {
        // Odd cycles: run RH scan
        const Rm = idx === 2 || idx === 6 ? 35 - (3 * currentCycle) : 36;
        kf.correct('RH', { Rm, theta: 0 }, state.calibration);
        logTelemetry('RH', `ZONE ${idx + 1} RH`, `Asynchronous RH point verification sweep.`);
      }
      
      const shi = kf.getSHI(state.calibration.alpha, state.calibration.beta, state.calibration.gamma);
      kf.recordHistory(state.timeStep, shi);
    });

    selectZone(state.selectedZone);
    
    // Run next step recursively with brief delay for nice visual effect
    setTimeout(executeAsyncStep, 500);
  }

  executeAsyncStep();
}

// --- DOM Event Bindings ---

function initEventBindings() {
  // Tabs switching
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      
      tab.classList.add('active');
      const contentId = 'tab-' + tab.getAttribute('data-tab');
      document.getElementById(contentId).classList.add('active');
    });
  });

  // Sliders binding
  const sliderBindings = [
    { id: 'sim-rm', valId: 'sim-rm-val', suffix: '' },
    { id: 'sim-theta', valId: 'sim-theta-val', suffix: '°' },
    { id: 'sim-length', valId: 'sim-length-val', suffix: ' mm' },
    { id: 'sim-width', valId: 'sim-width-val', suffix: ' mm' },
    { id: 'sim-conf', valId: 'sim-conf-val', suffix: '' }
  ];

  sliderBindings.forEach(binding => {
    const slider = document.getElementById(binding.id);
    const valueDisp = document.getElementById(binding.valId);
    slider.addEventListener('input', () => {
      valueDisp.textContent = slider.value + binding.suffix;
    });
  });

  // Settings Drawer Toggle
  const drawer = document.getElementById('settings-drawer');
  const overlay = document.getElementById('settings-overlay-bg');
  
  document.getElementById('open-settings-btn').addEventListener('click', () => {
    loadCalibrationInputs();
    drawer.classList.add('open');
    overlay.classList.add('open');
  });

  document.getElementById('close-settings-btn').addEventListener('click', () => {
    drawer.classList.remove('open');
    overlay.classList.remove('open');
  });

  overlay.addEventListener('click', () => {
    drawer.classList.remove('open');
    overlay.classList.remove('open');
  });

  // Buttons actions
  document.getElementById('apply-calibration-btn').addEventListener('click', applyCalibration);
  document.getElementById('reset-calibration-btn').addEventListener('click', () => {
    document.getElementById('cal-a').value = 0.0012;
    document.getElementById('cal-b').value = 2.3;
    document.getElementById('cal-k').value = 0.15;
    document.getElementById('cal-w1').value = 0.3;
    document.getElementById('cal-w2').value = 0.5;
    document.getElementById('cal-w3').value = 0.2;
    document.getElementById('cal-lref').value = 500;
    document.getElementById('cal-wref').value = 0.3;
    document.getElementById('cal-alpha').value = 0.5;
    document.getElementById('cal-beta').value = 0.3;
    document.getElementById('cal-gamma').value = 0.2;
    applyCalibration();
  });

  // Simulator controls
  document.getElementById('trigger-rh-btn').addEventListener('click', fuseRH);
  document.getElementById('trigger-cv-btn').addEventListener('click', fuseCV);
  document.getElementById('trigger-joint-btn').addEventListener('click', fuseJoint);

  // Scenario runners
  document.getElementById('run-scenario-a-btn').addEventListener('click', runScenarioA);
  document.getElementById('run-scenario-b-btn').addEventListener('click', runScenarioB);
  document.getElementById('run-scenario-c-btn').addEventListener('click', runScenarioC);

  // Telemetry Clear
  document.getElementById('clear-log-btn').addEventListener('click', () => {
    document.getElementById('telemetry-log').innerHTML = '';
  });

  // Chart dataset selectors
  const chartToggles = ['shi', 'fck', 'csi'];
  chartToggles.forEach(metric => {
    const btn = document.getElementById(`chart-toggle-${metric}`);
    btn.addEventListener('click', () => {
      chartToggles.forEach(m => document.getElementById(`chart-toggle-${m}`).style.borderColor = 'var(--border-color)');
      btn.style.borderColor = 'var(--primary)';
      
      // Update state key
      if (metric === 'shi') state.activeChartMetric = 'SHI';
      else if (metric === 'fck') state.activeChartMetric = 'fck';
      else if (metric === 'csi') state.activeChartMetric = 'CSI';
      
      updateChart();
    });
  });
}

// --- App Entrypoint ---
window.addEventListener('DOMContentLoaded', () => {
  initKalmanEngines();
  init3DViewport();
  initChart();
  initEventBindings();
  
  // Default select Zone 1
  selectZone(0);
  
  logTelemetry('sys', 'SYSTEM', 'OUANTUM Structural Health Digital Twin fully initialized and synced.');
});
