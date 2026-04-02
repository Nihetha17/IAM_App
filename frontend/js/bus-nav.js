/**
 * IAMApp - Phase 5: Bus Navigation
 * GPS tracking, Haversine stop detection, adaptive alerts
 */

const busState = {
  routes: [],
  selectedRoute: null,
  selectedDest: null,
  journey: null,
  isTracking: false,
  watchId: null,
  lastLocation: null,
  stopsRemaining: 0,
  alertedStops: new Set(),
  locationInterval: null
};

async function initBusNav() {
  const type = AM.getCurrentType();
  busState.routes = [];
  busState.selectedRoute = null;
  busState.selectedDest = null;
  busState.journey = null;
  busState.isTracking = false;
  busState.alertedStops = new Set();

  if (AM.isVoiceOutputAvailable()) AM.speak('Bus Navigation. Loading available routes.');
  AM.vibratePattern('TAP_FEEDBACK');

  showBusSection('route-select');

  // Seed demo routes
  try { await api.seedBusDemo(); } catch(e) {}

  await loadRoutes();
}

async function loadRoutes() {
  showLoading('Loading bus routes...');
  try {
    const res = await api.getBusRoutes();
    hideLoading();
    if (res.success) {
      busState.routes = res.data.routes;
      renderRouteList();
    }
  } catch(err) {
    hideLoading();
    showError('Could not load routes. Check connection.');
  }
}

function renderRouteList() {
  const type = AM.getCurrentType();
  const container = document.getElementById('route-list-container');
  if (!container) return;

  if (!busState.routes.length) {
    container.innerHTML = '<p style="color:var(--text-muted);padding:16px;text-align:center">No routes available.</p>';
    return;
  }

  container.innerHTML = busState.routes.map(r => `
    <div class="card card-hover" style="margin-bottom:10px;cursor:pointer;padding:16px" onclick="selectRoute('${r.routeId}')">
      <div style="font-weight:700;font-size:1rem">${r.routeName}</div>
      <div style="font-size:0.85rem;color:var(--text-muted);margin-top:4px">${r.description || ''}</div>
      <div style="font-size:0.8rem;color:var(--primary);margin-top:6px">${r.stops.length} stops</div>
    </div>
  `).join('');

  if (AM.isVoiceOutputAvailable()) {
    const names = busState.routes.map(r => r.routeName).join(', ');
    AM.speak(`${busState.routes.length} routes available: ${names}. Say the route name or tap to select.`);

    AM.startListening((spoken) => {
      const match = busState.routes.find(r => r.routeName.toLowerCase().includes(spoken.toLowerCase()));
      if (match) selectRoute(match.routeId);
      else AM.speak('Route not found. Please tap from the list.');
    });
  }
}

window.selectRoute = async function(routeId) {
  AM.vibratePattern('TAP_FEEDBACK');
  showLoading('Loading route...');
  try {
    const res = await api.getBusRoute(routeId);
    hideLoading();
    if (res.success) {
      busState.selectedRoute = res.data.route;
      AM.speak(`Route selected: ${res.data.route.routeName}. Now select your destination stop.`);
      showBusSection('stop-select');
      renderStopList();
    }
  } catch(err) { hideLoading(); showError(err.message); }
};

function renderStopList() {
  const container = document.getElementById('stop-list-container');
  const route = busState.selectedRoute;
  if (!container || !route) return;

  const sortedStops = route.stops.sort((a, b) => a.sequenceOrder - b.sequenceOrder);

  container.innerHTML = `<div class="stop-list">` + sortedStops.map(stop => `
    <div class="stop-item" onclick="selectDestinationStop('${stop.stopId}','${stop.stopName}')">
      <div class="stop-dot" style="cursor:pointer"></div>
      <div>
        <div class="stop-name" style="cursor:pointer">${stop.stopName}</div>
        <div class="stop-dist">Stop ${stop.sequenceOrder}</div>
      </div>
    </div>
  `).join('') + `</div>`;

  if (AM.isVoiceOutputAvailable()) {
    const stopNames = sortedStops.map(s => s.stopName).join(', ');
    AM.speak(`Stops: ${stopNames}. Say the destination stop name.`);
    AM.startListening((spoken) => {
      const match = sortedStops.find(s => s.stopName.toLowerCase().includes(spoken.toLowerCase()));
      if (match) selectDestinationStop(match.stopId, match.stopName);
      else AM.speak('Stop not found. Tap from the list.');
    });
  }
}

window.selectDestinationStop = async function(stopId, stopName) {
  AM.vibratePattern('SUCCESS');
  busState.selectedDest = { stopId, stopName };

  AM.speak(`Destination: ${stopName}. Tap "I Boarded" when you get on the bus.`);
  AM.showVisualAlert(`Destination: ${stopName}`, 'success');

  showBusSection('boarding');
  renderBoardingScreen();
};

function renderBoardingScreen() {
  const el = id => document.getElementById(id);
  if (el('boarding-dest-name')) el('boarding-dest-name').textContent = busState.selectedDest?.stopName;
  if (el('boarding-route-name')) el('boarding-route-name').textContent = busState.selectedRoute?.routeName;

  const stopCount = busState.selectedRoute?.stops?.filter(s =>
    s.sequenceOrder <= busState.selectedRoute.stops.find(x => x.stopId === busState.selectedDest.stopId)?.sequenceOrder
  ).length;
  if (el('boarding-stop-count')) el('boarding-stop-count').textContent = `${stopCount || '?'} stops away`;

  // Board button
  const boardBtn = el('btn-boarded');
  if (boardBtn) {
    boardBtn.addEventListener('click', confirmBoarding);
    // Long press for BLIND_DEAF
    let lt = null;
    boardBtn.addEventListener('mousedown', () => { lt = setTimeout(() => confirmBoarding(), 2000); });
    boardBtn.addEventListener('mouseup', () => clearTimeout(lt));
    boardBtn.addEventListener('touchstart', () => { lt = setTimeout(() => confirmBoarding(), 2000); }, { passive: true });
    boardBtn.addEventListener('touchend', () => clearTimeout(lt), { passive: true });
  }

  if (AM.isVoiceOutputAvailable()) {
    AM.speak(`You are traveling to ${busState.selectedDest.stopName}. Press and hold when you board the bus, or say "boarded".`);
    AM.startListening((resp) => { if (resp.includes('board') || resp.includes('yes')) confirmBoarding(); });
  }

  // BLIND_DEAF vibration instruction
  if (AM.getCurrentType() === 'BLIND_DEAF') {
    AM.vibratePattern('STOP_APPROACHING');
    setTimeout(() => AM.vibratePattern('CONFIRM_YES'), 1500);
  }
}

async function confirmBoarding() {
  AM.vibratePattern('SUCCESS');
  if (AM.isVoiceOutputAvailable()) AM.speak('Boarding confirmed! Tracking your journey to ' + busState.selectedDest.stopName);
  AM.showVisualAlert('Journey started! Tracking...', 'success');

  showLoading('Starting journey...');
  try {
    const startRes = await api.startJourney(
      busState.selectedRoute.routeId,
      busState.selectedDest.stopId
    );
    if (!startRes.success) { hideLoading(); showError(startRes.message); return; }

    busState.journey = startRes.data.journey;
    await api.boardBus(busState.journey.journeyId);
    busState.isTracking = true;
    hideLoading();

    showBusSection('tracking');
    renderTrackingScreen();
    startGPSTracking();
  } catch(err) { hideLoading(); showError(err.message); }
}

function renderTrackingScreen() {
  const el = id => document.getElementById(id);
  if (el('tracking-dest')) el('tracking-dest').textContent = busState.selectedDest?.stopName;
  if (el('tracking-route')) el('tracking-route').textContent = busState.selectedRoute?.routeName;

  // Stop journey button
  const stopBtn = el('btn-stop-journey');
  if (stopBtn) stopBtn.addEventListener('click', stopJourney);

  // Tap for status (BLIND users)
  const tapZone = el('bus-tap-zone');
  if (tapZone) {
    tapZone.addEventListener('click', () => {
      if (busState.lastLocation) {
        AM.speak(`Tracking to ${busState.selectedDest.stopName}. ${busState.stopsRemaining} stops remaining.`);
      } else {
        AM.speak('Getting your location. Please wait.');
      }
    });
  }

  renderStopsProgress();
}

function renderStopsProgress() {
  const stops = busState.selectedRoute?.stops?.sort((a, b) => a.sequenceOrder - b.sequenceOrder) || [];
  const destStop = stops.find(s => s.stopId === busState.selectedDest.stopId);
  const destIdx = stops.indexOf(destStop);
  const stopsInJourney = stops.slice(0, destIdx + 1);

  const container = document.getElementById('journey-stops-list');
  if (!container) return;

  container.innerHTML = stopsInJourney.map((stop, i) => `
    <div class="stop-item" id="stop-item-${stop.stopId}">
      <div class="stop-dot ${i === stopsInJourney.length - 1 ? 'destination' : ''}" id="dot-${stop.stopId}"></div>
      <div>
        <div class="stop-name">${stop.stopName}</div>
        <div class="stop-dist" id="dist-${stop.stopId}">—</div>
      </div>
    </div>
  `).join('');
}

function startGPSTracking() {
  if (!navigator.geolocation) {
    showError('GPS not available. Cannot track stops.');
    simulateGPSForDemo();
    return;
  }

  busState.watchId = navigator.geolocation.watchPosition(
    pos => handleLocationUpdate(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
    err => { console.warn('GPS error:', err); simulateGPSForDemo(); },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
  );
}

function simulateGPSForDemo() {
  // For demo: simulate movement through stops
  AM.showVisualAlert('Demo mode: simulating GPS movement', 'warning');
  AM.speak('Using simulated GPS for demonstration.');

  const stops = busState.selectedRoute?.stops?.sort((a, b) => a.sequenceOrder - b.sequenceOrder) || [];
  let simIdx = 0;

  busState.locationInterval = setInterval(async () => {
    if (!busState.isTracking || simIdx >= stops.length) {
      clearInterval(busState.locationInterval);
      return;
    }
    const stop = stops[simIdx];
    // Simulate being slightly before the stop
    const simLat = stop.latitude + (Math.random() - 0.5) * 0.0001;
    const simLon = stop.longitude + (Math.random() - 0.5) * 0.0001;
    await handleLocationUpdate(simLat, simLon, 10);
    simIdx++;
  }, 4000);
}

async function handleLocationUpdate(lat, lon, accuracy) {
  if (!busState.isTracking || !busState.journey) return;
  busState.lastLocation = { lat, lon };

  try {
    const res = await api.updateBusLocation(busState.journey.journeyId, lat, lon);
    if (!res.success) return;

    const data = res.data;
    busState.stopsRemaining = data.stopsRemaining;

    updateTrackingUI(data);
    checkStopAlerts(data);

    if (data.journeyStatus === 'COMPLETED') {
      triggerDestinationReached(data.destination);
    }
  } catch(err) { console.warn('Location update failed:', err); }
}

function updateTrackingUI(data) {
  const el = id => document.getElementById(id);

  if (el('tracking-current-stop')) el('tracking-current-stop').textContent = data.nearestStop?.stopName || '—';
  if (el('tracking-stops-remain')) el('tracking-stops-remain').textContent = `${data.stopsRemaining} stops remaining`;
  if (el('tracking-dist-dest')) el('tracking-dist-dest').textContent = `${data.destinationDistance}m to destination`;

  // Update stop list dots
  data.allStopStatuses?.forEach(s => {
    const dot = document.getElementById(`dot-${s.stopId}`);
    const distEl = document.getElementById(`dist-${s.stopId}`);
    if (dot) {
      dot.classList.remove('passed', 'current');
      if (s.status === 'ARRIVED') dot.classList.add('passed');
      if (s.stopId === data.nearestStop?.stopId) dot.classList.add('current');
    }
    if (distEl) distEl.textContent = `${s.distance}m away`;
  });
}

function checkStopAlerts(data) {
  const type = AM.getCurrentType();
  const nearestId = data.nearestStop?.stopId;
  const destId = busState.selectedDest.stopId;

  if (!nearestId || busState.alertedStops.has(nearestId + '_' + data.nearestStopStatus)) return;

  // APPROACHING NEXT STOP (~50m)
  if (data.nearestStopStatus === 'APPROACHING') {
    busState.alertedStops.add(nearestId + '_APPROACHING');
    const stopName = data.nearestStop.stopName;

    if (type === 'BLIND' || type === 'BLIND_MUTE') AM.speak(`Next stop: ${stopName}. Get ready.`);
    if (AM.isVisualAvailable()) AM.showVisualAlert(`Next: ${stopName}`, 'warning');
    AM.vibratePattern('STOP_APPROACHING');
  }

  // DESTINATION NEAR (2 stops away)
  if (data.stopsRemaining === 2 && !busState.alertedStops.has('DEST_NEAR')) {
    busState.alertedStops.add('DEST_NEAR');
    if (AM.isVoiceOutputAvailable()) AM.speak(`Your destination is 2 stops away. Get ready to exit.`);
    if (AM.isVisualAvailable()) AM.showVisualAlert('⚠️ Destination in 2 stops!', 'warning');
    AM.vibratePattern('DESTINATION_NEAR');
  }

  // DESTINATION ARRIVED
  if (data.nearestStop?.stopId === destId && (data.nearestStopStatus === 'ARRIVING' || data.nearestStopStatus === 'ARRIVED' || data.destinationStatus === 'ARRIVED')) {
    triggerDestinationReached(data.destination);
  }
}

function triggerDestinationReached(stop) {
  if (busState.alertedStops.has('DESTINATION_REACHED')) return;
  busState.alertedStops.add('DESTINATION_REACHED');

  const type = AM.getCurrentType();
  const stopName = stop?.stopName || busState.selectedDest.stopName;

  // CRITICAL: must be impossible to miss
  if (type === 'BLIND' || type === 'BLIND_MUTE') {
    AM.speak(`THIS IS YOUR STOP! GET DOWN NOW! ${stopName}. Exit the bus immediately.`, true);
    AM.speak(`THIS IS YOUR STOP! GET DOWN NOW! ${stopName}.`);
  }

  if (AM.isVisualAvailable()) {
    showFullscreenAlert(`🛑 GET DOWN NOW!\n${stopName}`, stopName);
  }

  if (type === 'BLIND_DEAF') {
    // Must be impossible to ignore: 5 strong vibrations
    let count = 0;
    const urgentVib = setInterval(() => {
      AM.vibratePattern('DESTINATION_REACHED');
      count++;
      if (count >= 5) clearInterval(urgentVib);
    }, 2500);
  } else {
    AM.vibrateRepeat('DESTINATION_REACHED', 3, 2500);
  }

  if (type === 'DEAF' || type === 'DEAF_MUTE') {
    AM.flashScreen();
    setTimeout(() => AM.flashScreen(), 500);
    setTimeout(() => AM.flashScreen(), 1000);
  }
}

function showFullscreenAlert(message, stopName) {
  const existing = document.getElementById('bus-fullscreen-alert');
  if (existing) existing.remove();

  const alert = document.createElement('div');
  alert.id = 'bus-fullscreen-alert';
  alert.className = 'alert-fullscreen';
  alert.innerHTML = `
    <div style="font-size:4rem;margin-bottom:16px">🛑</div>
    <h1>GET DOWN NOW!</h1>
    <p>${stopName}</p>
    <button class="btn btn-xl" style="margin-top:32px;background:rgba(255,255,255,0.2);border:2px solid #fff;color:#fff"
      onclick="document.getElementById('bus-fullscreen-alert').remove(); stopJourney();">
      ✅ I Got Down
    </button>
  `;
  document.body.appendChild(alert);
  setTimeout(() => { if (alert.parentNode) alert.remove(); }, 30000);
}

async function stopJourney() {
  busState.isTracking = false;
  if (busState.watchId) navigator.geolocation.clearWatch(busState.watchId);
  if (busState.locationInterval) clearInterval(busState.locationInterval);

  if (busState.journey) {
    try { await api.completeJourney(busState.journey.journeyId); } catch(e) {}
  }

  AM.speak('Journey tracking stopped.');
  AM.vibratePattern('SUCCESS');
  showBusSection('route-select');
  initBusNav();
}

function showBusSection(section) {
  ['route-select', 'stop-select', 'boarding', 'tracking'].forEach(s => {
    const el = document.getElementById(`bus-section-${s}`);
    if (el) el.style.display = s === section ? 'block' : 'none';
  });
}

router.register('bus-nav', async () => {
  if (!await requireAuth()) return;
  initBusNav();
});
