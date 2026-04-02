const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const SOSEvent = require('../models/SOSEvent');
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');

function generateGoogleMapsLink(lat, lon) {
  return `https://maps.google.com/?q=${lat},${lon}`;
}

function formatSMSMessage(userName, lat, lon, isApproximate) {
  const mapsLink = generateGoogleMapsLink(lat, lon);
  const locationNote = isApproximate ? ' (approximate)' : '';
  return `EMERGENCY ALERT: ${userName} needs immediate help! Location${locationNote}: ${mapsLink} - Sent via IAMApp at ${new Date().toLocaleString()}`;
}

// POST /api/sos/trigger - Trigger SOS alert
router.post('/trigger', authMiddleware, async (req, res) => {
  try {
    const { latitude, longitude, accuracy, triggerMethod, isApproximate } = req.body;
    const user = req.user;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ success: false, message: 'Location coordinates required.' });
    }

    const mapsLink = generateGoogleMapsLink(latitude, longitude);
    const smsMessage = formatSMSMessage(user.name, latitude, longitude, isApproximate || false);

    const sosEvent = new SOSEvent({
      eventId: uuidv4(),
      userId: user.userId,
      userName: user.name,
      disabilityType: user.disabilityType,
      location: {
        latitude,
        longitude,
        accuracy: accuracy || null,
        googleMapsLink: mapsLink,
        isApproximate: isApproximate || false
      },
      status: 'CONFIRMED',
      emergencyContact: {
        name: user.emergencyContactName,
        number: user.emergencyContactNumber
      },
      triggerMethod: triggerMethod || 'BUTTON',
      smsSent: false
    });

    // In production, integrate with Twilio or similar SMS API here
    // For now, we simulate SMS sending
    console.log(`📱 SOS SMS to ${user.emergencyContactNumber}: ${smsMessage}`);
    sosEvent.smsSent = true;
    sosEvent.status = 'SENT';

    await sosEvent.save();

    res.json({
      success: true,
      message: `SOS alert sent to ${user.emergencyContactName}. Help is on the way.`,
      data: {
        eventId: sosEvent.eventId,
        mapsLink,
        contactName: user.emergencyContactName,
        contactNumber: user.emergencyContactNumber,
        sentAt: sosEvent.triggeredAt,
        smsMessage
      }
    });
  } catch (error) {
    console.error('SOS trigger error:', error);
    res.status(500).json({ success: false, message: 'Failed to send SOS alert. Please call emergency services directly.' });
  }
});

// POST /api/sos/update-location - Update location during active SOS
router.post('/update-location', authMiddleware, async (req, res) => {
  try {
    const { eventId, latitude, longitude } = req.body;
    const sosEvent = await SOSEvent.findOne({ eventId, userId: req.userId });

    if (!sosEvent) {
      return res.status(404).json({ success: false, message: 'SOS event not found.' });
    }

    sosEvent.locationUpdates.push({ latitude, longitude, timestamp: new Date() });
    sosEvent.location.latitude = latitude;
    sosEvent.location.longitude = longitude;
    sosEvent.location.googleMapsLink = generateGoogleMapsLink(latitude, longitude);

    await sosEvent.save();

    res.json({
      success: true,
      message: 'Location updated.',
      data: { mapsLink: sosEvent.location.googleMapsLink }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update location.' });
  }
});

// POST /api/sos/cancel
router.post('/cancel', authMiddleware, async (req, res) => {
  try {
    const { eventId } = req.body;
    const sosEvent = await SOSEvent.findOne({ eventId, userId: req.userId });

    if (!sosEvent) {
      return res.status(404).json({ success: false, message: 'SOS event not found.' });
    }

    sosEvent.status = 'CANCELLED';
    sosEvent.cancelledAt = new Date();
    await sosEvent.save();

    res.json({ success: true, message: 'SOS cancelled successfully.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to cancel SOS.' });
  }
});

// GET /api/sos/history
router.get('/history', authMiddleware, async (req, res) => {
  try {
    const events = await SOSEvent.find({ userId: req.userId })
      .sort({ triggeredAt: -1 })
      .limit(20)
      .select('-locationUpdates -__v');

    res.json({ success: true, data: { events } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch SOS history.' });
  }
});

// GET /api/sos/resolve/:eventId
router.put('/resolve/:eventId', authMiddleware, async (req, res) => {
  try {
    const sosEvent = await SOSEvent.findOneAndUpdate(
      { eventId: req.params.eventId, userId: req.userId },
      { status: 'RESOLVED', resolvedAt: new Date() },
      { new: true }
    );

    if (!sosEvent) {
      return res.status(404).json({ success: false, message: 'SOS event not found.' });
    }

    res.json({ success: true, message: 'SOS event marked as resolved.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to resolve SOS event.' });
  }
});

module.exports = router;
