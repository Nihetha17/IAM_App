const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { BusRoute, BusJourney } = require('../models/Bus');
const authMiddleware = require('../middleware/auth');

// Haversine formula - distance in meters
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;
  const deltaPhi = (lat2 - lat1) * Math.PI / 180;
  const deltaLambda = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) *
    Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function detectStopStatus(distance) {
  if (distance < 20) return 'ARRIVED';
  if (distance < 50) return 'APPROACHING';
  if (distance < 150) return 'NEARBY';
  return 'FAR';
}

// GET /api/bus/routes
router.get('/routes', authMiddleware, async (req, res) => {
  try {
    const routes = await BusRoute.find({ isActive: true }).select('routeId routeName description stops');
    res.json({ success: true, data: { routes } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch bus routes.' });
  }
});

// GET /api/bus/route/:routeId
router.get('/route/:routeId', authMiddleware, async (req, res) => {
  try {
    const route = await BusRoute.findOne({ routeId: req.params.routeId, isActive: true });
    if (!route) return res.status(404).json({ success: false, message: 'Route not found.' });
    res.json({ success: true, data: { route } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch route.' });
  }
});

// POST /api/bus/journey/start
router.post('/journey/start', authMiddleware, async (req, res) => {
  try {
    const { routeId, destinationStopId, startStopId } = req.body;

    const route = await BusRoute.findOne({ routeId, isActive: true });
    if (!route) return res.status(404).json({ success: false, message: 'Route not found.' });

    const destStop = route.stops.find(s => s.stopId === destinationStopId);
    if (!destStop) return res.status(404).json({ success: false, message: 'Destination stop not found.' });

    const journey = new BusJourney({
      journeyId: uuidv4(),
      userId: req.userId,
      routeId,
      routeName: route.routeName,
      startStopId: startStopId || route.stops[0]?.stopId,
      destinationStopId,
      destinationStopName: destStop.stopName,
      status: 'PENDING'
    });

    await journey.save();

    const remainingStops = route.stops
      .sort((a, b) => a.sequenceOrder - b.sequenceOrder)
      .filter(s => s.sequenceOrder >= (route.stops.find(x => x.stopId === startStopId)?.sequenceOrder || 0));

    res.json({
      success: true,
      message: `Journey started! Destination: ${destStop.stopName}`,
      data: {
        journey: journey.toObject(),
        route: route.toObject(),
        stopsToDestination: remainingStops,
        stopsCount: remainingStops.length
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to start journey.' });
  }
});

// POST /api/bus/journey/board
router.post('/journey/board', authMiddleware, async (req, res) => {
  try {
    const { journeyId } = req.body;
    const journey = await BusJourney.findOneAndUpdate(
      { journeyId, userId: req.userId },
      { status: 'BOARDED', boardedAt: new Date() },
      { new: true }
    );
    if (!journey) return res.status(404).json({ success: false, message: 'Journey not found.' });
    res.json({ success: true, message: 'Boarding confirmed! Tracking your journey.', data: { journey } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to confirm boarding.' });
  }
});

// POST /api/bus/journey/location-update
router.post('/journey/location-update', authMiddleware, async (req, res) => {
  try {
    const { journeyId, latitude, longitude } = req.body;

    const journey = await BusJourney.findOne({ journeyId, userId: req.userId });
    if (!journey) return res.status(404).json({ success: false, message: 'Journey not found.' });

    const route = await BusRoute.findOne({ routeId: journey.routeId });
    if (!route) return res.status(404).json({ success: false, message: 'Route not found.' });

    journey.locationHistory.push({ latitude, longitude, timestamp: new Date() });
    journey.status = 'IN_PROGRESS';

    const sortedStops = route.stops.sort((a, b) => a.sequenceOrder - b.sequenceOrder);
    const destStop = sortedStops.find(s => s.stopId === journey.destinationStopId);
    const destIndex = sortedStops.indexOf(destStop);

    const stopStatuses = sortedStops.map(stop => {
      const dist = haversineDistance(latitude, longitude, stop.latitude, stop.longitude);
      return {
        stop,
        distance: Math.round(dist),
        status: detectStopStatus(dist)
      };
    });

    const nearestStop = stopStatuses.reduce((a, b) => a.distance < b.distance ? a : b);
    journey.locationHistory[journey.locationHistory.length - 1].nearestStopId = nearestStop.stop.stopId;

    const distToDest = haversineDistance(latitude, longitude, destStop.latitude, destStop.longitude);
    const destStatus = detectStopStatus(distToDest);

    const currentIdx = sortedStops.findIndex(s => s.stopId === nearestStop.stop.stopId);
    const stopsRemaining = Math.max(0, destIndex - currentIdx);

    if (destStatus === 'ARRIVED' && journey.status !== 'COMPLETED') {
      journey.status = 'COMPLETED';
      journey.completedAt = new Date();
    }

    await journey.save();

    res.json({
      success: true,
      data: {
        nearestStop: nearestStop.stop,
        nearestStopDistance: nearestStop.distance,
        nearestStopStatus: nearestStop.status,
        destination: destStop,
        destinationDistance: Math.round(distToDest),
        destinationStatus: destStatus,
        stopsRemaining,
        journeyStatus: journey.status,
        allStopStatuses: stopStatuses.map(s => ({
          stopId: s.stop.stopId,
          stopName: s.stop.stopName,
          distance: s.distance,
          status: s.status
        }))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update location.' });
  }
});

// POST /api/bus/journey/complete
router.post('/journey/complete', authMiddleware, async (req, res) => {
  try {
    const { journeyId } = req.body;
    const journey = await BusJourney.findOneAndUpdate(
      { journeyId, userId: req.userId },
      { status: 'COMPLETED', completedAt: new Date() },
      { new: true }
    );
    if (!journey) return res.status(404).json({ success: false, message: 'Journey not found.' });
    res.json({ success: true, message: 'Journey completed!', data: { journey } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to complete journey.' });
  }
});

// POST /api/bus/seed-demo
router.post('/seed-demo', async (req, res) => {
  try {
    const existing = await BusRoute.findOne({ routeId: 'ROUTE_42' });
    if (existing) {
      return res.json({ success: true, message: 'Demo routes already seeded.', data: { route: existing } });
    }

    const demoRoute = new BusRoute({
      routeId: 'ROUTE_42',
      routeName: 'Route 42 - City Center to Tech Park',
      description: 'Main city route via Hospital and University',
      stops: [
        { stopId: 'stop_1', stopName: 'City Center Bus Station', latitude: 13.0827, longitude: 80.2707, sequenceOrder: 1 },
        { stopId: 'stop_2', stopName: 'Government Hospital', latitude: 13.0900, longitude: 80.2750, sequenceOrder: 2 },
        { stopId: 'stop_3', stopName: 'University Main Gate', latitude: 13.0950, longitude: 80.2800, sequenceOrder: 3 },
        { stopId: 'stop_4', stopName: 'Shopping Mall Junction', latitude: 13.1000, longitude: 80.2850, sequenceOrder: 4 },
        { stopId: 'stop_5', stopName: 'Tech Park Entrance', latitude: 13.1050, longitude: 80.2900, sequenceOrder: 5 }
      ]
    });

    await demoRoute.save();
    res.json({ success: true, message: 'Demo bus route seeded!', data: { route: demoRoute } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to seed demo route.' });
  }
});

module.exports = router;
