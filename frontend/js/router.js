/**
 * IAMApp Router & State Manager
 * Single-page app routing and global state
 */

class AppState {
  constructor() {
    this.currentPage = null;
    this.navData = {};           // indoor navigation state
    this.busData = {};           // bus journey state
    this.ocrData = {};           // OCR result
    this.sosActive = false;
    this.sosEventId = null;
    this.sosInterval = null;
    this.trainingModules = [];
    this.activeTrainingModule = null;
    this.onboardingAnswers = [];  // [canSee, canHear, canSpeak]
    this.onboardingStep = 0;
    this.registrationData = {};
  }

  reset() {
    this.navData = {};
    this.busData = {};
    this.ocrData = {};
  }
}

const appState = new AppState();

class Router {
  constructor() {
    this._routes = {};
    this._currentPage = null;
    this._history = [];
  }

  register(pageId, handler) {
    this._routes[pageId] = handler;
  }

  async navigate(pageId, params = {}) {
    // Hide all pages
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));

    const targetEl = document.getElementById(`page-${pageId}`);
    if (!targetEl) { console.error(`Page not found: page-${pageId}`); return; }

    targetEl.classList.add('active');
    this._history.push(this._currentPage);
    this._currentPage = pageId;

    // Update floating SOS visibility
    const sosFloat = document.getElementById('sos-float');
    if (sosFloat) {
      const hideOnPages = ['onboarding', 'training', 'sos'];
      sosFloat.classList.toggle('hidden', hideOnPages.includes(pageId));
    }

    // Run page handler if registered
    if (this._routes[pageId]) {
      try { await this._routes[pageId](params); } catch(e) { console.error(`Error in page handler for ${pageId}:`, e); }
    }

    // Scroll to top
    window.scrollTo(0, 0);
  }

  back() {
    const prev = this._history.pop();
    if (prev) this.navigate(prev);
  }

  getCurrentPage() { return this._currentPage; }
}

const router = new Router();

// ===== UTILITY FUNCTIONS =====
function showLoading(message = 'Loading...') {
  let overlay = document.getElementById('loading-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'loading-overlay';
    overlay.style.cssText = `
      position:fixed;inset:0;background:rgba(255,255,255,0.9);
      display:flex;align-items:center;justify-content:center;
      flex-direction:column;gap:16px;z-index:9998;
      font-family:var(--font-body);font-size:1rem;color:var(--text-muted);
    `;
    overlay.innerHTML = `
      <div style="width:40px;height:40px;border:3px solid var(--border);border-top-color:var(--primary);border-radius:50%;animation:spin 0.8s linear infinite;"></div>
      <span id="loading-msg">${message}</span>
    `;
    const style = document.createElement('style');
    style.textContent = '@keyframes spin{to{transform:rotate(360deg)}}';
    document.head.appendChild(style);
    document.body.appendChild(overlay);
  }
  document.getElementById('loading-msg').textContent = message;
  overlay.style.display = 'flex';
}

function hideLoading() {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.style.display = 'none';
}

function showError(message) {
  AM.showVisualAlert(message, 'error');
  if (AM.isVoiceOutputAvailable()) AM.speak(message, true);
  AM.vibratePattern('ERROR');
}

function showSuccess(message) {
  AM.showVisualAlert(message, 'success');
  if (AM.isVoiceOutputAvailable()) AM.speak(message);
  AM.vibratePattern('SUCCESS');
}

function formatDate(dateString) {
  const d = new Date(dateString);
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function getDirectionIcon(direction) {
  const icons = { LEFT: '⬅️', RIGHT: '➡️', STRAIGHT: '⬆️', START: '🟢', ARRIVED: '🏁', UP: '⬆️' };
  return icons[direction] || '⬆️';
}

function getDirectionLabel(direction) {
  const labels = { LEFT: 'Turn Left', RIGHT: 'Turn Right', STRAIGHT: 'Go Straight', START: 'Start', ARRIVED: 'Arrived!' };
  return labels[direction] || direction;
}

async function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      err => reject(err),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  });
}

function renderDisabilityBadge(type) {
  const labels = {
    BLIND: '👁‍🗨 BLIND', DEAF: '👂 DEAF', MUTE: '🔇 MUTE',
    BLIND_DEAF: '🔕 BLIND+DEAF', BLIND_MUTE: '🔇 BLIND+MUTE', DEAF_MUTE: '🔕 DEAF+MUTE'
  };
  return labels[type] || type;
}

// Guard for authenticated routes
async function requireAuth() {
  if (!api.isAuthenticated()) { router.navigate('login'); return false; }
  return true;
}

// Guard for completed training
async function requireTraining() {
  const user = api.getUser();
  if (!user) { router.navigate('login'); return false; }
  if (!user.trainingCompleted) { router.navigate('training'); return false; }
  return true;
}

// Global volume/triple-press SOS detection
let volumeKeyPresses = [];
document.addEventListener('keydown', (e) => {
  if (e.key === 'F9') { // Simulate volume down for desktop testing
    const now = Date.now();
    volumeKeyPresses = volumeKeyPresses.filter(t => now - t < 2000);
    volumeKeyPresses.push(now);
    if (volumeKeyPresses.length >= 3) {
      volumeKeyPresses = [];
      triggerSOSFlow('HARDWARE_KEY');
    }
  }
});

async function triggerSOSFlow(method = 'BUTTON') {
  if (appState.sosActive) return;
  router.navigate('sos', { triggerMethod: method });
}

// Listen for unauthorized events
window.addEventListener('iamapp:unauthorized', () => { router.navigate('login'); });
