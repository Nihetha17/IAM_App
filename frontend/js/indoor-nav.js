/**
 * IAMApp - Phase 4: Indoor Navigation
 * QR Scan → Building Load → A* Path → Adaptive Step-by-Step Guidance
 */

const navState = {
  building: null,
  floor: null,
  steps: [],
  currentStep: 0,
  isNavigating: false,
  startNodeId: null,
  endNodeId: null
};

// ===== QR SCANNER =====
let qrVideoStream = null;

async function initIndoorNav() {
  navState.building = null;
  navState.steps = [];
  navState.currentStep = 0;
  navState.isNavigating = false;

  const type = AM.getCurrentType();

  if (AM.isVoiceOutputAvailable()) {
    AM.speak('Indoor Navigation. Scan the QR code at the building entrance, or select a demo building.');
  }

  if (type === 'BLIND_DEAF') {
    AM.vibratePattern('NAV_GO_STRAIGHT');
    // Auto-start QR scan after vibration intro
    setTimeout(() => startQRScan(), 1500);
  }

  // Seed demo building in background
  try { await api.seedNavDemo(); } catch(e) {}

  // Load buildings list for manual select
  loadBuildingsList();

  // QR scan button
  const scanBtn = document.getElementById('btn-scan-qr');
  if (scanBtn) scanBtn.addEventListener('click', startQRScan);

  const demoBtn = document.getElementById('btn-demo-building');
  if (demoBtn) demoBtn.addEventListener('click', () => selectBuilding('DEMO_BUILDING_01'));
}

async function loadBuildingsList() {
  try {
    const res = await api.getBuildings();
    const list = document.getElementById('buildings-list');
    if (!list || !res.success) return;

    list.innerHTML = res.data.buildings.map(b => `
      <div class="card card-hover" style="margin-bottom:8px;cursor:pointer;padding:16px" onclick="selectBuilding('${b.buildingId}')">
        <div style="font-weight:700">${b.buildingName}</div>
        <div style="font-size:0.85rem;color:var(--text-muted)">${b.address || 'Building ID: ' + b.buildingId}</div>
      </div>
    `).join('') || '<p style="color:var(--text-muted);padding:12px">No buildings available. Use QR scan or Demo.</p>';
  } catch(e) {}
}

function startQRScan() {
  const type = AM.getCurrentType();
  if (AM.isVoiceOutputAvailable()) {
    AM.speak('Point your camera at the QR code at the building entrance. I will tell you when it is detected.');
  }
  AM.vibratePattern('TAP_FEEDBACK');
  showNavSection('qr-camera');
  initCamera();
}

async function initCamera() {
  const video = document.getElementById('nav-camera-feed');
  const statusEl = document.getElementById('qr-status');

  try {
    qrVideoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (video) { video.srcObject = qrVideoStream; video.play(); }
    if (statusEl) statusEl.textContent = 'Camera active. Scanning for QR code...';

    // For demo: show manual QR input
    const manualInput = document.getElementById('manual-qr-input');
    if (manualInput) manualInput.style.display = 'block';
  } catch(err) {
    if (statusEl) statusEl.textContent = 'Camera not available. Enter building ID manually.';
    const manualInput = document.getElementById('manual-qr-input');
    if (manualInput) manualInput.style.display = 'block';
    AM.speak('Camera not available. Please enter the building ID manually.');
  }
}

async function processQRCode(qrData) {
  stopCamera();
  AM.vibratePattern('QR_DETECTED');
  if (AM.isVoiceOutputAvailable()) AM.speak('QR code detected. Loading building map.');

  showLoading('Loading building...');
  try {
    const res = await api.scanQR(qrData);
    hideLoading();
    if (res.success) {
      navState.building = res.data.building;
      navState.floor = res.data.building.floors[0];
      AM.speak(`Building found: ${res.data.building.buildingName}. Now select your current location.`);
      AM.vibratePattern('SUCCESS');
      showLocationSelector();
    }
  } catch(err) {
    hideLoading();
    showError(err.message || 'QR scan failed.');
  }
}

async function selectBuilding(buildingId) {
  showLoading('Loading building...');
  try {
    const res = await api.getBuilding(buildingId);
    hideLoading();
    if (res.success) {
      navState.building = res.data.building;
      navState.floor = res.data.building.floors[0];
      AM.speak(`Building: ${res.data.building.buildingName}. Select your current location.`);
      AM.vibratePattern('SUCCESS');
      showLocationSelector();
    }
  } catch(err) {
    hideLoading();
    showError(err.message || 'Failed to load building.');
  }
}

function stopCamera() {
  if (qrVideoStream) { qrVideoStream.getTracks().forEach(t => t.stop()); qrVideoStream = null; }
}

// ===== LOCATION / DESTINATION SELECTOR =====
function showLocationSelector() {
  showNavSection('location-selector');
  renderNodeList('start-node-list', (nodeId, label) => {
    navState.startNodeId = nodeId;
    AM.speak(`Current location set to: ${label}. Now select your destination.`);
    AM.vibratePattern('SUCCESS');
    showDestinationSelector();
  }, 'Where are you now?');
}

function showDestinationSelector() {
  showNavSection('destination-selector');
  renderNodeList('dest-node-list', (nodeId, label) => {
    navState.endNodeId = nodeId;
    AM.speak(`Destination set to: ${label}. Calculating path.`);
    AM.vibratePattern('NAV_GO_STRAIGHT');
    findPath();
  }, 'Where do you want to go?');
}

function renderNodeList(containerId, onSelect, label) {
  const container = document.getElementById(containerId);
  const heading = container?.previousElementSibling;
  if (!container || !navState.floor) return;
  if (heading) heading.textContent = label;

  container.innerHTML = navState.floor.nodes.map(node => `
    <button class="btn btn-outline btn-full" style="margin-bottom:8px;justify-content:flex-start;gap:12px"
      onclick="onSelectNode('${node.nodeId}','${node.label}','${containerId}')">
      <span>${getNodeIcon(node.type)}</span>
      <span>${node.label}</span>
      <span style="font-size:0.8rem;color:var(--text-muted);margin-left:auto">${node.type}</span>
    </button>
  `).join('');

  // Voice input for BLIND users
  if (AM.isVoiceOutputAvailable()) {
    AM.speak(`${label} Say the room name or choose from the list.`);
    AM.startListening((spoken) => {
      const match = navState.floor.nodes.find(n =>
        n.label.toLowerCase().includes(spoken.toLowerCase()) ||
        spoken.toLowerCase().includes(n.nodeId.toLowerCase())
      );
      if (match) {
        AM.speak(`Selected: ${match.label}. Is this correct? Say yes or no.`);
        AM.startListening((confirm) => {
          if (confirm.includes('yes')) onSelect(match.nodeId, match.label);
          else { AM.speak('Let me listen again. ' + label); renderNodeList(containerId, onSelect, label); }
        });
      } else {
        AM.speak(`Could not find "${spoken}". Please choose from the list.`);
      }
    });
  }

  // Store callback
  window._navNodeSelectCallback = onSelect;
}

window.onSelectNode = function(nodeId, label, containerId) {
  if (window._navNodeSelectCallback) {
    window._navNodeSelectCallback(nodeId, label);
    window._navNodeSelectCallback = null;
  }
};

function getNodeIcon(type) {
  const icons = { ROOM: '🚪', CORRIDOR: '🔸', STAIRS: '🪜', ELEVATOR: '🛗', ENTRY: '🟢', EXIT: '🔴', JUNCTION: '🔀' };
  return icons[type] || '📍';
}

// ===== PATHFINDING =====
async function findPath() {
  if (!navState.building || !navState.startNodeId || !navState.endNodeId) {
    showError('Please select start and destination.'); return;
  }
  showLoading('Calculating best path...');
  try {
    const res = await api.findPath(
      navState.building.buildingId,
      navState.floor.floorNumber,
      navState.startNodeId,
      navState.endNodeId,
      false
    );
    hideLoading();
    if (res.success) {
      navState.steps = res.data.steps;
      navState.currentStep = 0;
      navState.isNavigating = true;
      AM.speak(`Path found. ${res.data.totalSteps} steps, approximately ${res.data.totalDistance} meters. Starting navigation.`);
      AM.vibratePattern('SUCCESS');
      startNavigation();
    }
  } catch(err) {
    hideLoading();
    showError(err.message || 'Could not find a path.');
  }
}

// ===== NAVIGATION GUIDANCE =====
function startNavigation() {
  showNavSection('nav-guidance');
  renderNavStep(navState.currentStep);

  const type = AM.getCurrentType();
  if (type === 'DEAF' || type === 'DEAF_MUTE') renderBlueprintMap();

  // Controls
  document.getElementById('btn-next-step')?.addEventListener('click', nextNavStep);
  document.getElementById('btn-prev-step')?.addEventListener('click', prevNavStep);
  document.getElementById('btn-restart-nav')?.addEventListener('click', () => { navState.currentStep = 0; renderNavStep(0); });
  document.getElementById('btn-end-nav')?.addEventListener('click', endNavigation);

  // Swipe gesture for BLIND users
  AM.attachGestureDetector(document.getElementById('page-indoor-nav'), {
    swipeLeft: () => nextNavStep(),
    swipeRight: () => prevNavStep(),
    doubleTap: () => repeatCurrentStep()
  });
}

function renderNavStep(idx) {
  const step = navState.steps[idx];
  if (!step) return;
  const total = navState.steps.length;
  const type = AM.getCurrentType();

  // Update all step display elements
  const el = id => document.getElementById(id);
  if (el('nav-step-num')) el('nav-step-num').textContent = `Step ${idx + 1} of ${total}`;
  if (el('nav-direction-icon')) el('nav-direction-icon').textContent = getDirectionIcon(step.direction);
  if (el('nav-direction-label')) el('nav-direction-label').textContent = getDirectionLabel(step.direction);
  if (el('nav-instruction')) el('nav-instruction').textContent = step.instruction;
  if (el('nav-distance')) el('nav-distance').textContent = step.distance ? `${step.distance}m` : '';
  if (el('nav-location-label')) el('nav-location-label').textContent = step.nodeLabel;

  // Progress bar
  const progress = (idx / (total - 1)) * 100;
  if (el('nav-progress')) el('nav-progress').style.width = `${progress}%`;

  // Prev/Next button states
  if (el('btn-prev-step')) el('btn-prev-step').disabled = idx === 0;
  if (el('btn-next-step')) el('btn-next-step').disabled = idx === total - 1;

  // Adaptive output for each disability type
  deliverNavStep(step, type);

  // Highlight current step in list
  document.querySelectorAll('.nav-step-item').forEach((el, i) => {
    el.classList.toggle('current', i === idx);
    el.classList.toggle('completed', i < idx);
  });
}

function deliverNavStep(step, type) {
  if (step.direction === 'ARRIVED') {
    // DESTINATION REACHED
    AM.speak(`You have arrived at ${step.nodeLabel}.`);
    AM.vibratePattern('NAV_STOP');
    AM.vibratePattern('DESTINATION_REACHED');
    if (type === 'DEAF' || type === 'DEAF_MUTE') {
      AM.showVisualAlert(`🏁 Arrived at ${step.nodeLabel}!`, 'success');
    }
    return;
  }

  // Voice delivery
  if (AM.isVoiceOutputAvailable()) AM.speak(step.instruction);

  // Haptic delivery based on direction
  const hapticMap = {
    LEFT: 'NAV_TURN_LEFT', RIGHT: 'NAV_TURN_RIGHT',
    STRAIGHT: 'NAV_GO_STRAIGHT', START: 'SUCCESS'
  };
  const haptic = hapticMap[step.direction] || 'NAV_GO_STRAIGHT';
  AM.vibratePattern(haptic);

  // Visual delivery (DEAF/DEAF_MUTE/MUTE)
  if (AM.isVisualAvailable() && (type === 'DEAF' || type === 'DEAF_MUTE')) {
    updateBlueprintHighlight(step);
  }
}

function nextNavStep() {
  if (navState.currentStep < navState.steps.length - 1) {
    navState.currentStep++;
    renderNavStep(navState.currentStep);
  }
}

function prevNavStep() {
  if (navState.currentStep > 0) {
    navState.currentStep--;
    renderNavStep(navState.currentStep);
  }
}

function repeatCurrentStep() {
  const step = navState.steps[navState.currentStep];
  if (step) deliverNavStep(step, AM.getCurrentType());
}

function endNavigation() {
  navState.isNavigating = false;
  AM.speak('Navigation ended.');
  showNavSection('nav-home');
}

// ===== BLUEPRINT MAP RENDERER =====
function renderBlueprintMap() {
  const canvas = document.getElementById('blueprint-canvas');
  if (!canvas || !navState.floor) return;

  const nodes = navState.floor.nodes;
  const edges = navState.floor.edges;
  const W = canvas.width = canvas.offsetWidth || 320;
  const H = canvas.height = 200;
  const ctx = canvas.getContext('2d');

  if (!nodes.length) return;

  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 24;
  const scaleX = (W - pad * 2) / Math.max(1, maxX - minX);
  const scaleY = (H - pad * 2) / Math.max(1, maxY - minY);

  const toScreen = (x, y) => ({
    sx: pad + (x - minX) * scaleX,
    sy: pad + (y - minY) * scaleY
  });

  const nodeMap = {};
  nodes.forEach(n => { nodeMap[n.nodeId] = n; });

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Draw edges
  edges.forEach(e => {
    const from = nodeMap[e.fromNodeId], to = nodeMap[e.toNodeId];
    if (!from || !to) return;
    const { sx: fx, sy: fy } = toScreen(from.x, from.y);
    const { sx: tx, sy: ty } = toScreen(to.x, to.y);
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = '#E5E5EA';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // Draw path
  if (navState.steps.length > 0) {
    ctx.beginPath();
    navState.steps.forEach((step, i) => {
      const n = nodeMap[step.nodeId];
      if (!n) return;
      const { sx, sy } = toScreen(n.x, n.y);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.strokeStyle = '#0066FF';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Draw nodes
  nodes.forEach(n => {
    const { sx, sy } = toScreen(n.x, n.y);
    const pathNode = navState.steps.find(s => s.nodeId === n.nodeId);
    const isCurrent = navState.steps[navState.currentStep]?.nodeId === n.nodeId;
    const isStart = n.nodeId === navState.startNodeId;
    const isEnd = n.nodeId === navState.endNodeId;

    ctx.beginPath();
    ctx.arc(sx, sy, isCurrent ? 8 : 5, 0, Math.PI * 2);
    ctx.fillStyle = isCurrent ? '#FF9500' : isEnd ? '#FF3B30' : isStart ? '#34C759' : pathNode ? '#0066FF' : '#E5E5EA';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Label for important nodes
    if (isStart || isEnd || isCurrent) {
      ctx.font = '9px Space Grotesk, sans-serif';
      ctx.fillStyle = '#0A0A0A';
      ctx.fillText(n.label.substring(0, 12), sx + 8, sy + 4);
    }
  });
}

function updateBlueprintHighlight(step) {
  renderBlueprintMap(); // Re-render with current step highlighted
}

// ===== NAV SECTION SWITCHER =====
function showNavSection(section) {
  const sections = ['nav-home', 'qr-camera', 'location-selector', 'destination-selector', 'nav-guidance'];
  sections.forEach(s => {
    const el = document.getElementById(`nav-section-${s}`);
    if (el) el.style.display = s === section ? 'block' : 'none';
  });
}

// Manual QR input handler
window.submitManualQR = function() {
  const input = document.getElementById('manual-qr-value');
  if (input?.value?.trim()) processQRCode(input.value.trim());
};

router.register('indoor-nav', async () => {
  if (!await requireAuth()) return;
  showNavSection('nav-home');
  initIndoorNav();
});
