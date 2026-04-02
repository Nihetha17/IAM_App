const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const OCRResult = require('../models/OCRResult');
const authMiddleware = require('../middleware/auth');

// Multer setup for image uploads
const uploadDir = path.join(__dirname, '../uploads/ocr');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, `ocr_${Date.now()}_${uuidv4().slice(0, 8)}${path.extname(file.originalname)}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf'];
    if (allowed.includes(path.extname(file.originalname).toLowerCase())) cb(null, true);
    else cb(new Error('Only image files and PDFs are allowed.'));
  }
});

// NLP Keyword Extractor
function extractKeyInformation(text) {
  const currencyRegex = /(?:[$₹€£¥]|USD|INR|EUR|GBP)\s*[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s*(?:dollars?|rupees?|euros?|pounds?)/gi;
  const dateRegex = /\b(?:\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?,?\s*\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})\b/gi;
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
  const numberRegex = /\b(?:No|Number|#|ID|Invoice|Ref|Order)[\s:]*(\d+)\b/gi;

  const amounts = [...new Set((text.match(currencyRegex) || []).map(s => s.trim()))].slice(0, 5);
  const dates = [...new Set((text.match(dateRegex) || []).map(s => s.trim()))].slice(0, 5);
  const phones = [...new Set((text.match(phoneRegex) || []).map(s => s.trim()))].slice(0, 3);
  const emails = [...new Set((text.match(emailRegex) || []).map(s => s.trim()))].slice(0, 3);
  const refNumbers = [];

  let m;
  while ((m = numberRegex.exec(text)) !== null) {
    refNumbers.push(m[1]);
    if (refNumbers.length >= 3) break;
  }

  // Extract important nouns/words (simple frequency-based)
  const words = text.replace(/[^a-zA-Z\s]/g, ' ').split(/\s+/).filter(w => w.length > 4);
  const stopWords = new Set(['about', 'above', 'after', 'again', 'against', 'their', 'there', 'these', 'those', 'where', 'which', 'while', 'would', 'could', 'should', 'have', 'been', 'that', 'this', 'with', 'from', 'your', 'will', 'they', 'each', 'when', 'than', 'also', 'into', 'some', 'more', 'very', 'such', 'other', 'only', 'over', 'both', 'through', 'before']);
  const freq = {};
  words.forEach(w => {
    const lower = w.toLowerCase();
    if (!stopWords.has(lower)) freq[lower] = (freq[lower] || 0) + 1;
  });
  const keywords = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);

  // Combine all for BLIND_DEAF summary (max 10 items)
  const allKeyInfo = [
    ...refNumbers.map(n => `Ref: ${n}`),
    ...amounts,
    ...dates,
    ...phones,
    ...keywords.slice(0, 5)
  ].slice(0, 10);

  return { amounts, dates, phones, emails, keywords, allKeyInfo };
}

// POST /api/ocr/process-text - Process already-extracted text (from client-side OCR)
router.post('/process-text', authMiddleware, async (req, res) => {
  try {
    const { rawText, inputType, confidence } = req.body;

    if (!rawText) {
      return res.status(400).json({ success: false, message: 'Text content required.' });
    }

    const startTime = Date.now();
    const { amounts, dates, phones, emails, keywords, allKeyInfo } = extractKeyInformation(rawText);
    const lines = rawText.split('\n').filter(l => l.trim());
    const words = rawText.split(/\s+/).filter(w => w.trim());

    const result = new OCRResult({
      resultId: uuidv4(),
      userId: req.userId,
      disabilityType: req.user.disabilityType,
      inputType: inputType || 'CAMERA',
      rawText,
      keywords: allKeyInfo,
      amounts,
      dates,
      phoneNumbers: phones,
      addresses: emails,
      lineCount: lines.length,
      wordCount: words.length,
      confidence: confidence || 0.85,
      processingTimeMs: Date.now() - startTime
    });

    await result.save();

    res.json({
      success: true,
      message: `OCR complete. Found ${lines.length} lines of text.`,
      data: {
        resultId: result.resultId,
        rawText,
        lineCount: lines.length,
        wordCount: words.length,
        amounts,
        dates,
        phones,
        emails,
        keywords,
        allKeyInfo,
        disabilityType: req.user.disabilityType,
        processingTimeMs: result.processingTimeMs
      }
    });
  } catch (error) {
    console.error('OCR process error:', error);
    res.status(500).json({ success: false, message: 'OCR processing failed.' });
  }
});

// POST /api/ocr/upload - Upload image for OCR
router.post('/upload', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Image file required.' });
    }

    // In production: integrate with Google Vision API or ML Kit via Cloud Function
    // Returning placeholder since real OCR requires ML Kit (Android/iOS native or Cloud Vision API)
    const imageUrl = `/uploads/ocr/${req.file.filename}`;

    res.json({
      success: true,
      message: 'Image uploaded. Use client-side ML Kit for OCR processing, then submit text to /api/ocr/process-text.',
      data: {
        imageUrl,
        filename: req.file.filename,
        size: req.file.size,
        instruction: 'Process this image using ML Kit on the client, then send extracted text to /api/ocr/process-text'
      }
    });
  } catch (error) {
    console.error('OCR upload error:', error);
    res.status(500).json({ success: false, message: 'Upload failed.' });
  }
});

// GET /api/ocr/history
router.get('/history', authMiddleware, async (req, res) => {
  try {
    const results = await OCRResult.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('-rawText');
    res.json({ success: true, data: { results } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch OCR history.' });
  }
});

// GET /api/ocr/result/:resultId
router.get('/result/:resultId', authMiddleware, async (req, res) => {
  try {
    const result = await OCRResult.findOne({ resultId: req.params.resultId, userId: req.userId });
    if (!result) return res.status(404).json({ success: false, message: 'OCR result not found.' });
    res.json({ success: true, data: { result } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch OCR result.' });
  }
});

module.exports = router;
