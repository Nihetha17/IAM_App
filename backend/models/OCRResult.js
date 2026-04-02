const mongoose = require('mongoose');

const ocrResultSchema = new mongoose.Schema({
  resultId: { type: String, required: true, unique: true, default: () => require('uuid').v4() },
  userId: { type: String, required: true },
  disabilityType: String,
  inputType: { type: String, enum: ['CAMERA', 'UPLOAD'], default: 'CAMERA' },
  rawText: { type: String, default: '' },
  keywords: [String],
  amounts: [String],
  dates: [String],
  phoneNumbers: [String],
  addresses: [String],
  lineCount: { type: Number, default: 0 },
  wordCount: { type: Number, default: 0 },
  confidence: { type: Number, min: 0, max: 1, default: 0 },
  imageUrl: String,
  processingTimeMs: Number,
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('OCRResult', ocrResultSchema);
