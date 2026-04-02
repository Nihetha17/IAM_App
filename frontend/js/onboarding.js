/**
 * IAMApp - Phase 2: Onboarding & Disability Detection
 * Tri-modal: Voice + Visual + Haptic simultaneously
 */

const ONBOARDING_QUESTIONS = [
  { text: 'Can you see this screen?', vibPattern: 'QUESTION_ASKED',   shortLabel: 'Can you see?' },
  { text: 'Can you hear audio?',      vibPattern: 'QUESTION_ASKED_2', shortLabel: 'Can you hear?' },
  { text: 'Can you speak aloud?',     vibPattern: 'QUESTION_ASKED_3', shortLabel: 'Can you speak?' }
];

let _tapBuffer = [];
let _tapTimer = null;
let _questionLocked = false;

function initOnboarding() {
  appState.onboardingAnswers = [];
  appState.onboardingStep = 0;
  _questionLocked = false;
  renderOnboardingStep(0);
}

function renderOnboardingStep(step) {
  const q = ONBOARDING_QUESTIONS[step];
  if (!q) { finishOnboarding(); return; }

  // Update progress dots
  document.querySelectorAll('.onboarding-dot').forEach((dot, i) => {
    dot.classList.remove('active', 'done');
    if (i < step) dot.classList.add('done');
    else if (i === step) dot.classList.add('active');
  });

  // Update question text
  const qText = document.getElementById('onboarding-question');
  if (qText) {
    qText.style.opacity = '0';
    setTimeout(() => {
      qText.textContent = q.text;
      qText.style.opacity = '1';
      qText.style.transition = 'opacity 0.3s ease';
    }, 150);
  }

  // Update step counter
  const stepLabel = document.getElementById('step-label');
  if (stepLabel) stepLabel.textContent = `Question ${step + 1} of 3`;

  // Fire all three channels simultaneously
  _questionLocked = false;
  deliverQuestion(q, step);
}

async function deliverQuestion(q, step) {
  // CHANNEL 1: Voice (if TTS available — we don't know yet, so always try)
  setTimeout(() => AM.speak(q.text), 300);

  // CHANNEL 2: Visual — already in DOM

  // CHANNEL 3: Haptic
  setTimeout(() => AM.vibratePattern(q.vibPattern), 100);

  // Start voice recognition for "yes" / "no"
  startVoiceAnswerListening();

  // Re-vibrate every 4 seconds for BLIND_DEAF who might not have seen/heard
  const reVibeInterval = setInterval(() => {
    if (appState.onboardingStep !== step || _questionLocked) { clearInterval(reVibeInterval); return; }
    AM.vibratePattern(q.vibPattern);
  }, 4000);
}

function startVoiceAnswerListening() {
  AM.startListening((transcript) => {
    const t = transcript.toLowerCase().trim();
    if (t.includes('yes') || t.includes('yeah') || t.includes('yep') || t === 'y') {
      recordOnboardingAnswer(true, 'voice');
    } else if (t.includes('no') || t.includes('nope') || t === 'n') {
      recordOnboardingAnswer(false, 'voice');
    } else {
      // Keep listening if unrecognized
      startVoiceAnswerListening();
    }
  });
}

function recordOnboardingAnswer(answer, channel = 'touch') {
  if (_questionLocked) return;
  _questionLocked = true;

  AM.stopListening();
  appState.onboardingAnswers.push(answer);

  // Confirm feedback
  AM.vibratePattern(answer ? 'CONFIRM_YES' : 'CONFIRM_NO');
  if (AM.isVoiceOutputAvailable()) AM.speak(answer ? 'Yes.' : 'No.');

  // Visual flash
  const btn = document.getElementById(answer ? 'btn-yes' : 'btn-no');
  if (btn) { btn.style.transform = 'scale(0.95)'; setTimeout(() => { if (btn) btn.style.transform = ''; }, 200); }

  const nextStep = appState.onboardingStep + 1;
  appState.onboardingStep = nextStep;

  if (nextStep >= 3) {
    setTimeout(finishOnboarding, 600);
  } else {
    setTimeout(() => renderOnboardingStep(nextStep), 700);
  }
}

function finishOnboarding() {
  const [canSee, canHear, canSpeak] = appState.onboardingAnswers;
  const type = AccessibilityManager.classifyDisability(canSee, canHear, canSpeak);

  AM.setDisabilityType(type);
  localStorage.setItem('iamapp_disability', type);
  localStorage.setItem('iamapp_onboarded', 'true');

  // Confirm to user
  const confirmMsg = `You have been registered as ${type.replace('_', ' ')} user. Please proceed to create your account.`;
  AM.speak(confirmMsg);
  AM.vibratePattern('SUCCESS');
  AM.showVisualAlert(`Profile set: ${renderDisabilityBadge(type)}`, 'success');

  // Store in registration data
  appState.registrationData.disabilityType = type;

  setTimeout(() => router.navigate('register'), 1500);
}

// Gesture-zone tap detection for BLIND_DEAF
function initGestureZone() {
  const zone = document.getElementById('gesture-zone');
  if (!zone) return;

  zone.addEventListener('click', handleGestureZoneTap);
  zone.addEventListener('touchend', (e) => { e.preventDefault(); handleGestureZoneTap(e); }, { passive: false });
}

function handleGestureZoneTap(e) {
  if (_questionLocked) return;

  AM.vibratePattern('TAP_FEEDBACK');
  _tapBuffer.push(Date.now());

  clearTimeout(_tapTimer);
  _tapTimer = setTimeout(() => {
    const count = _tapBuffer.length;
    _tapBuffer = [];
    if (count === 1) {
      // 1 tap = YES
      updateGestureZoneLabel('YES (1 tap)');
      recordOnboardingAnswer(true, 'gesture');
    } else if (count === 2) {
      // 2 taps = NO
      updateGestureZoneLabel('NO (2 taps)');
      recordOnboardingAnswer(false, 'gesture');
    }
  }, 500);
}

function updateGestureZoneLabel(text) {
  const label = document.getElementById('gesture-label');
  if (label) { label.textContent = text; label.style.fontWeight = '700'; label.style.color = 'var(--primary)'; }
}

// Init: attach handlers
function initOnboardingHandlers() {
  const yes = document.getElementById('btn-yes');
  const no = document.getElementById('btn-no');
  if (yes) yes.addEventListener('click', () => recordOnboardingAnswer(true, 'touch'));
  if (no) no.addEventListener('click', () => recordOnboardingAnswer(false, 'touch'));
  initGestureZone();
}

router.register('onboarding', async () => {
  initOnboardingHandlers();
  initOnboarding();
});
