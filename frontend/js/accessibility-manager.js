/**
 * IAMApp Accessibility Engine
 * AccessibilityManager - Core adaptive I/O controller
 * Manages TTS, Haptics, Visual alerts based on DisabilityType
 */

const DISABILITY_TYPES = Object.freeze({
  BLIND: 'BLIND',
  DEAF: 'DEAF',
  MUTE: 'MUTE',
  BLIND_DEAF: 'BLIND_DEAF',
  BLIND_MUTE: 'BLIND_MUTE',
  DEAF_MUTE: 'DEAF_MUTE'
});

const VIBRATION_PATTERNS = Object.freeze({
  QUESTION_ASKED:     [100, 200],
  QUESTION_ASKED_2:   [100, 200, 100, 200],
  QUESTION_ASKED_3:   [100, 200, 100, 200, 100, 200],
  CONFIRM_YES:        [300],
  CONFIRM_NO:         [100, 100, 100],
  NAV_TURN_LEFT:      [200, 100, 200],
  NAV_TURN_RIGHT:     [400, 100],
  NAV_STOP:           [500, 100, 500, 100, 500],
  NAV_GO_STRAIGHT:    [150],
  SOS_TRIGGERED:      [1000, 200, 1000, 200, 1000],
  SOS_CONFIRMED:      [800, 200, 800],
  SOS_CANCELLED:      [100, 100, 100, 100, 100],
  ERROR:              [100, 50, 100, 50, 100, 50, 100],
  SUCCESS:            [500],
  FIELD_NAME:         [600],
  FIELD_EMAIL:        [600, 300, 600],
  FIELD_PASSWORD:     [600, 300, 600, 300, 600],
  FIELD_EMERGENCY:    [600, 300, 600, 300, 600, 300, 600],
  STOP_APPROACHING:   [200, 100, 200, 100, 200, 500],
  DESTINATION_NEAR:   [400, 100, 400, 100, 400, 100, 400],
  DESTINATION_REACHED:[2000],
  QR_DETECTED:        [100, 50, 100, 50, 100],
  OCR_KEYWORD:        [300, 200, 300],
  TRAINING_COMPLETE:  [500, 200, 500, 200, 1000],
  KEY_PRESS:          [30],
  TAP_FEEDBACK:       [40]
});

const CAPABILITIES = {
  BLIND:      { voice_in: true,  voice_out: true,  visual: false, haptic: true },
  DEAF:       { voice_in: false, voice_out: false,  visual: true,  haptic: true },
  MUTE:       { voice_in: false, voice_out: true,  visual: true,  haptic: true },
  BLIND_DEAF: { voice_in: false, voice_out: false, visual: false, haptic: true },
  BLIND_MUTE: { voice_in: false, voice_out: true,  visual: false, haptic: true },
  DEAF_MUTE:  { voice_in: false, voice_out: false, visual: true,  haptic: true }
};

class AccessibilityManager {
  constructor() {
    this._type = null;
    this._tts = null;
    this._ttsQueue = [];
    this._ttsSpeaking = false;
    this._voiceSpeed = 1.0;
    this._vibrationIntensity = 'MEDIUM';
    this._recognition = null;
    this._isListening = false;
    this._voiceCallbacks = [];
    this._tapCount = 0;
    this._tapTimer = null;
    this._longPressTimer = null;
    this._gestureCallbacks = { singleTap: [], doubleTap: [], tripleTap: [], longPress: [], swipeUp: [], swipeDown: [], swipeLeft: [], swipeRight: [] };
    this._touchStart = null;
    this._initialized = false;
    this._initTTS();
    this._initRecognition();
  }

  // ===== INITIALIZATION =====
  _initTTS() {
    if (!('speechSynthesis' in window)) { console.warn('TTS not available'); return; }
    this._tts = window.speechSynthesis;
    window.addEventListener('beforeunload', () => this._tts?.cancel());
  }

  _initRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { console.warn('Speech recognition not available'); return; }
    this._recognition = new SpeechRecognition();
    this._recognition.continuous = false;
    this._recognition.interimResults = false;
    this._recognition.lang = 'en-US';
    this._recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript.toLowerCase().trim();
      this._voiceCallbacks.forEach(cb => cb(transcript));
    };
    this._recognition.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        console.warn('Speech recognition error:', event.error);
      }
      this._isListening = false;
    };
    this._recognition.onend = () => { this._isListening = false; };
  }

  // ===== PROFILE MANAGEMENT =====
  setDisabilityType(type) {
    if (!DISABILITY_TYPES[type]) throw new Error(`Invalid disability type: ${type}`);
    this._type = type;
    document.body.setAttribute('data-disability', type);
    const caps = CAPABILITIES[type];
    if (caps.visual && (type === 'DEAF' || type === 'DEAF_MUTE')) {
      document.body.classList.add('large-text', 'hc');
    }
    localStorage.setItem('iamapp_disability', type);
    this._initialized = true;
  }

  getCurrentType() { return this._type; }
  getCapabilities() { return this._type ? CAPABILITIES[this._type] : null; }
  isVoiceOutputAvailable() { return this._type ? CAPABILITIES[this._type].voice_out : false; }
  isVoiceInputAvailable() { return this._type ? CAPABILITIES[this._type].voice_in : false; }
  isVisualAvailable() { return this._type ? CAPABILITIES[this._type].visual : false; }
  isHapticAvailable() { return 'vibrate' in navigator; }
  isInitialized() { return this._initialized && this._type !== null; }

  loadFromStorage() {
    const saved = localStorage.getItem('iamapp_disability');
    if (saved && DISABILITY_TYPES[saved]) {
      this.setDisabilityType(saved);
      return true;
    }
    return false;
  }

  // ===== TTS OUTPUT =====
  speak(text, immediate = false) {
    if (!this._tts || !this.isVoiceOutputAvailable()) return;
    if (immediate) { this._tts.cancel(); this._ttsQueue = []; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = this._voiceSpeed;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    utterance.lang = 'en-US';
    this._tts.speak(utterance);
  }

  speakLetter(char) {
    if (!this.isVoiceOutputAvailable()) return;
    const letterNames = {
      ' ': 'Space', '\b': 'Deleted', '@': 'At symbol', '.': 'Dot',
      ',': 'Comma', '-': 'Dash', '_': 'Underscore', '#': 'Hash',
      '!': 'Exclamation', '?': 'Question mark', '\'': 'Apostrophe'
    };
    const toSay = letterNames[char] || char.toUpperCase();
    const u = new SpeechSynthesisUtterance(toSay);
    u.rate = 1.2; u.volume = 1.0;
    this._tts.speak(u);
  }

  stopSpeaking() {
    this._tts?.cancel();
    this._ttsQueue = [];
  }

  setVoiceSpeed(speed) {
    this._voiceSpeed = Math.min(2.0, Math.max(0.5, speed));
  }

  // ===== HAPTIC OUTPUT =====
  vibrate(pattern) {
    if (!this.isHapticAvailable()) return;
    try { navigator.vibrate(pattern); } catch(e) { console.warn('Vibration failed:', e); }
  }

  vibratePattern(patternName) {
    const pattern = VIBRATION_PATTERNS[patternName];
    if (!pattern) { console.warn(`Unknown vibration pattern: ${patternName}`); return; }
    this.vibrate(pattern);
  }

  vibrateRepeat(patternName, times = 3, interval = 1000) {
    let count = 0;
    const pattern = VIBRATION_PATTERNS[patternName];
    if (!pattern) return;
    const repeat = () => {
      if (count >= times) return;
      this.vibrate(pattern);
      count++;
      if (count < times) setTimeout(repeat, interval);
    };
    repeat();
  }

  // ===== VISUAL ALERTS =====
  showVisualAlert(message, type = 'info') {
    if (!this.isVisualAvailable()) return;
    const container = document.getElementById('toast-container') || this._createToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : type === 'warning' ? '⚠️' : 'ℹ️';
    toast.innerHTML = `<span>${icon}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  _createToastContainer() {
    const div = document.createElement('div');
    div.id = 'toast-container';
    div.className = 'toast-container';
    document.body.appendChild(div);
    return div;
  }

  flashScreen() {
    const flash = document.createElement('div');
    flash.className = 'screen-flash';
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 400);
  }

  // ===== ADAPTIVE OUTPUT (delivers via ALL available channels) =====
  adaptiveOutput(message, options = {}) {
    const { vibratePattern, vibrateTimes = 1, isAlert = false } = options;
    if (this.isVoiceOutputAvailable()) this.speak(message, options.immediate || false);
    if (this.isVisualAvailable()) this.showVisualAlert(message, isAlert ? 'warning' : 'info');
    if (vibratePattern) {
      if (vibrateTimes > 1) this.vibrateRepeat(vibratePattern, vibrateTimes);
      else this.vibratePattern(vibratePattern);
    }
  }

  // ===== VOICE INPUT =====
  startListening(callback, options = {}) {
    if (!this._recognition || !this.isVoiceInputAvailable()) return false;
    if (this._isListening) this.stopListening();
    this._voiceCallbacks = [callback];
    try {
      this._recognition.start();
      this._isListening = true;
      return true;
    } catch(e) {
      console.warn('Could not start recognition:', e);
      return false;
    }
  }

  stopListening() {
    if (this._recognition && this._isListening) {
      try { this._recognition.stop(); } catch(e) {}
      this._isListening = false;
    }
  }

  isListening() { return this._isListening; }

  // ===== GESTURE DETECTION =====
  attachGestureDetector(element, callbacks = {}) {
    let touchStartX = 0, touchStartY = 0, touchStartTime = 0;
    let longPressTimer = null;
    let tapCount = 0;
    let tapTimer = null;

    element.addEventListener('touchstart', (e) => {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartTime = Date.now();
      longPressTimer = setTimeout(() => {
        this.vibratePattern('TAP_FEEDBACK');
        if (callbacks.longPress) callbacks.longPress(e);
      }, 800);
    }, { passive: true });

    element.addEventListener('touchend', (e) => {
      clearTimeout(longPressTimer);
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      const dt = Date.now() - touchStartTime;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 40) {
        // Swipe
        if (Math.abs(dx) > Math.abs(dy)) {
          if (dx > 0 && callbacks.swipeRight) callbacks.swipeRight(e);
          else if (dx < 0 && callbacks.swipeLeft) callbacks.swipeLeft(e);
        } else {
          if (dy < 0 && callbacks.swipeUp) callbacks.swipeUp(e);
          else if (dy > 0 && callbacks.swipeDown) callbacks.swipeDown(e);
        }
      } else if (dt < 500) {
        // Tap counting
        tapCount++;
        clearTimeout(tapTimer);
        tapTimer = setTimeout(() => {
          this.vibratePattern('TAP_FEEDBACK');
          if (tapCount === 1 && callbacks.singleTap) callbacks.singleTap(e);
          else if (tapCount === 2 && callbacks.doubleTap) callbacks.doubleTap(e);
          else if (tapCount >= 3 && callbacks.tripleTap) callbacks.tripleTap(e);
          tapCount = 0;
        }, 300);
      }
    }, { passive: true });

    element.addEventListener('mousedown', (e) => {
      touchStartX = e.clientX; touchStartY = e.clientY; touchStartTime = Date.now();
      longPressTimer = setTimeout(() => {
        if (callbacks.longPress) callbacks.longPress(e);
      }, 800);
    });

    element.addEventListener('mouseup', (e) => {
      clearTimeout(longPressTimer);
      const dt = Date.now() - touchStartTime;
      if (dt < 500 && Math.abs(e.clientX - touchStartX) < 10 && Math.abs(e.clientY - touchStartY) < 10) {
        tapCount++;
        clearTimeout(tapTimer);
        tapTimer = setTimeout(() => {
          if (tapCount === 1 && callbacks.singleTap) callbacks.singleTap(e);
          else if (tapCount === 2 && callbacks.doubleTap) callbacks.doubleTap(e);
          else if (tapCount >= 3 && callbacks.tripleTap) callbacks.tripleTap(e);
          tapCount = 0;
        }, 300);
      }
    });
  }

  // ===== DISABILITY CLASSIFICATION =====
  static classifyDisability(canSee, canHear, canSpeak) {
    if (!canSee && !canHear) return DISABILITY_TYPES.BLIND_DEAF;
    if (!canSee && !canSpeak) return DISABILITY_TYPES.BLIND_MUTE;
    if (!canHear && !canSpeak) return DISABILITY_TYPES.DEAF_MUTE;
    if (!canSee) return DISABILITY_TYPES.BLIND;
    if (!canHear) return DISABILITY_TYPES.DEAF;
    if (!canSpeak) return DISABILITY_TYPES.MUTE;
    return DISABILITY_TYPES.MUTE;
  }
}

// ===== GLOBAL SINGLETON =====
const AM = new AccessibilityManager();

// Export for modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AM, AccessibilityManager, DISABILITY_TYPES, VIBRATION_PATTERNS, CAPABILITIES };
}
