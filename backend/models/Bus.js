const mongoose = require('mongoose');

const busStopSchema = new mongoose.Schema({
  stopId: { type: String, required: true },
  stopName: { type: String, required: true },
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  sequenceOrder: { type: Number, required: true }
});

const busRouteSchema = new mongoose.Schema({
  routeId: { type: String, required: true, unique: true },
  routeName: { type: String, required: true },
  description: String,
  stops: [busStopSchema],
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

const busJourneySchema = new mongoose.Schema({
  journeyId: { type: String, required: true, unique: true, default: () => require('uuid').v4() },
  userId: { type: String, required: true },
  routeId: { type: String, required: true },
  routeName: String,
  startStopId: String,
  destinationStopId: String,
  destinationStopName: String,
  status: {
    type: String,
    enum: ['PENDING', 'BOARDED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    default: 'PENDING'
  },
  boardedAt: Date,
  completedAt: Date,
  locationHistory: [{
    latitude: Number,
    longitude: Number,
    timestamp: { type: Date, default: Date.now },
    nearestStopId: String
  }],
  stopsVisited: [String],
  createdAt: { type: Date, default: Date.now }
});

const BusRoute = mongoose.model('BusRoute', busRouteSchema);
const BusJourney = mongoose.model('BusJourney', busJourneySchema);

module.exports = { BusRoute, BusJourney };
