const express = require('express');
const router = express.Router();
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');

// GET /api/user/profile
router.get('/profile', authMiddleware, async (req, res) => {
  try {
    res.json({ success: true, data: { user: req.user.toSafeJSON() } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch profile.' });
  }
});

// PUT /api/user/complete-training
router.put('/complete-training', authMiddleware, async (req, res) => {
  try {
    const { moduleId } = req.body;
    const user = await User.findOne({ userId: req.userId });

    if (moduleId && !user.trainingModulesCompleted.includes(moduleId)) {
      user.trainingModulesCompleted.push(moduleId);
    }

    const requiredModules = getRequiredModules(user.disabilityType);
    const allDone = requiredModules.every(m => user.trainingModulesCompleted.includes(m));

    if (allDone || req.body.forceComplete) {
      user.trainingCompleted = true;
    }

    await user.save();

    res.json({
      success: true,
      message: moduleId ? `Module ${moduleId} completed!` : 'Training completed!',
      data: {
        trainingCompleted: user.trainingCompleted,
        modulesCompleted: user.trainingModulesCompleted,
        requiredModules
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update training status.' });
  }
});

// GET /api/user/training-status
router.get('/training-status', authMiddleware, async (req, res) => {
  try {
    const user = req.user;
    const requiredModules = getRequiredModules(user.disabilityType);
    res.json({
      success: true,
      data: {
        trainingCompleted: user.trainingCompleted,
        modulesCompleted: user.trainingModulesCompleted,
        requiredModules,
        progress: user.trainingModulesCompleted.length,
        total: requiredModules.length
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch training status.' });
  }
});

function getRequiredModules(disabilityType) {
  const base = ['gestures', 'vibration', 'sos', 'navigation', 'ocr'];
  if (disabilityType === 'BLIND_MUTE') return [...base, 'audio_keyboard'];
  return base;
}

module.exports = router;
