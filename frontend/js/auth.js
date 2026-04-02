/**
 * IAMApp - Phase 3: Authentication
 * Fully adaptive registration & login for all 6 disability types
 */

// ===== REGISTRATION =====
const regState = {
  fields: ['name', 'email', 'password', 'emergencyContactName', 'emergencyContactNumber'],
  currentField: 0,
  values: {},
  confirming: false
};

const FIELD_CONFIG = {
  name:                   { label: 'Full Name',              vibPattern: 'FIELD_NAME',      type: 'text',     voice: 'Please say your full name.' },
  email:                  { label: 'Email Address',          vibPattern: 'FIELD_EMAIL',     type: 'email',    voice: 'Please say your email address.' },
  password:               { label: 'Password',               vibPattern: 'FIELD_PASSWORD',  type: 'password', voice: 'Please say your password. Speak each character clearly.' },
  emergencyContactName:   { label: 'Emergency Contact Name', vibPattern: 'FIELD_EMERGENCY', type: 'text',     voice: 'Please say your emergency contact name.' },
  emergencyContactNumber: { label: 'Emergency Contact Phone',vibPattern: 'FIELD_EMERGENCY', type: 'tel',      voice: 'Please say your emergency contact phone number.' }
};

function initRegister() {
  const type = AM.getCurrentType() || localStorage.getItem('iamapp_disability') || 'DEAF';
  if (type && !AM.getCurrentType()) AM.setDisabilityType(type);

  regState.currentField = 0;
  regState.values = { disabilityType: type };
  regState.confirming = false;

  // Show the correct registration UI variant
  document.querySelectorAll('.reg-variant').forEach(el => el.style.display = 'none');
  const variant = document.getElementById(`reg-${type}`);
  if (variant) {
    variant.style.display = 'block';
    initRegVariant(type);
  } else {
    // Fallback: show visual form
    const fallback = document.getElementById('reg-DEAF');
    if (fallback) { fallback.style.display = 'block'; initRegVariant('DEAF'); }
  }

  // Announce to voice users
  if (AM.isVoiceOutputAvailable()) AM.speak('Registration. ' + FIELD_CONFIG['name'].voice);
}

function initRegVariant(type) {
  if (type === 'BLIND') initBlindReg();
  else if (type === 'BLIND_DEAF') initBlindDeafReg();
  else if (type === 'BLIND_MUTE') initBlindMuteReg();
  else initVisualReg(type);
}

// ===== BLIND: Voice-driven =====
function initBlindReg() {
  regState.currentField = 0;
  promptBlindField(regState.fields[0]);
}

function promptBlindField(fieldName) {
  const config = FIELD_CONFIG[fieldName];
  AM.speak(config.voice);
  AM.vibratePattern(config.vibPattern);

  AM.startListening((transcript) => {
    if (fieldName === 'password') {
      regState.values[fieldName] = transcript.replace(/\s+/g, '');
      AM.speak('Password recorded. For security, I will not repeat it.');
      advanceBlindField();
    } else {
      AM.speak(`You said: ${transcript}. Is this correct? Say yes to confirm or no to re-enter.`);
      AM.startListening((confirm) => {
        if (confirm.includes('yes') || confirm.includes('yeah')) {
          regState.values[fieldName] = transcript;
          AM.speak(`${config.label} saved.`);
          advanceBlindField();
        } else {
          AM.speak(`Let's try again. ${config.voice}`);
          promptBlindField(fieldName);
        }
      });
    }
  });
}

function advanceBlindField() {
  regState.currentField++;
  if (regState.currentField < regState.fields.length) {
    setTimeout(() => promptBlindField(regState.fields[regState.currentField]), 800);
  } else {
    AM.speak('All details recorded. Submitting your registration now.');
    submitRegistration();
  }
}

// ===== BLIND_DEAF: Haptic + Keyboard =====
function initBlindDeafReg() {
  regState.currentField = 0;
  const inputs = document.querySelectorAll('#reg-BLIND_DEAF .bd-input');
  inputs.forEach(input => {
    input.addEventListener('keydown', () => AM.vibratePattern('KEY_PRESS'));
    input.addEventListener('keyup', (e) => {
      if (e.key === 'Enter') confirmBlindDeafField(input);
    });
    // Long press to confirm
    let lt = null;
    input.addEventListener('mousedown', () => { lt = setTimeout(() => confirmBlindDeafField(input), 1500); });
    input.addEventListener('mouseup', () => clearTimeout(lt));
    input.addEventListener('touchstart', () => { lt = setTimeout(() => confirmBlindDeafField(input), 1500); }, { passive: true });
    input.addEventListener('touchend', () => clearTimeout(lt), { passive: true });
  });
  promptBlindDeafField(0);
}

function promptBlindDeafField(index) {
  const fieldName = regState.fields[index];
  const config = FIELD_CONFIG[fieldName];
  AM.vibratePattern(config.vibPattern);
  AM.vibratePattern('TAP_FEEDBACK');

  document.querySelectorAll('#reg-BLIND_DEAF .bd-field').forEach((f, i) => {
    f.classList.toggle('bd-active', i === index);
  });

  const activeInput = document.querySelectorAll('#reg-BLIND_DEAF .bd-input')[index];
  if (activeInput) setTimeout(() => activeInput.focus(), 300);
}

function confirmBlindDeafField(input) {
  if (!input.value.trim()) { AM.vibratePattern('ERROR'); return; }
  const fieldName = regState.fields[regState.currentField];
  regState.values[fieldName] = input.value.trim();
  AM.vibratePattern('SUCCESS');

  regState.currentField++;
  if (regState.currentField < regState.fields.length) {
    setTimeout(() => promptBlindDeafField(regState.currentField), 600);
  } else {
    AM.vibratePattern('SOS_CONFIRMED');
    submitRegistration();
  }
}

// ===== BLIND_MUTE: Audio keyboard + voice prompts =====
function initBlindMuteReg() {
  const keyboard = document.getElementById('audio-keyboard');
  if (!keyboard) return;

  const layout = [
    ['1','2','3','4','5','6','7','8','9','0'],
    ['q','w','e','r','t','y','u','i','o','p'],
    ['a','s','d','f','g','h','j','k','l','@'],
    ['z','x','c','v','b','n','m','.','_','-']
  ];

  keyboard.innerHTML = '';
  layout.flat().forEach(key => {
    const btn = document.createElement('button');
    btn.className = 'audio-key';
    btn.textContent = key.toUpperCase();
    btn.setAttribute('aria-label', key);
    btn.addEventListener('click', () => {
      const activeInput = document.querySelector('#reg-BLIND_MUTE .bm-input.bm-active');
      if (activeInput) {
        activeInput.value += key;
        AM.speakLetter(key);
        AM.vibratePattern('KEY_PRESS');
      }
    });
    keyboard.appendChild(btn);
  });

  // Space
  const spaceBtn = document.createElement('button');
  spaceBtn.className = 'audio-key space';
  spaceBtn.textContent = 'SPACE';
  spaceBtn.addEventListener('click', () => {
    const ai = document.querySelector('#reg-BLIND_MUTE .bm-input.bm-active');
    if (ai) { ai.value += ' '; AM.speakLetter(' '); }
  });
  keyboard.appendChild(spaceBtn);

  // Delete
  const delBtn = document.createElement('button');
  delBtn.className = 'audio-key delete';
  delBtn.textContent = '⌫ DEL';
  delBtn.addEventListener('click', () => {
    const ai = document.querySelector('#reg-BLIND_MUTE .bm-input.bm-active');
    if (ai && ai.value.length > 0) {
      ai.value = ai.value.slice(0, -1);
      AM.speakLetter('\b');
    }
  });
  keyboard.appendChild(delBtn);

  // Confirm button
  const confirmBtn = document.getElementById('bm-confirm-field');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', () => {
      const ai = document.querySelector('#reg-BLIND_MUTE .bm-input.bm-active');
      if (!ai || !ai.value.trim()) { AM.speak('Field is empty. Please type something.'); return; }
      const fieldName = regState.fields[regState.currentField];
      const val = ai.value.trim();
      if (fieldName !== 'password') AM.speak(`You entered: ${val}. Long press to confirm, or keep typing.`);
      else AM.speak('Password entered. Long press to confirm.');
    });

    let lt = null;
    confirmBtn.addEventListener('mousedown', () => { lt = setTimeout(() => saveBlindMuteField(), 1500); });
    confirmBtn.addEventListener('mouseup', () => clearTimeout(lt));
    confirmBtn.addEventListener('touchstart', () => { lt = setTimeout(() => saveBlindMuteField(), 1500); }, { passive: true });
    confirmBtn.addEventListener('touchend', () => clearTimeout(lt), { passive: true });
  }

  promptBlindMuteField(0);
}

function promptBlindMuteField(index) {
  const fieldName = regState.fields[index];
  const config = FIELD_CONFIG[fieldName];
  AM.speak(`Step ${index + 1} of ${regState.fields.length}. ${config.voice}`);
  AM.vibratePattern(config.vibPattern);

  document.querySelectorAll('#reg-BLIND_MUTE .bm-input').forEach((inp, i) => {
    inp.classList.toggle('bm-active', i === index);
  });
}

function saveBlindMuteField() {
  const ai = document.querySelector('#reg-BLIND_MUTE .bm-input.bm-active');
  if (!ai || !ai.value.trim()) { AM.speak('Field is empty.'); return; }
  const fieldName = regState.fields[regState.currentField];
  regState.values[fieldName] = ai.value.trim();
  AM.speak(`${FIELD_CONFIG[fieldName].label} saved.`);
  AM.vibratePattern('SUCCESS');

  regState.currentField++;
  if (regState.currentField < regState.fields.length) {
    setTimeout(() => promptBlindMuteField(regState.currentField), 800);
  } else {
    AM.speak('All fields complete. Submitting your registration.');
    submitRegistration();
  }
}

// ===== VISUAL REG (DEAF, MUTE, DEAF_MUTE) =====
function initVisualReg(type) {
  const form = document.getElementById(`reg-form-${type}`);
  if (!form) return;

  // Voice labels for non-DEAF types
  form.querySelectorAll('label').forEach(lbl => {
    lbl.addEventListener('focus', () => {
      if (AM.isVoiceOutputAvailable()) AM.speak(lbl.textContent);
    }, true);
  });

  const submitBtn = form.querySelector('.reg-submit');
  if (submitBtn) {
    submitBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const inputs = form.querySelectorAll('input');
      let valid = true;
      inputs.forEach(inp => {
        const val = inp.value.trim();
        if (!val) {
          valid = false;
          inp.classList.add('error');
          inp.nextElementSibling && (inp.nextElementSibling.textContent = `${inp.placeholder} is required.`);
        } else {
          inp.classList.remove('error');
          inp.classList.add('success');
          regState.values[inp.name] = val;
        }
      });
      if (!valid) {
        AM.showVisualAlert('Please fill all fields.', 'error');
        AM.vibratePattern('ERROR');
        return;
      }
      submitRegistration();
    });
  }

  // Field haptic vibration on focus
  form.querySelectorAll('input').forEach(inp => {
    inp.addEventListener('focus', () => {
      const fieldVib = FIELD_CONFIG[inp.name]?.vibPattern;
      if (fieldVib) AM.vibratePattern(fieldVib);
      if (AM.isVoiceOutputAvailable()) AM.speak(FIELD_CONFIG[inp.name]?.voice || inp.placeholder);
    });
  });
}

async function submitRegistration() {
  const type = AM.getCurrentType() || localStorage.getItem('iamapp_disability');
  const payload = {
    name: regState.values.name || '',
    email: regState.values.email || '',
    password: regState.values.password || '',
    emergencyContactName: regState.values.emergencyContactName || '',
    emergencyContactNumber: regState.values.emergencyContactNumber || '',
    disabilityType: type
  };

  if (!payload.name || !payload.email || !payload.password || !payload.emergencyContactName || !payload.emergencyContactNumber) {
    showError('Please complete all required fields.');
    return;
  }

  showLoading('Creating your account...');
  try {
    const res = await api.register(payload);
    hideLoading();
    if (res.success) {
      showSuccess(`Welcome, ${payload.name}! Account created.`);
      AM.speak(`Account created successfully. Welcome, ${payload.name}.`);
      AM.vibratePattern('TRAINING_COMPLETE');
      setTimeout(() => router.navigate('training'), 1500);
    }
  } catch(err) {
    hideLoading();
    showError(err.message || 'Registration failed. Please try again.');
  }
}

// ===== LOGIN =====
function initLogin() {
  const type = AM.getCurrentType() || localStorage.getItem('iamapp_disability') || 'DEAF';
  if (type && !AM.getCurrentType()) AM.setDisabilityType(type);

  if (AM.isVoiceOutputAvailable()) {
    AM.speak('Login. Please enter your email and password.');
  }

  const form = document.getElementById('login-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email')?.value?.trim();
      const password = document.getElementById('login-password')?.value?.trim();
      if (!email || !password) { showError('Email and password required.'); return; }
      await doLogin(email, password);
    });
  }

  // Voice login for BLIND users
  if (type === 'BLIND' || type === 'BLIND_MUTE') {
    initVoiceLogin();
  }
}

async function initVoiceLogin() {
  AM.speak('Please type your email and password, then tap Sign In. Or say your email now.');
  let loginEmail = '', loginPassword = '';

  AM.startListening((email) => {
    loginEmail = email;
    AM.speak(`Email: ${email}. Now say your password.`);
    setTimeout(() => {
      AM.startListening((password) => {
        loginPassword = password;
        AM.speak('Attempting login.');
        doLogin(loginEmail, loginPassword);
      });
    }, 1000);
  });
}

async function doLogin(email, password) {
  showLoading('Signing in...');
  try {
    const res = await api.login(email, password);
    hideLoading();
    if (res.success) {
      AM.setDisabilityType(res.data.user.disabilityType);
      const user = res.data.user;
      showSuccess(`Welcome back, ${user.name}!`);
      AM.speak(`Welcome back, ${user.name}.`);
      AM.vibratePattern('SUCCESS');
      if (!user.trainingCompleted) {
        setTimeout(() => router.navigate('training'), 1200);
      } else {
        setTimeout(() => router.navigate('home'), 1200);
      }
    }
  } catch(err) {
    hideLoading();
    showError(err.message || 'Login failed. Check your credentials.');
  }
}

router.register('register', async () => { initRegister(); });
router.register('login', async () => { initLogin(); });
