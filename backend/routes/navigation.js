const express = require('express');
const router = express.Router();
const BuildingBlueprint = require('../models/Building');
const authMiddleware = require('../middleware/auth');

// A* Pathfinding Algorithm
class AStarPathfinder {
  constructor(nodes, edges) {
    this.graph = {};
    nodes.forEach(n => { this.graph[n.nodeId] = { node: n, neighbors: [] }; });
    edges.forEach(e => {
      if (this.graph[e.fromNodeId]) {
        this.graph[e.fromNodeId].neighbors.push({ nodeId: e.toNodeId, weight: e.weight, accessible: e.isAccessible });
      }
      if (this.graph[e.toNodeId]) {
        this.graph[e.toNodeId].neighbors.push({ nodeId: e.fromNodeId, weight: e.weight, accessible: e.isAccessible });
      }
    });
  }

  heuristic(nodeId1, nodeId2) {
    const n1 = this.graph[nodeId1]?.node;
    const n2 = this.graph[nodeId2]?.node;
    if (!n1 || !n2) return 0;
    return Math.sqrt(Math.pow(n2.x - n1.x, 2) + Math.pow(n2.y - n1.y, 2));
  }

  findPath(startId, endId, accessibleOnly = false) {
    if (!this.graph[startId] || !this.graph[endId]) return null;

    const openSet = new Set([startId]);
    const cameFrom = {};
    const gScore = {};
    const fScore = {};

    Object.keys(this.graph).forEach(id => {
      gScore[id] = Infinity;
      fScore[id] = Infinity;
    });
    gScore[startId] = 0;
    fScore[startId] = this.heuristic(startId, endId);

    while (openSet.size > 0) {
      let current = [...openSet].reduce((a, b) => fScore[a] < fScore[b] ? a : b);

      if (current === endId) {
        const path = [];
        while (current in cameFrom) {
          path.unshift(current);
          current = cameFrom[current];
        }
        path.unshift(startId);
        return path;
      }

      openSet.delete(current);
      const neighbors = this.graph[current]?.neighbors || [];

      for (const neighbor of neighbors) {
        if (accessibleOnly && !neighbor.accessible) continue;
        const tentativeG = gScore[current] + neighbor.weight;
        if (tentativeG < gScore[neighbor.nodeId]) {
          cameFrom[neighbor.nodeId] = current;
          gScore[neighbor.nodeId] = tentativeG;
          fScore[neighbor.nodeId] = tentativeG + this.heuristic(neighbor.nodeId, endId);
          openSet.add(neighbor.nodeId);
        }
      }
    }
    return null; // No path found
  }
}

function generateTurnByTurnInstructions(path, nodes) {
  const nodeMap = {};
  nodes.forEach(n => { nodeMap[n.nodeId] = n; });

  const steps = [];
  for (let i = 0; i < path.length; i++) {
    const current = nodeMap[path[i]];
    const next = i + 1 < path.length ? nodeMap[path[i + 1]] : null;
    const prev = i > 0 ? nodeMap[path[i - 1]] : null;

    let direction = 'STRAIGHT';
    let instruction = '';
    let distance = 0;

    if (next) {
      distance = Math.round(Math.sqrt(Math.pow(next.x - current.x, 2) + Math.pow(next.y - current.y, 2)));
    }

    if (i === 0) {
      instruction = `Start at ${current.label}. Head towards ${next ? next.label : 'destination'}.`;
      direction = 'START';
    } else if (!next) {
      instruction = `You have arrived at ${current.label}.`;
      direction = 'ARRIVED';
    } else if (prev && next) {
      const prevDx = current.x - prev.x;
      const prevDy = current.y - prev.y;
      const nextDx = next.x - current.x;
      const nextDy = next.y - current.y;
      const cross = prevDx * nextDy - prevDy * nextDx;

      if (cross > 0.5) {
        direction = 'LEFT';
        instruction = `Turn left at ${current.label}. Continue for ${distance} meters to ${next.label}.`;
      } else if (cross < -0.5) {
        direction = 'RIGHT';
        instruction = `Turn right at ${current.label}. Continue for ${distance} meters to ${next.label}.`;
      } else {
        direction = 'STRAIGHT';
        instruction = `Continue straight through ${current.label} for ${distance} meters.`;
      }
    }

    steps.push({
      stepIndex: i,
      nodeId: current.nodeId,
      nodeLabel: current.label,
      nodeType: current.type,
      direction,
      instruction,
      distance,
      x: current.x,
      y: current.y
    });
  }
  return steps;
}

// GET /api/navigation/buildings - List all buildings
router.get('/buildings', authMiddleware, async (req, res) => {
  try {
    const buildings = await BuildingBlueprint.find({ isActive: true })
      .select('buildingId buildingName address qrData');
    res.json({ success: true, data: { buildings } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch buildings.' });
  }
});

// GET /api/navigation/building/:buildingId
router.get('/building/:buildingId', authMiddleware, async (req, res) => {
  try {
    const building = await BuildingBlueprint.findOne({ buildingId: req.params.buildingId, isActive: true });
    if (!building) {
      return res.status(404).json({ success: false, message: 'Building not found.' });
    }
    res.json({ success: true, data: { building } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch building.' });
  }
});

// POST /api/navigation/qr-scan - Parse QR data and return blueprint
router.post('/qr-scan', authMiddleware, async (req, res) => {
  try {
    const { qrData } = req.body;
    if (!qrData) {
      return res.status(400).json({ success: false, message: 'QR data required.' });
    }

    let buildingId;
    try {
      const parsed = JSON.parse(qrData);
      buildingId = parsed.buildingId;
    } catch {
      buildingId = qrData.trim();
    }

    const building = await BuildingBlueprint.findOne({ buildingId, isActive: true });
    if (!building) {
      return res.status(404).json({ success: false, message: 'Building not found. QR code may be invalid.' });
    }

    res.json({
      success: true,
      message: `Building found: ${building.buildingName}`,
      data: { building }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to process QR code.' });
  }
});

// POST /api/navigation/find-path
router.post('/find-path', authMiddleware, async (req, res) => {
  try {
    const { buildingId, floorNumber, startNodeId, endNodeId, accessibleOnly } = req.body;

    if (!buildingId || !startNodeId || !endNodeId) {
      return res.status(400).json({ success: false, message: 'buildingId, startNodeId, and endNodeId required.' });
    }

    const building = await BuildingBlueprint.findOne({ buildingId, isActive: true });
    if (!building) {
      return res.status(404).json({ success: false, message: 'Building not found.' });
    }

    const floor = building.floors.find(f => f.floorNumber === (floorNumber || 0));
    if (!floor) {
      return res.status(404).json({ success: false, message: 'Floor not found.' });
    }

    const pathfinder = new AStarPathfinder(floor.nodes, floor.edges);
    const path = pathfinder.findPath(startNodeId, endNodeId, accessibleOnly || false);

    if (!path) {
      return res.status(404).json({ success: false, message: 'No path found between the selected locations.' });
    }

    const steps = generateTurnByTurnInstructions(path, floor.nodes);

    const totalDistance = steps.reduce((sum, s) => sum + (s.distance || 0), 0);

    res.json({
      success: true,
      data: {
        path,
        steps,
        totalSteps: steps.length,
        totalDistance,
        startLabel: steps[0]?.nodeLabel,
        endLabel: steps[steps.length - 1]?.nodeLabel,
        buildingName: building.buildingName
      }
    });
  } catch (error) {
    console.error('Pathfinding error:', error);
    res.status(500).json({ success: false, message: 'Failed to calculate path.' });
  }
});

// POST /api/navigation/seed-demo - Seed a demo building (dev only)
router.post('/seed-demo', async (req, res) => {
  try {
    const existing = await BuildingBlueprint.findOne({ buildingId: 'DEMO_BUILDING_01' });
    if (existing) {
      return res.json({ success: true, message: 'Demo building already exists.', data: { building: existing } });
    }

    const demoBuilding = new BuildingBlueprint({
      buildingId: 'DEMO_BUILDING_01',
      buildingName: 'IAMApp Demo Building',
      address: '123 Accessible Street, Tech City',
      qrData: 'DEMO_BUILDING_01',
      entryPoint: { nodeId: 'entrance', label: 'Main Entrance', x: 0, y: 0, type: 'ENTRY' },
      floors: [{
        floorNumber: 0,
        nodes: [
          { nodeId: 'entrance', label: 'Main Entrance', x: 0, y: 0, type: 'ENTRY' },
          { nodeId: 'lobby', label: 'Lobby', x: 2, y: 0, type: 'CORRIDOR' },
          { nodeId: 'junction_a', label: 'Corridor Junction A', x: 4, y: 0, type: 'JUNCTION' },
          { nodeId: 'room_101', label: 'Room 101', x: 4, y: 2, type: 'ROOM' },
          { nodeId: 'room_102', label: 'Room 102', x: 6, y: 2, type: 'ROOM' },
          { nodeId: 'restroom', label: 'Restrooms', x: 6, y: 0, type: 'ROOM' },
          { nodeId: 'elevator', label: 'Elevator', x: 8, y: 0, type: 'ELEVATOR' },
          { nodeId: 'stairs', label: 'Staircase A', x: 8, y: 2, type: 'STAIRS' },
          { nodeId: 'cafeteria', label: 'Cafeteria', x: 10, y: 0, type: 'ROOM' },
          { nodeId: 'exit', label: 'Emergency Exit', x: 12, y: 0, type: 'EXIT' }
        ],
        edges: [
          { fromNodeId: 'entrance', toNodeId: 'lobby', weight: 2, isAccessible: true },
          { fromNodeId: 'lobby', toNodeId: 'junction_a', weight: 2, isAccessible: true },
          { fromNodeId: 'junction_a', toNodeId: 'room_101', weight: 2, isAccessible: true },
          { fromNodeId: 'room_101', toNodeId: 'room_102', weight: 2, isAccessible: true },
          { fromNodeId: 'junction_a', toNodeId: 'restroom', weight: 2, isAccessible: true },
          { fromNodeId: 'restroom', toNodeId: 'elevator', weight: 2, isAccessible: true },
          { fromNodeId: 'elevator', toNodeId: 'stairs', weight: 2, isAccessible: false },
          { fromNodeId: 'elevator', toNodeId: 'cafeteria', weight: 2, isAccessible: true },
          { fromNodeId: 'cafeteria', toNodeId: 'exit', weight: 2, isAccessible: true }
        ],
        rooms: [
          { roomId: 'r_101', name: 'Room 101 - Conference', nodeId: 'room_101', category: 'MEETING_ROOM' },
          { roomId: 'r_102', name: 'Room 102 - Office', nodeId: 'room_102', category: 'OFFICE' },
          { roomId: 'r_rest', name: 'Restrooms', nodeId: 'restroom', category: 'RESTROOM' },
          { roomId: 'r_cafe', name: 'Cafeteria', nodeId: 'cafeteria', category: 'CAFETERIA' },
          { roomId: 'r_elev', name: 'Elevator', nodeId: 'elevator', category: 'ELEVATOR' }
        ]
      }]
    });

    await demoBuilding.save();
    res.json({ success: true, message: 'Demo building seeded!', data: { building: demoBuilding } });
  } catch (error) {
    console.error('Seed error:', error);
    res.status(500).json({ success: false, message: 'Failed to seed demo building.' });
  }
});

module.exports = router;
