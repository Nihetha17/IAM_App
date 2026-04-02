const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const DISABILITY_TYPES = ['BLIND', 'DEAF', 'MUTE', 'BLIND_DEAF', 'BLIND_MUTE', 'DEAF_MUTE'];

const userSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    unique: true,
    default: () => require('uuid').v4()
  },
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    minlength: [2, 'Name must be at least 2 characters'],
    maxlength: [100, 'Name cannot exceed 100 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
  },
  passwordHash: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters']
  },
  emergencyContactName: {
    type: String,
    required: [true, 'Emergency contact name is required'],
    trim: true
  },
  emergencyContactNumber: {
    type: String,
    required: [true, 'Emergency contact number is required'],
    match: [/^\+?[\d\s\-]{10,15}$/, 'Please enter a valid phone number']
  },
  disabilityType: {
    type: String,
    required: [true, 'Disability type is required'],
    enum: { values: DISABILITY_TYPES, message: '{VALUE} is not a valid disability type' }
  },
  profile: {
    isVoiceInputAvailable: Boolean,
    isVoiceOutputAvailable: Boolean,
    isVisualOutputAvailable: Boolean,
    isHapticOutputAvailable: { type: Boolean, default: true },
    isGestureInputAvailable: { type: Boolean, default: true },
    isTouchInputAvailable: { type: Boolean, default: true }
  },
  trainingCompleted: {
    type: Boolean,
    default: false
  },
  trainingModulesCompleted: {
    type: [String],
    default: []
  },
  settings: {
    voiceSpeed: { type: Number, default: 1.0, min: 0.5, max: 2.0 },
    vibrationIntensity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' },
    highContrastMode: { type: Boolean, default: false },
    fontSize: { type: String, enum: ['NORMAL', 'LARGE', 'EXTRA_LARGE'], default: 'NORMAL' }
  },
  lastLoginAt: Date,
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Auto-compute profile capabilities from disabilityType
userSchema.pre('save', function(next) {
  const type = this.disabilityType;
  this.profile = {
    isVoiceInputAvailable: !['BLIND_DEAF', 'DEAF', 'DEAF_MUTE'].includes(type) && type !== 'MUTE',
    isVoiceOutputAvailable: !['BLIND_DEAF', 'DEAF', 'DEAF_MUTE'].includes(type),
    isVisualOutputAvailable: !['BLIND', 'BLIND_DEAF', 'BLIND_MUTE'].includes(type),
    isHapticOutputAvailable: true,
    isGestureInputAvailable: true,
    isTouchInputAvailable: true
  };
  next();
});

// Hash password before save
userSchema.pre('save', async function(next) {
  if (!this.isModified('passwordHash')) return next();
  this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.passwordHash);
};

// Remove sensitive data from JSON output
userSchema.methods.toSafeJSON = function() {
  const obj = this.toObject();
  delete obj.passwordHash;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
