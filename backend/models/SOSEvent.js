const mongoose = require('mongoose');

const sosEventSchema = new mongoose.Schema({
  eventId: {
    type: String,
    required: true,
    unique: true,
    default: () => require('uuid').v4()
  },
  userId: {
    type: String,
    required: true,
    ref: 'User'
  },
  userName: String,
  disabilityType: String,
  location: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracy: Number,
    address: String,
    googleMapsLink: String,
    isApproximate: { type: Boolean, default: false }
  },
  status: {
    type: String,
    enum: ['TRIGGERED', 'CONFIRMED', 'CANCELLED', 'RESOLVED', 'SENT'],
    default: 'TRIGGERED'
  },
  emergencyContact: {
    name: String,
    number: String
  },
  smsSent: { type: Boolean, default: false },
  smsError: String,
  locationUpdates: [{
    latitude: Number,
    longitude: Number,
    timestamp: { type: Date, default: Date.now }
  }],
  resolvedAt: Date,
  cancelledAt: Date,
  triggerMethod: {
    type: String,
    enum: ['VOICE', 'BUTTON', 'GESTURE', 'HARDWARE_KEY', 'TRIPLE_TAP'],
    default: 'BUTTON'
  },
  triggeredAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('SOSEvent', sosEventSchema);
