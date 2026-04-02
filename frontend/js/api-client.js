/**
 * IAMApp API Client
 * Centralized HTTP communication layer
 */

const API_BASE = '/api';

class APIClient {
  constructor() {
    this._token = localStorage.getItem('iamapp_token') || null;
    this._user = null;
    const saved = localStorage.getItem('iamapp_user');
    if (saved) { try { this._user = JSON.parse(saved); } catch(e) {} }
  }

  setToken(token) {
    this._token = token;
    if (token) localStorage.setItem('iamapp_token', token);
    else localStorage.removeItem('iamapp_token');
  }

  setUser(user) {
    this._user = user;
    if (user) localStorage.setItem('iamapp_user', JSON.stringify(user));
    else localStorage.removeItem('iamapp_user');
  }

  getUser() { return this._user; }
  getToken() { return this._token; }
  isAuthenticated() { return !!this._token && !!this._user; }

  logout() {
    this.setToken(null);
    this.setUser(null);
    localStorage.removeItem('iamapp_token');
    localStorage.removeItem('iamapp_user');
    localStorage.removeItem('iamapp_disability');
  }

  async _request(method, path, body = null, isFormData = false) {
    const headers = {};
    if (this._token) headers['Authorization'] = `Bearer ${this._token}`;
    if (!isFormData) headers['Content-Type'] = 'application/json';

    const opts = { method, headers };
    if (body) opts.body = isFormData ? body : JSON.stringify(body);

    try {
      const res = await fetch(`${API_BASE}${path}`, opts);
      const data = await res.json();
      if (!res.ok) throw { status: res.status, message: data.message || 'Request failed', data };
      return data;
    } catch (err) {
      if (err.status === 401) {
        this.logout();
        window.dispatchEvent(new Event('iamapp:unauthorized'));
      }
      throw err;
    }
  }

  get(path) { return this._request('GET', path); }
  post(path, body) { return this._request('POST', path, body); }
  put(path, body) { return this._request('PUT', path, body); }
  delete(path) { return this._request('DELETE', path); }
  postForm(path, formData) { return this._request('POST', path, formData, true); }

  // ===== AUTH =====
  async classify(canSee, canHear, canSpeak) {
    return this.post('/auth/classify', { canSee, canHear, canSpeak });
  }

  async register(data) {
    const res = await this.post('/auth/register', data);
    if (res.success) { this.setToken(res.data.token); this.setUser(res.data.user); }
    return res;
  }

  async login(email, password) {
    const res = await this.post('/auth/login', { email, password });
    if (res.success) { this.setToken(res.data.token); this.setUser(res.data.user); }
    return res;
  }

  async getMe() {
    const res = await this.get('/auth/me');
    if (res.success) this.setUser(res.data.user);
    return res;
  }

  async updateSettings(settings) { return this.put('/auth/update-settings', settings); }

  // ===== USER =====
  async getTrainingStatus() { return this.get('/user/training-status'); }
  async completeTrainingModule(moduleId) { return this.put('/user/complete-training', { moduleId }); }
  async forceCompleteTraining() { return this.put('/user/complete-training', { forceComplete: true }); }

  // ===== SOS =====
  async triggerSOS(latitude, longitude, accuracy, triggerMethod = 'BUTTON', isApproximate = false) {
    return this.post('/sos/trigger', { latitude, longitude, accuracy, triggerMethod, isApproximate });
  }
  async cancelSOS(eventId) { return this.post('/sos/cancel', { eventId }); }
  async updateSOSLocation(eventId, latitude, longitude) { return this.post('/sos/update-location', { eventId, latitude, longitude }); }
  async getSOSHistory() { return this.get('/sos/history'); }

  // ===== NAVIGATION =====
  async getBuildings() { return this.get('/navigation/buildings'); }
  async getBuilding(buildingId) { return this.get(`/navigation/building/${buildingId}`); }
  async scanQR(qrData) { return this.post('/navigation/qr-scan', { qrData }); }
  async findPath(buildingId, floorNumber, startNodeId, endNodeId, accessibleOnly = false) {
    return this.post('/navigation/find-path', { buildingId, floorNumber, startNodeId, endNodeId, accessibleOnly });
  }
  async seedNavDemo() { return this.post('/navigation/seed-demo', {}); }

  // ===== BUS =====
  async getBusRoutes() { return this.get('/bus/routes'); }
  async getBusRoute(routeId) { return this.get(`/bus/route/${routeId}`); }
  async startJourney(routeId, destinationStopId, startStopId) {
    return this.post('/bus/journey/start', { routeId, destinationStopId, startStopId });
  }
  async boardBus(journeyId) { return this.post('/bus/journey/board', { journeyId }); }
  async updateBusLocation(journeyId, latitude, longitude) {
    return this.post('/bus/journey/location-update', { journeyId, latitude, longitude });
  }
  async completeJourney(journeyId) { return this.post('/bus/journey/complete', { journeyId }); }
  async seedBusDemo() { return this.post('/bus/seed-demo', {}); }

  // ===== OCR =====
  async processOCRText(rawText, inputType = 'CAMERA', confidence = 0.85) {
    return this.post('/ocr/process-text', { rawText, inputType, confidence });
  }
  async getOCRHistory() { return this.get('/ocr/history'); }
  async getOCRResult(resultId) { return this.get(`/ocr/result/${resultId}`); }

  // ===== TRAINING =====
  async getTrainingModules() { return this.get('/training/modules'); }
  async completeModule(moduleId) { return this.post('/training/complete-module', { moduleId }); }
}

const api = new APIClient();
