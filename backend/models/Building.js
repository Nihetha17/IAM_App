const mongoose = require('mongoose');

const nodeSchema = new mongoose.Schema({
  nodeId: { type: String, required: true },
  label: { type: String, required: true },
  x: { type: Number, required: true },
  y: { type: Number, required: true },
  type: {
    type: String,
    enum: ['ROOM', 'CORRIDOR', 'STAIRS', 'ELEVATOR', 'ENTRY', 'EXIT', 'JUNCTION'],
    default: 'ROOM'
  }
});

const edgeSchema = new mongoose.Schema({
  fromNodeId: { type: String, required: true },
  toNodeId: { type: String, required: true },
  weight: { type: Number, required: true },
  isAccessible: { type: Boolean, default: true }
});

const roomSchema = new mongoose.Schema({
  roomId: { type: String, required: true },
  name: { type: String, required: true },
  nodeId: { type: String, required: true },
  category: {
    type: String,
    enum: ['OFFICE', 'RESTROOM', 'ELEVATOR', 'STAIRS', 'CAFETERIA', 'MEETING_ROOM', 'LOBBY', 'CORRIDOR', 'OTHER'],
    default: 'OFFICE'
  }
});

const floorSchema = new mongoose.Schema({
  floorNumber: { type: Number, required: true },
  nodes: [nodeSchema],
  edges: [edgeSchema],
  rooms: [roomSchema]
});

const buildingBlueprintSchema = new mongoose.Schema({
  buildingId: { type: String, required: true, unique: true },
  buildingName: { type: String, required: true },
  address: String,
  qrData: String,
  entryPoint: nodeSchema,
  floors: [floorSchema],
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('BuildingBlueprint', buildingBlueprintSchema);
