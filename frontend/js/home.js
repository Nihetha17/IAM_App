/**
 * IAMApp - Phase 9: Home Dashboard
 * Completely different UI for each disability type
 */

function initHome() {
  const user = api.getUser();
  if (!user) { router.navigate('login'); return; }

  const type = user.disabilityType;
  AM.setDisabilityType(type);

  // Hide all home variants, show the right one
  document.querySelectorAll('.home-variant').forEach(el => el.style.display = 'none');

  // Set greeting in all variants
  document.querySelectorAll('.home-user-name').forEach(el => el.textContent = user.name.split(' ')[0]);
  document.querySelectorAll('.home-disability-badge').forEach(el => el.textContent = renderDisabilityBadge(type));

  const variant = document.getElementById(`home-${type}`);
  if (variant) {
    variant.style.display = 'block';
    initHomeVariant(type);
  }

  // Show/hide floating SOS
  initFloatingSOS(type);
}

function initHomeVariant(type) {
  if (type === 'BLIND' || type === 'BLIND_MUTE') initBlindHome();
  else if (type === 'BLIND_DEAF') initBlindDeafHome();
  else initVisualHome(type);
}

// ===== BLIND / BLIND_MUTE: Voice command router =====
function initBlindHome() {
  AM.speak(`Welcome back, ${api.getUser().name.split(' ')[0]}. Say: navigation for indoor navigation, bus for bus tracking, scan for document scanner, or SOS for emergency help. Say settings for settings.`);

  const startListeningForCommands = () => {
    AM.startListening((cmd) => {
      const c = cmd.toLowerCase();
      if (c.includes('navigation') || c.includes('indoor') || c.includes('map')) {
        router.navigate('indoor-nav');
      } else if (c.includes('bus') || c.includes('route') || c.includes('transport')) {
        router.navigate('bus-nav');
      } else if (c.includes('scan') || c.includes('document') || c.includes('read') || c.includes('ocr')) {
        router.navigate('ocr');
      } else if (c.includes('sos') || c.includes('help') || c.includes('emergency')) {
        triggerSOSFlow('VOICE');
      } else if (c.includes('settings') || c.includes('setting')) {
        router.navigate('settings');
      } else if (c.includes('logout') || c.includes('sign out')) {
        confirmLogout();
      } else {
        AM.speak('Command not recognized. Say navigation, bus, scan, SOS, or settings.');
        setTimeout(startListeningForCommands, 2000);
      }
    });
  };

  setTimeout(startListeningForCommands, 2500);

  // Tap to hear commands again
  const tapZone = document.getElementById('blind-home-tap');
  if (tapZone) {
    tapZone.addEventListener('click', () => {
      AM.speak('Say: navigation, bus, scan, SOS, or settings.');
      setTimeout(startListeningForCommands, 1500);
    });
  }
}

// ===== BLIND_DEAF: Quad gesture zones =====
function initBlindDeafHome() {
  AM.vibratePattern('SUCCESS');
  // 4 zones: top-left=nav, top-right=bus, bottom-left=ocr, bottom-right=sos
  const zones = [
    { id: 'quad-nav', action: () => router.navigate('indoor-nav'), pattern: 'NAV_GO_STRAIGHT' },
    { id: 'quad-bus', action: () => router.navigate('bus-nav'), pattern: 'STOP_APPROACHING' },
    { id: 'quad-ocr', action: () => router.navigate('ocr'), pattern: 'OCR_KEYWORD' },
    { id: 'quad-sos', action: () => triggerSOSFlow('GESTURE'), pattern: 'SOS_TRIGGERED' }
  ];

  zones.forEach(zone => {
    const el = document.getElementById(zone.id);
    if (!el) return;
    AM.attachGestureDetector(el, {
      longPress: () => { AM.vibratePattern(zone.pattern); zone.action(); },
      singleTap: () => AM.vibratePattern(zone.pattern)
    });
    el.addEventListener('click', () => { AM.vibratePattern(zone.pattern); });
  });

  // Intro vibration sequence indicating 4 quadrants
  setTimeout(() => {
    AM.vibratePattern('NAV_GO_STRAIGHT');
    setTimeout(() => AM.vibratePattern('STOP_APPROACHING'), 1000);
    setTimeout(() => AM.vibratePattern('OCR_KEYWORD'), 2000);
    setTimeout(() => AM.vibratePattern('SOS_TRIGGERED'), 3000);
  }, 500);
}

// ===== VISUAL: DEAF, MUTE, DEAF_MUTE =====
function initVisualHome(type) {
  if (AM.isVoiceOutputAvailable()) {
    AM.speak(`Welcome back, ${api.getUser().name.split(' ')[0]}. Tap a feature to begin.`);
  }

  const navBtns = {
    'nav-btn-indoor': 'indoor-nav',
    'nav-btn-bus': 'bus-nav',
    'nav-btn-ocr': 'ocr',
    'nav-btn-settings': 'settings'
  };

  Object.entries(navBtns).forEach(([id, page]) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        AM.vibratePattern('TAP_FEEDBACK');
        if (AM.isVoiceOutputAvailable()) AM.speak(btn.querySelector('h3')?.textContent || '');
        router.navigate(page);
      });
    }
  });
}

// ===== FLOATING SOS =====
function initFloatingSOS(type) {
  const sosFloat = document.getElementById('sos-float');
  const sosFab = document.getElementById('sos-fab');

  if (!sosFloat || !sosFab) return;
  sosFloat.classList.remove('hidden');

  sosFab.addEventListener('click', () => triggerSOSFlow('BUTTON'));

  // For DEAF/DEAF_MUTE: ensure it's always visible with flash animation
  if (type === 'DEAF' || type === 'DEAF_MUTE') {
    sosFab.classList.add('pulse');
  }
}

function confirmLogout() {
  if (AM.isVoiceOutputAvailable()) AM.speak('Are you sure you want to log out? Say yes or no.');
  AM.startListening((resp) => {
    if (resp.includes('yes')) {
      api.logout();
      AM.speak('Logged out.');
      router.navigate('login');
    } else {
      AM.speak('Staying logged in.');
    }
  });
}

router.register('home', async () => {
  if (!await requireAuth()) return;
  const user = api.getUser();
  if (user && !user.trainingCompleted) { router.navigate('training'); return; }
  initHome();
});
