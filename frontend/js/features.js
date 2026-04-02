/**
 * IAMApp - Phase 6: OCR, Phase 7: SOS, Phase 8: Training, Settings
 */

// ===========================
// PHASE 6: OCR
// ===========================
const ocrState = { stream: null, result: null, speaking: false, currentLine: 0, lines: [] };

async function initOCR() {
  const type = AM.getCurrentType();
  ocrState.result = null;
  ocrState.stream = null;
  showOCRSection('ocr-select');

  if (AM.isVoiceOutputAvailable()) AM.speak('Document Scanner. Say scan to use camera, or upload to select a file.');

  const scanBtn = document.getElementById('ocr-btn-scan');
  const uploadBtn = document.getElementById('ocr-btn-upload');
  const uploadInput = document.getElementById('ocr-file-input');

  if (scanBtn) scanBtn.addEventListener('click', startOCRCamera);
  if (uploadBtn) uploadBtn.addEventListener('click', () => uploadInput?.click());
  if (uploadInput) uploadInput.addEventListener('change', (e) => handleFileUpload(e.target.files[0]));

  if (type === 'BLIND_DEAF') {
    const zone = document.getElementById('ocr-select-zone');
    if (zone) {
      AM.attachGestureDetector(zone, {
        singleTap: () => { AM.vibratePattern('QR_DETECTED'); startOCRCamera(); },
        doubleTap: () => { AM.vibratePattern('OCR_KEYWORD'); uploadInput?.click(); }
      });
    }
    AM.vibratePattern('QR_DETECTED'); // 1 tap hint for camera
  }

  if (AM.isVoiceOutputAvailable()) {
    AM.startListening((cmd) => {
      if (cmd.includes('scan') || cmd.includes('camera')) startOCRCamera();
      else if (cmd.includes('upload') || cmd.includes('file')) uploadInput?.click();
    });
  }
}

async function startOCRCamera() {
  if (AM.isVoiceOutputAvailable()) AM.speak('Point camera at document. Move closer. Hold steady.');
  AM.vibratePattern('TAP_FEEDBACK');
  showOCRSection('ocr-camera');

  const video = document.getElementById('ocr-video');
  try {
    ocrState.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (video) { video.srcObject = ocrState.stream; video.play(); }
    const captureBtn = document.getElementById('ocr-capture-btn');
    if (captureBtn) captureBtn.addEventListener('click', captureAndOCR);
    if (AM.isVoiceOutputAvailable()) AM.speak('Camera ready. Tap capture when document is in view.');
  } catch(err) {
    AM.speak('Camera unavailable. Please use the demo text or upload a file.');
    showOCRSection('ocr-select');
  }
}

async function captureAndOCR() {
  AM.vibratePattern('QR_DETECTED');
  if (AM.isVoiceOutputAvailable()) AM.speak('Scanning... Please hold still.');

  const video = document.getElementById('ocr-video');
  const canvas = document.createElement('canvas');
  if (video) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext('2d').drawImage(video, 0, 0); }

  stopOCRCamera();
  showLoading('Processing document...');

  // Demo: use sample text since we don't have real ML Kit in web
  const demoText = `INVOICE\nInvoice #1042\nDate: 15/03/2025\nBill To: John Smith\n42 Tech Street, Chennai - 600001\n\nItem: Software License - $1,200.00\nItem: Maintenance Plan - $4,030.00\nSubtotal: $5,230.00\nTax (18%): $941.40\nTotal Amount Due: $6,171.40\n\nPayment Due: April 1st, 2025\nContact: billing@techcorp.com\nPhone: +91 98765 43210\n\nThank you for your business!`;

  setTimeout(async () => {
    hideLoading();
    await processOCRText(demoText, 'CAMERA');
  }, 1200);
}

async function handleFileUpload(file) {
  if (!file) return;
  AM.vibratePattern('TAP_FEEDBACK');
  showLoading('Reading document...');

  // For demo, use sample invoice text
  const sampleText = `RECEIPT\nStore: SuperMart\nDate: 01/04/2025\nCashier: Alice\n\nItem 1: Bread - $2.50\nItem 2: Milk - $1.80\nItem 3: Eggs (12) - $3.20\nSubtotal: $7.50\nDiscount: -$0.50\nTotal: $7.00\nCash Paid: $10.00\nChange: $3.00\n\nThank you for shopping!\nCustomer Care: 1800-123-456`;

  setTimeout(async () => {
    hideLoading();
    await processOCRText(sampleText, 'UPLOAD');
  }, 800);
}

async function processOCRText(rawText, inputType) {
  showLoading('Analyzing content...');
  try {
    const res = await api.processOCRText(rawText, inputType);
    hideLoading();
    if (res.success) {
      ocrState.result = res.data;
      showOCRResults(res.data);
    }
  } catch(err) { hideLoading(); showError(err.message || 'OCR processing failed.'); }
}

function showOCRResults(data) {
  const type = AM.getCurrentType();
  showOCRSection('ocr-result');

  if (type === 'BLIND_DEAF') {
    // BLIND_DEAF: keyword-only delivery via vibration
    renderBlindDeafOCR(data);
  } else if (!AM.isVisualAvailable()) {
    // BLIND / BLIND_MUTE: full TTS read
    renderBlindOCR(data);
  } else {
    // Visual users
    renderVisualOCR(data);
  }
}

function renderBlindOCR(data) {
  const el = document.getElementById('ocr-blind-section');
  if (el) el.style.display = 'block';

  ocrState.lines = data.rawText.split('\n').filter(l => l.trim());
  ocrState.currentLine = 0;
  ocrState.speaking = false;

  AM.speak(`Scan complete. Found ${data.lineCount} lines of text. Reading now.`);
  setTimeout(() => readNextLine(), 1500);

  const pauseBtn = document.getElementById('ocr-pause-btn');
  const repeatBtn = document.getElementById('ocr-repeat-btn');
  if (pauseBtn) pauseBtn.addEventListener('click', () => {
    if (ocrState.speaking) { AM.stopSpeaking(); ocrState.speaking = false; pauseBtn.textContent = '▶ Resume'; }
    else { ocrState.speaking = true; pauseBtn.textContent = '⏸ Pause'; readNextLine(); }
  });
  if (repeatBtn) repeatBtn.addEventListener('click', () => { ocrState.currentLine = Math.max(0, ocrState.currentLine - 1); readNextLine(); });

  AM.attachGestureDetector(document.getElementById('page-ocr'), {
    singleTap: () => { ocrState.speaking ? AM.stopSpeaking() : readNextLine(); },
    swipeDown: () => { ocrState.currentLine = Math.max(0, ocrState.currentLine - 1); readNextLine(); },
    swipeUp: () => readNextLine()
  });
}

function readNextLine() {
  if (ocrState.currentLine >= ocrState.lines.length) {
    AM.speak('End of document.');
    return;
  }
  const line = ocrState.lines[ocrState.currentLine];
  ocrState.currentLine++;
  ocrState.speaking = true;
  AM.speak(line);
  setTimeout(() => readNextLine(), 2000 + line.length * 60);
}

function renderBlindDeafOCR(data) {
  const el = document.getElementById('ocr-bd-section');
  if (el) el.style.display = 'block';

  const keywords = data.allKeyInfo || data.keywords || [];
  let kIdx = 0;

  const kContainer = document.getElementById('bd-keywords');
  if (kContainer) {
    kContainer.innerHTML = keywords.map((k, i) => `
      <div class="keyword-chip" id="kw-${i}" style="opacity:0.4">${k}</div>
    `).join('');
  }

  function deliverNextKeyword() {
    if (kIdx >= keywords.length) { AM.vibratePattern('SUCCESS'); return; }
    const chip = document.getElementById(`kw-${kIdx}`);
    if (chip) chip.style.opacity = '1';
    AM.vibratePattern('OCR_KEYWORD');
    kIdx++;
    setTimeout(deliverNextKeyword, 2000);
  }

  AM.vibratePattern('TAP_FEEDBACK');
  setTimeout(deliverNextKeyword, 800);

  const zone = document.getElementById('bd-tap-zone');
  if (zone) {
    AM.attachGestureDetector(zone, {
      singleTap: () => deliverNextKeyword(),
      doubleTap: () => { kIdx = Math.max(0, kIdx - 1); deliverNextKeyword(); }
    });
  }
}

function renderVisualOCR(data) {
  const el = document.getElementById('ocr-visual-section');
  if (el) el.style.display = 'block';

  const textBlock = document.getElementById('ocr-text-output');
  if (textBlock) textBlock.textContent = data.rawText;

  const kwContainer = document.getElementById('ocr-keywords-container');
  if (kwContainer && data.allKeyInfo?.length) {
    kwContainer.innerHTML = `<div style="font-weight:700;margin-bottom:8px">Key Information</div>
      <div class="blind-deaf-keywords">${data.allKeyInfo.map(k => `<span class="keyword-chip">${k}</span>`).join('')}</div>`;
  }

  if (AM.isVoiceOutputAvailable()) {
    AM.speak(`Document scanned. ${data.lineCount} lines found. Reading aloud.`);
    setTimeout(() => AM.speak(data.rawText), 1500);
  }

  const copyBtn = document.getElementById('ocr-copy-btn');
  if (copyBtn) copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(data.rawText);
    showSuccess('Text copied to clipboard!');
  });
}

function stopOCRCamera() {
  if (ocrState.stream) { ocrState.stream.getTracks().forEach(t => t.stop()); ocrState.stream = null; }
}

function showOCRSection(section) {
  ['ocr-select', 'ocr-camera', 'ocr-result'].forEach(s => {
    const el = document.getElementById(`ocr-section-${s}`);
    if (el) el.style.display = s === section ? 'block' : 'none';
  });
  if (section !== 'ocr-camera') stopOCRCamera();
}

router.register('ocr', async () => {
  if (!await requireAuth()) return;
  document.querySelectorAll('#page-ocr .ocr-subsection').forEach(el => el.style.display = 'none');
  initOCR();
});

// ===========================
// PHASE 7: SOS
// ===========================
let sosCountdownTimer = null;
let sosCountdown = 5;
let sosTriggerMethod = 'BUTTON';
let sosEventId = null;

function initSOS(params = {}) {
  sosTriggerMethod = params.triggerMethod || 'BUTTON';
  sosCountdown = 5;
  appState.sosActive = true;

  const type = AM.getCurrentType();
  AM.stopSpeaking();

  // Flash for DEAF users
  if (type === 'DEAF' || type === 'DEAF_MUTE') {
    for (let i = 0; i < 3; i++) setTimeout(() => AM.flashScreen(), i * 300);
  }

  // Strong vibration
  AM.vibratePattern('SOS_TRIGGERED');

  // Voice countdown
  if (AM.isVoiceOutputAvailable()) AM.speak('SOS activated. Say cancel within 5 seconds to abort.');

  startSOSCountdown();
}

function startSOSCountdown() {
  sosCountdown = 5;
  updateSOSCountdownDisplay();
  sosCountdownTimer = setInterval(() => {
    sosCountdown--;
    updateSOSCountdownDisplay();
    if (AM.isVoiceOutputAvailable() && sosCountdown > 0) AM.speak(String(sosCountdown));
    if (AM.getCurrentType() === 'BLIND_DEAF') AM.vibratePattern('KEY_PRESS');
    if (sosCountdown <= 0) {
      clearInterval(sosCountdownTimer);
      sendSOS();
    }
  }, 1000);

  // Cancel listeners
  const cancelBtn = document.getElementById('sos-cancel-btn');
  if (cancelBtn) cancelBtn.addEventListener('click', cancelSOS);

  if (AM.isVoiceOutputAvailable()) {
    AM.startListening((resp) => {
      if (resp.includes('cancel') || resp.includes('stop') || resp.includes('abort')) cancelSOS();
    });
  }

  // BLIND_DEAF: triple tap to cancel
  if (AM.getCurrentType() === 'BLIND_DEAF') {
    const page = document.getElementById('page-sos');
    if (page) {
      AM.attachGestureDetector(page, {
        tripleTap: () => cancelSOS()
      });
    }
  }
}

function updateSOSCountdownDisplay() {
  const el = document.getElementById('sos-countdown-num');
  if (el) el.textContent = sosCountdown;
}

function cancelSOS() {
  clearInterval(sosCountdownTimer);
  AM.stopSpeaking();
  AM.vibratePattern('SOS_CANCELLED');
  if (AM.isVoiceOutputAvailable()) AM.speak('SOS cancelled.');
  AM.showVisualAlert('SOS Cancelled', 'warning');
  appState.sosActive = false;
  setTimeout(() => router.back(), 1000);
}

async function sendSOS() {
  AM.vibratePattern('SOS_CONFIRMED');
  if (AM.isVoiceOutputAvailable()) AM.speak('Sending SOS. Getting your location.');

  const sosPage = document.getElementById('sos-page-content');
  if (sosPage) sosPage.className = 'sos-page sos-sent';
  const countdownEl = document.getElementById('sos-countdown');
  if (countdownEl) countdownEl.style.display = 'none';
  const sentEl = document.getElementById('sos-sent-content');
  if (sentEl) sentEl.style.display = 'flex';

  let lat = 13.0827, lon = 80.2707, accuracy = null, isApproximate = false;

  try {
    const loc = await getCurrentLocation();
    lat = loc.latitude; lon = loc.longitude; accuracy = loc.accuracy;
  } catch(e) {
    isApproximate = true;
    AM.speak('Using approximate location.');
  }

  try {
    const user = api.getUser();
    const res = await api.triggerSOS(lat, lon, accuracy, sosTriggerMethod, isApproximate);
    if (res.success) {
      sosEventId = res.data.eventId;
      appState.sosEventId = sosEventId;

      const type = AM.getCurrentType();
      if (type === 'BLIND' || type === 'BLIND_MUTE') {
        AM.speak(`SOS sent successfully. Help is on the way. Your location has been shared with ${res.data.contactName}.`);
      }
      if (AM.isVisualAvailable()) {
        const mapsLink = document.getElementById('sos-maps-link');
        if (mapsLink) { mapsLink.href = res.data.mapsLink; mapsLink.style.display = 'inline-flex'; }
        const contactEl = document.getElementById('sos-contact-name');
        if (contactEl) contactEl.textContent = res.data.contactName;
      }
      AM.vibrateRepeat('SOS_CONFIRMED', 3, 2000);
    }
  } catch(err) {
    showError('SOS sending failed. Please call emergency services directly: 112');
    AM.speak('SOS failed. Please call 112 for emergency services.');
  }
}

router.register('sos', async (params) => {
  appState.sosActive = true;
  const content = document.getElementById('sos-page-content');
  if (content) content.className = 'sos-page';
  const countdownEl = document.getElementById('sos-countdown');
  if (countdownEl) countdownEl.style.display = 'flex';
  const sentEl = document.getElementById('sos-sent-content');
  if (sentEl) sentEl.style.display = 'none';
  initSOS(params || {});
});

// ===========================
// PHASE 8: TRAINING
// ===========================
async function initTraining() {
  const user = api.getUser();
  if (AM.isVoiceOutputAvailable()) AM.speak('Welcome to training. Complete all modules before using the app.');
  AM.vibratePattern('NAV_GO_STRAIGHT');

  showLoading('Loading training modules...');
  try {
    const res = await api.getTrainingModules();
    hideLoading();
    if (res.success) {
      renderTrainingModules(res.data);
    }
  } catch(err) { hideLoading(); showError(err.message); }
}

function renderTrainingModules(data) {
  const container = document.getElementById('training-modules-list');
  const progressBar = document.getElementById('training-progress-bar');
  const progressText = document.getElementById('training-progress-text');

  const pct = data.totalModules ? (data.completedCount / data.totalModules) * 100 : 0;
  if (progressBar) progressBar.style.width = `${pct}%`;
  if (progressText) progressText.textContent = `${data.completedCount} of ${data.totalModules} complete`;

  if (!container) return;
  container.innerHTML = data.modules.map(m => `
    <div class="training-module" onclick="startTrainingModule('${m.id}')">
      <div class="module-icon ${m.completed ? 'done' : ''}">${getModuleIcon(m.id)}</div>
      <div class="module-info">
        <div class="module-title">${m.title}</div>
        <div class="module-desc">${m.description}</div>
      </div>
      <div class="module-status">${m.completed ? '✅' : '▶️'}</div>
    </div>
  `).join('');

  if (data.allComplete) {
    const completeBtn = document.getElementById('btn-enter-app');
    if (completeBtn) {
      completeBtn.style.display = 'block';
      AM.vibratePattern('TRAINING_COMPLETE');
      AM.speak('All training complete! You are ready to use IAMApp. Tap Enter App to begin.');
      completeBtn.addEventListener('click', () => router.navigate('home'));
    }
  }
}

function getModuleIcon(id) {
  const icons = { gestures: '👆', vibration: '📳', audio_keyboard: '⌨️', sos: '🚨', navigation: '🗺️', ocr: '📄' };
  return icons[id] || '📚';
}

window.startTrainingModule = async function(moduleId) {
  AM.vibratePattern('TAP_FEEDBACK');
  if (AM.isVoiceOutputAvailable()) AM.speak(`Starting module: ${moduleId.replace('_', ' ')}`);

  showLoading('Loading module...');
  await new Promise(r => setTimeout(r, 800));
  hideLoading();

  // Simulate completing the module (in production: show interactive steps)
  AM.showVisualAlert(`Completing: ${moduleId}`, 'info');
  if (AM.isVoiceOutputAvailable()) AM.speak(`Practice complete. Module marked as done.`);
  AM.vibratePattern('SUCCESS');

  try {
    const res = await api.completeModule(moduleId);
    if (res.success) {
      showSuccess(res.message);
      setTimeout(() => initTraining(), 1000);
    }
  } catch(err) { showError(err.message); }
};

router.register('training', async () => {
  initTraining();
  const skipBtn = document.getElementById('btn-skip-training');
  if (skipBtn) skipBtn.addEventListener('click', async () => {
    try {
      await api.forceCompleteTraining();
      router.navigate('home');
    } catch(e) { showError(e.message); }
  });
});

// ===========================
// SETTINGS
// ===========================
function initSettings() {
  const user = api.getUser();
  if (!user) return;

  const nameEl = document.getElementById('settings-user-name');
  const typeEl = document.getElementById('settings-disability-type');
  const emailEl = document.getElementById('settings-email');
  const ecNameEl = document.getElementById('settings-ec-name');
  const ecNumEl = document.getElementById('settings-ec-num');

  if (nameEl) nameEl.textContent = user.name;
  if (typeEl) typeEl.textContent = renderDisabilityBadge(user.disabilityType);
  if (emailEl) emailEl.textContent = user.email;
  if (ecNameEl) ecNameEl.value = user.emergencyContactName || '';
  if (ecNumEl) ecNumEl.value = user.emergencyContactNumber || '';

  if (AM.isVoiceOutputAvailable()) AM.speak('Settings page. Your profile and preferences.');

  const saveBtn = document.getElementById('btn-save-settings');
  if (saveBtn) saveBtn.addEventListener('click', saveSettings);

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', () => {
    api.logout();
    AM.speak('Logged out.');
    router.navigate('login');
  });

  const trainingBtn = document.getElementById('btn-redo-training');
  if (trainingBtn) trainingBtn.addEventListener('click', () => router.navigate('training'));

  const sosTestBtn = document.getElementById('btn-test-sos');
  if (sosTestBtn) sosTestBtn.addEventListener('click', () => triggerSOSFlow('BUTTON'));
}

async function saveSettings() {
  const ecName = document.getElementById('settings-ec-name')?.value?.trim();
  const ecNum = document.getElementById('settings-ec-num')?.value?.trim();
  if (!ecName || !ecNum) { showError('Emergency contact name and number required.'); return; }

  showLoading('Saving...');
  try {
    const res = await api.updateSettings({ emergencyContactName: ecName, emergencyContactNumber: ecNum });
    hideLoading();
    if (res.success) { showSuccess('Settings saved!'); api.setUser(res.data.user); }
  } catch(err) { hideLoading(); showError(err.message); }
}

router.register('settings', async () => {
  if (!await requireAuth()) return;
  initSettings();
});
