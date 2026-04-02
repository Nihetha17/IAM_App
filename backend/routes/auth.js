const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');

const DISABILITY_CAPABILITY_MAP = {
  BLIND: { voice_input: true, voice_output: true, visual: false, haptic: true },
  DEAF: { voice_input: false, voice_output: false, visual: true, haptic: true },
  MUTE: { voice_input: false, voice_output: true, visual: true, haptic: true },
  BLIND_DEAF: { voice_input: false, voice_output: false, visual: false, haptic: true },
  BLIND_MUTE: { voice_input: false, voice_output: true, visual: false, haptic: true },
  DEAF_MUTE: { voice_input: false, voice_output: false, visual: true, haptic: true }
};

function classifyDisability(canSee, canHear, canSpeak) {
  if (!canSee && !canHear) return 'BLIND_DEAF';
  if (!canSee && !canSpeak) return 'BLIND_MUTE';
  if (!canHear && !canSpeak) return 'DEAF_MUTE';
  if (!canSee) return 'BLIND';
  if (!canHear) return 'DEAF';
  if (!canSpeak) return 'MUTE';
  return 'MUTE'; // default fallback
}

// POST /api/auth/classify - Classify disability from onboarding answers
router.post('/classify', [
  body('canSee').isBoolean().withMessage('canSee must be boolean'),
  body('canHear').isBoolean().withMessage('canHear must be boolean'),
  body('canSpeak').isBoolean().withMessage('canSpeak must be boolean')
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }
  const { canSee, canHear, canSpeak } = req.body;
  const disabilityType = classifyDisability(canSee, canHear, canSpeak);
  const capabilities = DISABILITY_CAPABILITY_MAP[disabilityType];
  res.json({
    success: true,
    data: { disabilityType, capabilities }
  });
});

// POST /api/auth/register
router.post('/register', [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('emergencyContactName').trim().notEmpty().withMessage('Emergency contact name required'),
  body('emergencyContactNumber').matches(/^\+?[\d\s\-]{10,15}$/).withMessage('Valid phone number required'),
  body('disabilityType').isIn(['BLIND','DEAF','MUTE','BLIND_DEAF','BLIND_MUTE','DEAF_MUTE']).withMessage('Invalid disability type')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.array() });
    }

    const { name, email, password, emergencyContactName, emergencyContactNumber, disabilityType } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    const user = new User({
      userId: uuidv4(),
      name,
      email,
      passwordHash: password,
      emergencyContactName,
      emergencyContactNumber,
      disabilityType,
      trainingCompleted: false
    });

    await user.save();

    const token = jwt.sign(
      { userId: user.userId, email: user.email, disabilityType: user.disabilityType },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.status(201).json({
      success: true,
      message: `Account created successfully. Welcome, ${name}!`,
      data: {
        token,
        user: user.toSafeJSON()
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Email already in use.' });
    }
    res.status(500).json({ success: false, message: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('password').notEmpty().withMessage('Password required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.array() });
    }

    const { email, password } = req.body;
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = jwt.sign(
      { userId: user.userId, email: user.email, disabilityType: user.disabilityType },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({
      success: true,
      message: `Welcome back, ${user.name}!`,
      data: {
        token,
        user: user.toSafeJSON()
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Login failed. Please try again.' });
  }
});

// GET /api/auth/me - Get current user
router.get('/me', authMiddleware, async (req, res) => {
  try {
    res.json({
      success: true,
      data: { user: req.user.toSafeJSON() }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch user data.' });
  }
});

// PUT /api/auth/update-settings
router.put('/update-settings', authMiddleware, async (req, res) => {
  try {
    const { settings, emergencyContactName, emergencyContactNumber } = req.body;
    const update = {};
    if (settings) update.settings = { ...req.user.settings, ...settings };
    if (emergencyContactName) update.emergencyContactName = emergencyContactName;
    if (emergencyContactNumber) update.emergencyContactNumber = emergencyContactNumber;

    const updatedUser = await User.findOneAndUpdate(
      { userId: req.userId },
      { $set: update },
      { new: true }
    );

    res.json({ success: true, message: 'Settings updated successfully.', data: { user: updatedUser.toSafeJSON() } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update settings.' });
  }
});

module.exports = router;
