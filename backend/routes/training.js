const express = require('express');
const router = express.Router();
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');

const MODULE_CONFIG = {
  gestures: {
    id: 'gestures',
    title: 'Gesture Controls',
    description: 'Learn single tap, double tap, triple tap, long press, and swipe gestures.',
    steps: [
      { id: 'single_tap', instruction: 'Practice a single tap anywhere on the screen.', gesture: 'TAP' },
      { id: 'double_tap', instruction: 'Practice a double tap (tap twice quickly).', gesture: 'DOUBLE_TAP' },
      { id: 'triple_tap', instruction: 'Practice a triple tap (tap three times).', gesture: 'TRIPLE_TAP' },
      { id: 'long_press', instruction: 'Practice a long press (hold for 3 seconds).', gesture: 'LONG_PRESS' },
      { id: 'swipe_up', instruction: 'Practice swiping up.', gesture: 'SWIPE_UP' },
      { id: 'swipe_down', instruction: 'Practice swiping down.', gesture: 'SWIPE_DOWN' }
    ],
    applicableTo: ['BLIND', 'DEAF', 'MUTE', 'BLIND_DEAF', 'BLIND_MUTE', 'DEAF_MUTE']
  },
  vibration: {
    id: 'vibration',
    title: 'Vibration Patterns',
    description: 'Learn navigation and alert vibration patterns.',
    steps: [
      { id: 'nav_left', instruction: 'This is the Turn Left pattern.', pattern: 'NAV_TURN_LEFT' },
      { id: 'nav_right', instruction: 'This is the Turn Right pattern.', pattern: 'NAV_TURN_RIGHT' },
      { id: 'nav_stop', instruction: 'This is the Stop / Arrived pattern.', pattern: 'NAV_STOP' },
      { id: 'sos_trigger', instruction: 'This is the SOS Triggered pattern.', pattern: 'SOS_TRIGGERED' },
      { id: 'success', instruction: 'This is the Success pattern.', pattern: 'SUCCESS' },
      { id: 'destination_reached', instruction: 'This is the Destination Reached pattern.', pattern: 'DESTINATION_REACHED' }
    ],
    applicableTo: ['BLIND', 'DEAF', 'MUTE', 'BLIND_DEAF', 'BLIND_MUTE', 'DEAF_MUTE']
  },
  audio_keyboard: {
    id: 'audio_keyboard',
    title: 'Audio Keyboard',
    description: 'Learn the audio keyboard for BLIND_MUTE users - each key announces the character.',
    steps: [
      { id: 'intro', instruction: 'Each key you press will speak the character name.' },
      { id: 'practice_name', instruction: 'Try typing a short word. Listen as each character is announced.' },
      { id: 'practice_delete', instruction: 'Press backspace to hear "Deleted".' },
      { id: 'practice_confirm', instruction: 'Long press to confirm your input.' }
    ],
    applicableTo: ['BLIND_MUTE']
  },
  sos: {
    id: 'sos',
    title: 'SOS Emergency System',
    description: 'Learn how to trigger and confirm an emergency SOS alert.',
    steps: [
      { id: 'trigger_method', instruction: 'Learn your SOS trigger method.' },
      { id: 'countdown', instruction: 'A 5-second countdown prevents accidental sends.' },
      { id: 'cancel', instruction: 'Learn how to cancel if triggered accidentally.' },
      { id: 'practice', instruction: 'Trigger a PRACTICE SOS (will NOT send a real alert).' }
    ],
    applicableTo: ['BLIND', 'DEAF', 'MUTE', 'BLIND_DEAF', 'BLIND_MUTE', 'DEAF_MUTE']
  },
  navigation: {
    id: 'navigation',
    title: 'Navigation Practice',
    description: 'Practice receiving navigation instructions adapted to your profile.',
    steps: [
      { id: 'qr_scan', instruction: 'Learn to scan a QR code to load a building map.' },
      { id: 'select_location', instruction: 'Practice selecting your current location.' },
      { id: 'select_destination', instruction: 'Practice selecting a destination.' },
      { id: 'follow_guidance', instruction: 'Follow a 3-step practice navigation.' }
    ],
    applicableTo: ['BLIND', 'DEAF', 'MUTE', 'BLIND_DEAF', 'BLIND_MUTE', 'DEAF_MUTE']
  },
  ocr: {
    id: 'ocr',
    title: 'Document Scanner',
    description: 'Practice scanning documents and receiving adaptive text output.',
    steps: [
      { id: 'open_camera', instruction: 'Learn to open the document scanner.' },
      { id: 'scan_doc', instruction: 'Practice scanning a sample document.' },
      { id: 'receive_output', instruction: 'Learn how results are delivered to you.' }
    ],
    applicableTo: ['BLIND', 'DEAF', 'MUTE', 'BLIND_DEAF', 'BLIND_MUTE', 'DEAF_MUTE']
  }
};

// GET /api/training/modules
router.get('/modules', authMiddleware, async (req, res) => {
  try {
    const disabilityType = req.user.disabilityType;
    const applicableModules = Object.values(MODULE_CONFIG).filter(m =>
      m.applicableTo.includes(disabilityType)
    );

    const completedSet = new Set(req.user.trainingModulesCompleted);
    const modulesWithStatus = applicableModules.map(m => ({
      ...m,
      completed: completedSet.has(m.id),
      applicableTo: undefined
    }));

    res.json({
      success: true,
      data: {
        modules: modulesWithStatus,
        totalModules: modulesWithStatus.length,
        completedCount: modulesWithStatus.filter(m => m.completed).length,
        allComplete: modulesWithStatus.every(m => m.completed)
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch training modules.' });
  }
});

// POST /api/training/complete-module
router.post('/complete-module', authMiddleware, async (req, res) => {
  try {
    const { moduleId } = req.body;
    if (!moduleId || !MODULE_CONFIG[moduleId]) {
      return res.status(400).json({ success: false, message: 'Invalid module ID.' });
    }

    const user = await User.findOne({ userId: req.userId });
    if (!user.trainingModulesCompleted.includes(moduleId)) {
      user.trainingModulesCompleted.push(moduleId);
    }

    const disabilityType = user.disabilityType;
    const requiredModules = Object.values(MODULE_CONFIG)
      .filter(m => m.applicableTo.includes(disabilityType))
      .map(m => m.id);

    const allDone = requiredModules.every(m => user.trainingModulesCompleted.includes(m));
    if (allDone) user.trainingCompleted = true;

    await user.save();

    res.json({
      success: true,
      message: allDone ? 'All training complete! You are ready to use IAMApp.' : `Module "${MODULE_CONFIG[moduleId].title}" completed!`,
      data: {
        moduleId,
        trainingCompleted: user.trainingCompleted,
        modulesCompleted: user.trainingModulesCompleted,
        progress: user.trainingModulesCompleted.filter(m => requiredModules.includes(m)).length,
        total: requiredModules.length
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to complete module.' });
  }
});

module.exports = router;
