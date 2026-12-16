/**
 * Atmos — a calm weather app.
 * One file. React Native core only. No images, no emoji, no chart libraries.
 *
 * Charcoal surface, one light-blue accent, and a few quiet animations:
 * the hero icon drifts, a soft glow breathes behind everything, meters grow
 * in, and sections rise with a gentle stagger. All motion is native-driver,
 * transform/opacity only, and fully disabled under Reduce Motion.
 *
 *   App.js  ->  export { default } from './Atmos';
 *
 * Before release: move CONFIG.apiKey into env/config, and swap the two marked
 * storage lines for @react-native-async-storage/async-storage.
 */

import React, {
  Component,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

/* ═══ 1 · Configuration ════════════════════════════════════════════════ */

const CONFIG = {
  apiKey: '47e5c3e705a90d89e50d8bb085d64be8',
  baseUrl: 'https://api.openweathermap.org',
  startCity: 'Pristina',
  timeoutMs: 12000,
  retries: 2,
  cacheMs: 10 * 60 * 1000,
  staleMs: 60 * 60 * 1000,
  debounceMs: 320,
  hourCount: 8,
  maxSaved: 6,
  maxRecent: 5,
  maxContentWidth: 560,
};

const STORE_KEYS = {
  prefs: 'atmos.prefs.v7',
  saved: 'atmos.saved.v7',
  recent: 'atmos.recent.v7',
};

const HAS_ABORT = typeof AbortController === 'function';
const createController = () => (HAS_ABORT ? new AbortController() : null);

/* ═══ 2 · Palette ══════════════════════════════════════════════════════ */

const PALETTE = {
  bg: '#101215',
  surface: '#171A1F',
  track: '#22262D',
  text: '#E9EBEE',
  muted: '#9BA1A9',
  faint: '#6C737D',
  hairline: 'rgba(255,255,255,0.09)',
  blue: '#8FC0F0',
  blueDim: 'rgba(143,192,240,0.32)',
  amber: '#E0B36B',
  red: '#E08C84',
  scrim: 'rgba(0,0,0,0.55)',
};

const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 36 };
const HAIRLINE = StyleSheet.hairlineWidth;

/* ═══ 3 · Small utilities ══════════════════════════════════════════════ */

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const pad2 = (n) => String(n).padStart(2, '0');
const sumOf = (list) => (list || []).reduce((a, b) => a + b, 0);
const meanOf = (list) => (list && list.length ? sumOf(list) / list.length : 0);
const minOf = (list, fallback = 0) => (list && list.length ? Math.min(...list) : fallback);
const maxOf = (list, fallback = 1) => (list && list.length ? Math.max(...list) : fallback);
const titleize = (text) => {
  const value = typeof text === 'string' ? text : '';
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ═══ 4 · Time and units ═══════════════════════════════════════════════ */

const dateParts = (unixSeconds, tzSeconds) => {
  const d = new Date((Number(unixSeconds || 0) + Number(tzSeconds || 0)) * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
};

const dateKeyOf = (unixSeconds, tzSeconds) => {
  const p = dateParts(unixSeconds, tzSeconds);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
};

const formatClock = (unixSeconds, tzSeconds, use24h) => {
  if (unixSeconds === null || unixSeconds === undefined) return '—';
  const p = dateParts(unixSeconds, tzSeconds);
  if (use24h) return `${pad2(p.hour)}:${pad2(p.minute)}`;
  return `${p.hour % 12 || 12}:${pad2(p.minute)} ${p.hour >= 12 ? 'pm' : 'am'}`;
};

const formatHour = (unixSeconds, tzSeconds, use24h) => {
  const p = dateParts(unixSeconds, tzSeconds);
  return use24h ? `${pad2(p.hour)}:00` : `${p.hour % 12 || 12} ${p.hour >= 12 ? 'pm' : 'am'}`;
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatDayName = (key, todayKey) => {
  if (key === todayKey) return 'Today';
  const target = new Date(`${key}T12:00:00Z`).getTime();
  const today = new Date(`${todayKey}T12:00:00Z`).getTime();
  if (Math.round((target - today) / 86400000) === 1) return 'Tomorrow';
  return WEEKDAYS[new Date(target).getUTCDay()];
};

const formatDate = (key) => {
  const d = new Date(`${key}T12:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

const formatAgo = (ms) => {
  if (!ms) return '';
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
};

const formatDuration = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 3600)}h ${pad2(Math.round((total % 3600) / 60))}m`;
};

/* Everything is fetched in metric; unit changes never touch the network. */
const toTemp = (celsius, units) => Math.round(units === 'imperial' ? celsius * 1.8 + 32 : celsius);
const formatTemp = (celsius, units) => `${toTemp(celsius, units)}°`;
const formatDelta = (celsius, units) => `${celsius > 0 ? '+' : ''}${toTemp(celsius, units)}°`;
const tempLabel = (units) => (units === 'imperial' ? '°F' : '°C');

const toWind = (ms, units) => Math.round(units === 'imperial' ? ms * 2.23694 : ms * 3.6);
const windLabel = (units) => (units === 'imperial' ? 'mph' : 'km/h');

const toDistance = (metres, units) =>
  units === 'imperial' ? (metres / 1609.34).toFixed(1) : (metres / 1000).toFixed(1);
const distanceLabel = (units) => (units === 'imperial' ? 'mi' : 'km');

const toPressure = (hpa, units) =>
  units === 'imperial' ? (hpa * 0.02953).toFixed(2) : String(Math.round(hpa));
const pressureLabel = (units) => (units === 'imperial' ? 'inHg' : 'hPa');

/* ═══ 5 · Meteorology ══════════════════════════════════════════════════ */

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compassPoint = (degrees) => COMPASS[Math.round(((Number(degrees) || 0) % 360) / 22.5) % 16];

const calcDewPoint = (tempC, humidity) => {
  const rh = clamp(Number(humidity ?? 50), 1, 100);
  const t = Number(tempC) || 0;
  const gamma = (17.27 * t) / (237.7 + t) + Math.log(rh / 100);
  return (237.7 * gamma) / (17.27 - gamma);
};

const comfortLabel = (dew) =>
  dew < 10 ? 'Dry air' : dew < 16 ? 'Comfortable' : dew < 19 ? 'Slightly humid' : dew < 22 ? 'Humid' : 'Very humid';

const humidityLabel = (rh) => (rh < 30 ? 'Dry' : rh < 50 ? 'Comfortable' : rh < 70 ? 'Moist' : 'Humid');

const visibilityLabel = (km) =>
  km >= 10 ? 'Exceptional' : km >= 4 ? 'Clear' : km >= 2 ? 'Haze' : km >= 1 ? 'Mist' : 'Fog';

const cloudLabel = (id, cover) => {
  const n = Number(id || 800);
  if (n === 800) return 'Clear sky';
  if (n === 801) return 'Few clouds';
  if (n === 802) return 'Scattered clouds';
  if (n === 803) return 'Broken cloud';
  if (n === 804) return 'Overcast';
  return cover >= 85 ? 'Overcast' : cover >= 50 ? 'Broken cloud' : cover >= 25 ? 'Scattered cloud' : 'Mostly open';
};

const calcHeatIndex = (tempC, humidity) => {
  const T = tempC * 1.8 + 32;
  if (T < 80) return null;
  const R = clamp(humidity, 0, 100);
  const hi =
    -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R -
    0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R +
    0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
  return (hi - 32) / 1.8;
};

const calcWindChill = (tempC, ms) => {
  const kmh = ms * 3.6;
  if (tempC > 10 || kmh < 4.8) return null;
  const v = Math.pow(kmh, 0.16);
  return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v;
};

const BEAUFORT = [
  [0.3, 'Calm', 'Smoke rises vertically.'],
  [1.6, 'Light air', 'Direction shown by smoke drift.'],
  [3.4, 'Light breeze', 'Wind felt on the face; leaves rustle.'],
  [5.5, 'Gentle breeze', 'Leaves and small twigs in motion.'],
  [8.0, 'Moderate breeze', 'Dust and loose paper raised.'],
  [10.8, 'Fresh breeze', 'Small trees begin to sway.'],
  [13.9, 'Strong breeze', 'Large branches move; umbrellas awkward.'],
  [17.2, 'Near gale', 'Whole trees in motion; walking resisted.'],
  [20.8, 'Gale', 'Twigs break off; progress difficult.'],
  [24.5, 'Strong gale', 'Minor structural damage possible.'],
  [28.5, 'Storm', 'Trees uprooted; damage likely.'],
  [32.7, 'Violent storm', 'Widespread damage.'],
  [Infinity, 'Hurricane force', 'Devastation.'],
];

const beaufortFor = (ms) => {
  const found = BEAUFORT.findIndex((row) => ms < row[0]);
  const index = found === -1 ? BEAUFORT.length - 1 : found;
  return { force: index, label: BEAUFORT[index][1], note: BEAUFORT[index][2] };
};

const weatherKind = (id) => {
  const n = Number(id || 800);
  if (n >= 200 && n < 300) return 'storm';
  if (n >= 300 && n < 400) return 'drizzle';
  if (n >= 500 && n < 600) return 'rain';
  if (n >= 600 && n < 700) return 'snow';
  if (n >= 700 && n < 800) return 'mist';
  if (n === 800) return 'clear';
  if (n === 801 || n === 802) return 'partly';
  return 'cloud';
};

const isNightTime = (current) => {
  if (!current) return false;
  const sunrise = current.sys && current.sys.sunrise;
  const sunset = current.sys && current.sys.sunset;
  if (!sunrise || !sunset) {
    const icon = (current.weather && current.weather[0] && current.weather[0].icon) || '';
    return String(icon).endsWith('n');
  }
  return current.dt < sunrise || current.dt > sunset;
};

const hazardFor = (current) => {
  if (!current) return null;
  const id = Number((current.weather && current.weather[0] && current.weather[0].id) || 800);
  const gust = (current.wind && (current.wind.gust || current.wind.speed)) || 0;
  if (id >= 900) return { tone: PALETTE.red, kind: 'extreme', text: 'Severe weather reported. Avoid travel if you can.' };
  if (id >= 200 && id < 300) return { tone: PALETTE.red, kind: 'storm', text: 'Thunderstorms nearby. Stay indoors.' };
  if (id >= 502 && id < 600) return { tone: PALETTE.amber, kind: 'rain', text: 'Heavy rain. Localised flooding possible.' };
  if (id >= 600 && id < 700) return { tone: PALETTE.amber, kind: 'snow', text: 'Snow. Roads may be slippery.' };
  if (id >= 700 && id < 800) return { tone: PALETTE.amber, kind: 'mist', text: 'Low visibility. Take care on the road.' };
  if (gust >= 17) return { tone: PALETTE.amber, kind: 'wind', text: 'Strong winds. Secure anything loose outside.' };
  return null;
};

const SAFETY_TIPS = {
  extreme: [
    'Follow instructions from local emergency services.',
    'Stay away from windows, trees and temporary structures.',
    'Keep a charged phone, torch and water within reach.',
  ],
  storm: [
    'Move inside a substantial building or a hard-topped vehicle.',
    'Avoid open ground, water and isolated tall objects.',
    'Unplug sensitive electronics.',
    'Wait 30 minutes after the last thunder before going out.',
  ],
  rain: [
    'Never drive through standing water of unknown depth.',
    'Allow double the usual stopping distance.',
    'Move valuables off ground floors if water is rising.',
  ],
  snow: [
    'Bridges and shaded surfaces freeze first.',
    'Walk with short, flat-footed steps on ice.',
    'Clear exhaust pipes of accumulated snow.',
  ],
  mist: [
    'Use dipped headlights, not full beam.',
    'Increase following distance and slow down early.',
    'Watch for pedestrians and cyclists in low contrast light.',
  ],
  wind: [
    'Secure bins, furniture and anything on balconies.',
    'Park away from trees, scaffolding and hoardings.',
    'Expect sudden gusts on exposed bridges and ridges.',
  ],
};

const AIR_BANDS = [
  { label: 'Good', note: 'Ideal for outdoor activity.' },
  { label: 'Fair', note: 'Acceptable for most people.' },
  { label: 'Moderate', note: 'Sensitive groups should take it easy outdoors.' },
  { label: 'Poor', note: 'Limit prolonged outdoor effort.' },
  { label: 'Very poor', note: 'Best to stay indoors where you can.' },
];

const POLLUTANTS = [
  { key: 'pm2_5', label: 'PM2.5', limit: 25, note: 'Fine particles reach deep into the lungs.' },
  { key: 'pm10', label: 'PM10', limit: 50, note: 'Coarse dust from roads, soil and construction.' },
  { key: 'o3', label: 'Ozone', limit: 100, note: 'Peaks on sunny afternoons.' },
  { key: 'no2', label: 'NO₂', limit: 40, note: 'Traffic and combustion marker.' },
  { key: 'so2', label: 'SO₂', limit: 20, note: 'Industry and fuel sulphur.' },
  { key: 'co', label: 'CO', limit: 10000, note: 'Incomplete combustion, odourless.' },
];

/* ═══ 6 · Sun and moon, computed on device ═════════════════════════════ */

const RAD = Math.PI / 180;
const sinDeg = (d) => Math.sin(d * RAD);
const cosDeg = (d) => Math.cos(d * RAD);
const asinDeg = (x) => Math.asin(clamp(x, -1, 1)) / RAD;
const acosDeg = (x) => Math.acos(clamp(x, -1, 1)) / RAD;
const toJulian = (ms) => ms / 86400000 + 2440587.5;
const fromJulian = (j) => (j - 2440587.5) * 86400;

const solarTimes = (nowMs, tzSeconds, lat, lon) => {
  const dayNumber = Math.round(toJulian(nowMs + tzSeconds * 1000) - 2451545.0 + 0.0008);
  const meanTime = dayNumber - lon / 360;
  const anomaly = (357.5291 + 0.98560028 * meanTime) % 360;
  const equation = 1.9148 * sinDeg(anomaly) + 0.02 * sinDeg(2 * anomaly) + 0.0003 * sinDeg(3 * anomaly);
  const ecliptic = (anomaly + equation + 180 + 102.9372) % 360;
  const transit = 2451545.0 + meanTime + 0.0053 * sinDeg(anomaly) - 0.0069 * sinDeg(2 * ecliptic);
  const sinDeclination = sinDeg(ecliptic) * sinDeg(23.4397);
  const declination = asinDeg(sinDeclination);

  const pairFor = (angle) => {
    const cosHourAngle =
      (sinDeg(angle) - sinDeg(lat) * sinDeclination) / (cosDeg(lat) * cosDeg(declination));
    if (!Number.isFinite(cosHourAngle) || cosHourAngle > 1 || cosHourAngle < -1) return null;
    const hourAngle = acosDeg(cosHourAngle);
    return { rise: fromJulian(transit - hourAngle / 360), set: fromJulian(transit + hourAngle / 360) };
  };

  return {
    noon: fromJulian(transit),
    official: pairFor(-0.833),
    civil: pairFor(-6),
    nautical: pairFor(-12),
    astronomical: pairFor(-18),
    declination,
  };
};

const moonPhase = (ms) => {
  const cycle = 29.530588853;
  const reference = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  const fraction = ((((ms / 86400000 - reference) / cycle) % 1) + 1) % 1;
  const names = [
    'New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
    'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent',
  ];
  return {
    name: names[Math.round(fraction * 8) % 8],
    lit: Math.round(((1 - Math.cos(2 * Math.PI * fraction)) / 2) * 100),
    age: Math.round(fraction * cycle),
  };
};

/* ═══ 7 · Storage ══════════════════════════════════════════════════════ */

const memoryStore = new Map();

const Storage = {
  async read(key, fallback) {
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      }
      // const raw = await AsyncStorage.getItem(key);
      const raw = memoryStore.get(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  },
  async write(key, value) {
    try {
      const raw = JSON.stringify(value);
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(key, raw);
        return;
      }
      // await AsyncStorage.setItem(key, raw);
      memoryStore.set(key, raw);
    } catch (error) {
      /* persistence is best effort */
    }
  },
};

/* ═══ 8 · Network ══════════════════════════════════════════════════════ */

class ApiError extends Error {
  constructor(message, code, retriable) {
    super(message);
    this.name = 'ApiError';
    this.code = code || 'unknown';
    this.retriable = Boolean(retriable);
  }
}

const makeUrl = (path, params) => {
  const query = Object.keys(params)
    .concat(['appid'])
    .map((key) => {
      const value = key === 'appid' ? CONFIG.apiKey : params[key];
      return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    })
    .join('&');
  return `${CONFIG.baseUrl}${path}?${query}`;
};

const errorForStatus = (status, body) => {
  if (status === 401) return new ApiError('API key rejected. New keys take up to 2 hours to activate.', 'auth');
  if (status === 404) return new ApiError('That place could not be found.', 'notfound');
  if (status === 429) return new ApiError('Rate limit reached. Try again in a minute.', 'rate', true);
  if (status >= 500) return new ApiError('Weather service is unavailable.', 'server', true);
  return new ApiError((body && body.message) || `Request failed (${status}).`, 'http');
};

const fetchJson = async (url, outerControllerSignal) => {
  const inner = createController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    if (inner) inner.abort();
  }, CONFIG.timeoutMs);

  const relay = () => {
    if (inner) inner.abort();
  };

  const canListen =
    outerControllerSignal && inner && typeof outerControllerSignal.addEventListener === 'function';

  if (canListen) {
    if (outerControllerSignal.aborted) inner.abort();
    else outerControllerSignal.addEventListener('abort', relay);
  }

  let response;
  try {
    response = await fetch(url, inner ? { signal: inner.signal } : undefined);
  } catch (error) {
    if (outerControllerSignal && outerControllerSignal.aborted) throw new ApiError('Cancelled.', 'abort');
    if (timedOut) throw new ApiError('The request timed out.', 'timeout', true);
    throw new ApiError('No connection. Check your network.', 'network', true);
  } finally {
    clearTimeout(timer);
    if (canListen && typeof outerControllerSignal.removeEventListener === 'function') {
      outerControllerSignal.removeEventListener('abort', relay);
    }
  }

  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    body = null;
  }

  if (!response.ok) throw errorForStatus(response.status, body);
  if (!body) throw new ApiError('Unreadable response from the service.', 'parse', true);
  return body;
};

const fetchWithRetry = async (url, signal) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetchJson(url, signal);
    } catch (error) {
      const aborted = signal && signal.aborted;
      if (!error.retriable || attempt >= CONFIG.retries || aborted) throw error;
      await delay(600 * Math.pow(2, attempt));
    }
  }
};

const responseCache = new Map();
const pendingRequests = new Map();

const apiGet = async (path, params, options) => {
  const opts = options || {};
  const key = makeUrl(path, params);
  const hit = responseCache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;

  if (hit && age < CONFIG.cacheMs && !opts.force) return { data: hit.data, at: hit.at, stale: false };
  if (pendingRequests.has(key) && !opts.force) return pendingRequests.get(key);

  const task = (async () => {
    try {
      const data = await fetchWithRetry(key, opts.signal);
      const at = Date.now();
      responseCache.set(key, { data, at });
      return { data, at, stale: false };
    } catch (error) {
      if (hit && age < CONFIG.staleMs && error.code !== 'abort') {
        return { data: hit.data, at: hit.at, stale: true };
      }
      throw error;
    } finally {
      pendingRequests.delete(key);
    }
  })();

  pendingRequests.set(key, task);
  return task;
};

/* ═══ 9 · Weather data ═════════════════════════════════════════════════ */

const normalizePlace = (raw, fallbackName) => ({
  key: `${Number(raw.lat).toFixed(3)},${Number(raw.lon).toFixed(3)}`,
  name: raw.name || fallbackName || '',
  state: raw.state || '',
  country: raw.country || '',
  lat: Number(raw.lat),
  lon: Number(raw.lon),
});

const geocode = async (query, signal) => {
  const result = await apiGet('/geo/1.0/direct', { q: query, limit: 6 }, { signal });
  if (!Array.isArray(result.data)) return [];
  const seen = new Set();
  const places = [];
  result.data.forEach((row) => {
    const place = normalizePlace(row, query);
    if (!seen.has(place.key) && Number.isFinite(place.lat) && Number.isFinite(place.lon)) {
      seen.add(place.key);
      places.push(place);
    }
  });
  return places;
};

const resolveTarget = async (target, signal) => {
  if (target && target.lat !== undefined && target.lon !== undefined) {
    return normalizePlace(target, target.name);
  }
  const query = String((target && target.query) || '').trim();
  if (!query) throw new ApiError('Enter a city name.', 'input');
  const found = await geocode(query, signal);
  if (!found.length) throw new ApiError(`Nothing found for “${query}”.`, 'notfound');
  return found[0];
};

const groupDays = (list, tzSeconds) => {
  const buckets = new Map();
  list.forEach((item) => {
    const key = dateKeyOf(item.dt, tzSeconds);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  });

  let entries = Array.from(buckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (entries.length > 5 && entries[0][1].length < 3) entries = entries.slice(1);

  return entries.slice(0, 5).map((entry) => {
    const key = entry[0];
    const items = entry[1];
    const temps = items.map((i) => i.main.temp);
    const midday = items.slice().sort((a, b) => {
      const ha = dateParts(a.dt, tzSeconds).hour;
      const hb = dateParts(b.dt, tzSeconds).hour;
      return Math.abs(ha - 13) - Math.abs(hb - 13);
    })[0];
    const weather = (midday.weather && midday.weather[0]) || {};
    return {
      key,
      items,
      min: Math.min.apply(null, temps),
      max: Math.max.apply(null, temps),
      mean: meanOf(temps),
      pop: maxOf(items.map((i) => i.pop || 0), 0),
      humidity: Math.round(meanOf(items.map((i) => i.main.humidity))),
      wind: maxOf(items.map((i) => (i.wind && i.wind.speed) || 0), 0),
      gust: maxOf(items.map((i) => (i.wind && i.wind.gust) || 0), 0),
      rain: sumOf(items.map((i) => (i.rain && i.rain['3h']) || 0)),
      snow: sumOf(items.map((i) => (i.snow && i.snow['3h']) || 0)),
      clouds: Math.round(meanOf(items.map((i) => (i.clouds && i.clouds.all) || 0))),
      id: weather.id || 800,
      description: weather.description || '',
    };
  });
};

const fetchWeather = async (target, options) => {
  const opts = options || {};
  const place = await resolveTarget(target, opts.signal);
  const coords = { lat: place.lat, lon: place.lon };
  const requestOpts = { signal: opts.signal, force: opts.force };

  const results = await Promise.all([
    apiGet('/data/2.5/weather', Object.assign({}, coords, { units: 'metric', lang: 'en' }), requestOpts),
    apiGet('/data/2.5/forecast', Object.assign({}, coords, { units: 'metric', lang: 'en' }), requestOpts),
  ]);

  const current = results[0].data;
  const forecast = results[1].data;
  const tzSeconds =
    (forecast && forecast.city && forecast.city.timezone) ||
    (current && current.timezone) ||
    0;
  const list = forecast && Array.isArray(forecast.list) ? forecast.list : [];
  const days = groupDays(list, tzSeconds);

  if (!current || !current.main || !days.length) {
    throw new ApiError('No forecast available for this location.', 'empty');
  }

  let air = null;
  try {
    const airResult = await apiGet('/data/2.5/air_pollution', coords, { signal: opts.signal });
    const entry = airResult.data && airResult.data.list && airResult.data.list[0];
    if (entry) {
      air = {
        index: (entry.main && entry.main.aqi) || 1,
        components: entry.components || {},
      };
    }
  } catch (error) {
    air = null;
  }

  return {
    place: Object.assign({}, place, { name: place.name || current.name || 'Unknown' }),
    current,
    list,
    days,
    air,
    tzSeconds,
    at: Math.max(results[0].at, results[1].at),
    stale: Boolean(results[0].stale || results[1].stale),
  };
};

/* One shape for the live observation and for each forecast window. */
const toSlot = (item) => {
  const weather = (item.weather && item.weather[0]) || {};
  return {
    dt: item.dt,
    temp: item.main.temp,
    feels: item.main.feels_like,
    humidity: item.main.humidity,
    pressure: item.main.pressure,
    clouds: (item.clouds && item.clouds.all) || 0,
    visibility: item.visibility === undefined ? 10000 : item.visibility,
    wind: (item.wind && item.wind.speed) || 0,
    gust: (item.wind && item.wind.gust) || null,
    degrees: (item.wind && item.wind.deg) || 0,
    pop: item.pop || 0,
    rain: (item.rain && item.rain['3h']) || 0,
    snow: (item.snow && item.snow['3h']) || 0,
    id: weather.id || 800,
    description: weather.description || '',
  };
};

const toCurrentSlot = (current, list) => {
  const weather = (current.weather && current.weather[0]) || {};
  return {
    dt: current.dt,
    temp: current.main.temp,
    feels: current.main.feels_like,
    humidity: current.main.humidity,
    pressure: current.main.pressure,
    clouds: (current.clouds && current.clouds.all) || 0,
    visibility: current.visibility === undefined ? 10000 : current.visibility,
    wind: (current.wind && current.wind.speed) || 0,
    gust: (current.wind && current.wind.gust) || null,
    degrees: (current.wind && current.wind.deg) || 0,
    pop: (list[0] && list[0].pop) || 0,
    rain: (current.rain && current.rain['1h']) || 0,
    snow: (current.snow && current.snow['1h']) || 0,
    id: weather.id || 800,
    description: weather.description || '',
  };
};

/* ═══ 10 · Hooks ═══════════════════════════════════════════════════════ */

const useIsMounted = () => {
  const ref = useRef(true);
  useEffect(() => {
    ref.current = true;
    return () => {
      ref.current = false;
    };
  }, []);
  return ref;
};

const useDebounce = (value, ms) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
};

const DEFAULT_PREFS = { units: 'metric', use24h: false, motion: true, showHint: true };

const usePreferences = () => {
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);

  useEffect(() => {
    let alive = true;
    Storage.read(STORE_KEYS.prefs, DEFAULT_PREFS).then((stored) => {
      if (alive) setPrefs(Object.assign({}, DEFAULT_PREFS, stored || {}));
    });
    return () => {
      alive = false;
    };
  }, []);

  const updatePrefs = useCallback((patch) => {
    setPrefs((previous) => {
      const next = Object.assign({}, previous, patch);
      Storage.write(STORE_KEYS.prefs, next);
      return next;
    });
  }, []);

  return { prefs, updatePrefs };
};

const useCityLibrary = () => {
  const [saved, setSaved] = useState([]);
  const [recent, setRecent] = useState([]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      Storage.read(STORE_KEYS.saved, []),
      Storage.read(STORE_KEYS.recent, []),
    ]).then((pair) => {
      if (!alive) return;
      setSaved(Array.isArray(pair[0]) ? pair[0] : []);
      setRecent(Array.isArray(pair[1]) ? pair[1] : []);
    });
    return () => {
      alive = false;
    };
  }, []);

  const toggleSaved = useCallback((place) => {
    let added = false;
    setSaved((previous) => {
      const exists = previous.some((item) => item.key === place.key);
      added = !exists;
      const next = exists
        ? previous.filter((item) => item.key !== place.key)
        : [place].concat(previous).slice(0, CONFIG.maxSaved);
      Storage.write(STORE_KEYS.saved, next);
      return next;
    });
    return added;
  }, []);

  const forgetSaved = useCallback((key) => {
    setSaved((previous) => {
      const next = previous.filter((item) => item.key !== key);
      Storage.write(STORE_KEYS.saved, next);
      return next;
    });
  }, []);

  const rememberPlace = useCallback((place) => {
    setRecent((previous) => {
      if (previous.length && previous[0].key === place.key) return previous;
      const next = [place]
        .concat(previous.filter((item) => item.key !== place.key))
        .slice(0, CONFIG.maxRecent);
      Storage.write(STORE_KEYS.recent, next);
      return next;
    });
  }, []);

  const clearLibrary = useCallback(() => {
    setSaved([]);
    setRecent([]);
    Storage.write(STORE_KEYS.saved, []);
    Storage.write(STORE_KEYS.recent, []);
  }, []);

  return { saved, recent, toggleSaved, forgetSaved, rememberPlace, clearLibrary };
};

const useWeatherData = () => {
  const [status, setStatus] = useState('loading');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const mounted = useIsMounted();
  const requestSeq = useRef(0);
  const activeController = useRef(null);
  const activeTarget = useRef({ query: CONFIG.startCity });

  const run = useCallback(
    async (target, mode) => {
      requestSeq.current += 1;
      const id = requestSeq.current;

      if (activeController.current) activeController.current.abort();
      const controller = createController();
      activeController.current = controller;
      if (target) activeTarget.current = target;

      setStatus((previous) => (previous === 'ready' || mode === 'refresh' ? 'refreshing' : 'loading'));
      setError('');

      try {
        const next = await fetchWeather(activeTarget.current, {
          signal: controller ? controller.signal : undefined,
          force: mode === 'refresh',
        });
        if (!mounted.current || id !== requestSeq.current) return;
        setData(next);
        setStatus('ready');
      } catch (failure) {
        if (!mounted.current || id !== requestSeq.current) return;
        if (failure && failure.code === 'abort') return;
        setError((failure && failure.message) || 'Something went wrong.');
        setStatus((previous) => (previous === 'loading' ? 'error' : 'ready'));
      }
    },
    [mounted]
  );

  const loadCity = useCallback((target) => run(target, 'load'), [run]);
  const reload = useCallback(() => run(activeTarget.current, 'refresh'), [run]);
  const dismissError = useCallback(() => setError(''), []);

  useEffect(() => {
    run({ query: CONFIG.startCity }, 'load');
    return () => {
      if (activeController.current) activeController.current.abort();
    };
  }, [run]);

  return { status, data, error, loadCity, reload, dismissError };
};

const useAutocomplete = (text, active) => {
  const debounced = useDebounce(text, CONFIG.debounceMs);
  const [items, setItems] = useState([]);
  const mounted = useIsMounted();

  useEffect(() => {
    const term = debounced.trim();
    if (!active || term.length < 2) {
      setItems([]);
      return undefined;
    }
    const controller = createController();
    geocode(term, controller ? controller.signal : undefined)
      .then((found) => {
        if (mounted.current) setItems(found);
      })
      .catch(() => {
        if (mounted.current) setItems([]);
      });
    return () => {
      if (controller) controller.abort();
    };
  }, [debounced, active, mounted]);

  return items;
};

const useReduceMotion = (motionEnabled) => {
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    let subscription = null;
    try {
      if (AccessibilityInfo && typeof AccessibilityInfo.isReduceMotionEnabled === 'function') {
        const result = AccessibilityInfo.isReduceMotionEnabled();
        if (result && typeof result.then === 'function') {
          result.then((value) => {
            if (alive) setSystemReduced(Boolean(value));
          }).catch(() => {});
        }
      }
      if (AccessibilityInfo && typeof AccessibilityInfo.addEventListener === 'function') {
        subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
          if (alive) setSystemReduced(Boolean(value));
        });
      }
    } catch (error) {
      /* platform without support: keep motion enabled */
    }
    return () => {
      alive = false;
      if (subscription && typeof subscription.remove === 'function') subscription.remove();
    };
  }, []);

  return !motionEnabled || systemReduced;
};

const useLayoutMetrics = () => {
  const { width, height } = useWindowDimensions();
  return useMemo(() => {
    const compact = width < 360;
    const wide = width >= 600;
    return {
      width,
      height,
      compact,
      wide,
      gutter: compact ? SPACE.lg : SPACE.xl,
      factColumns: width < 340 ? 1 : wide ? 3 : 2,
      displaySize: compact ? 58 : wide ? 76 : 68,
      hourWidth: compact ? 60 : 70,
      iconSize: compact ? 50 : 58,
      sheetMaxHeight: Math.round(height * 0.88),
      topInset: Platform.OS === 'ios' ? (height >= 812 ? 48 : 24) : 0,
      dayNameWidth: compact ? 66 : 92,
      dayIconWidth: compact ? 24 : 28,
      dayPopWidth: compact ? 30 : 36,
      dayTempWidth: compact ? 32 : 36,
      barLabelWidth: compact ? 54 : 64,
      barValueWidth: compact ? 70 : 84,
    };
  }, [width, height]);
};

/* Mount → measure → slide in → slide out → unmount. */
const useBottomSheet = (visible, motionOff) => {
  const [mounted, setMounted] = useState(Boolean(visible));
  const [height, setHeight] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  useEffect(() => {
    if (!mounted) return undefined;
    if (visible && height === 0) return undefined;
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: motionOff ? 0 : visible ? 300 : 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start((result) => {
      if (result && result.finished && !visible) {
        setMounted(false);
        setHeight(0);
      }
    });
    return () => animation.stop();
  }, [visible, mounted, height, motionOff, progress]);

  const measure = useCallback((event) => {
    setHeight(event.nativeEvent.layout.height);
  }, []);

  const translateY = useMemo(
    () => progress.interpolate({ inputRange: [0, 1], outputRange: [height || 420, 0] }),
    [progress, height]
  );

  return { mounted, progress, translateY, measure };
};

/* A gentle looping drift: 0 → 1 → 0 forever. Off under Reduce Motion. */
const useDrift = (enabled, duration) => {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) {
      value.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [enabled, duration, value]);
  return value;
};

/* ═══ 11 · Icons drawn from Views ══════════════════════════════════════ */

const CloudParts = (props) => {
  const size = props.size;
  const color = props.color;
  const shift = props.shift || 0;
  const opacity = props.opacity === undefined ? 1 : props.opacity;
  const base = { position: 'absolute', backgroundColor: color, opacity };
  return (
    <React.Fragment>
      <View style={[base, { left: size * 0.14, top: size * (0.3 + shift), width: size * 0.34, height: size * 0.34, borderRadius: size * 0.17 }]} />
      <View style={[base, { left: size * 0.38, top: size * (0.22 + shift), width: size * 0.4, height: size * 0.4, borderRadius: size * 0.2 }]} />
      <View style={[base, { left: size * 0.12, top: size * (0.48 + shift), width: size * 0.74, height: size * 0.22, borderRadius: size * 0.11 }]} />
    </React.Fragment>
  );
};

const SunParts = (props) => {
  const size = props.size;
  const color = props.color;
  const cx = props.cx === undefined ? 0.5 : props.cx;
  const cy = props.cy === undefined ? 0.5 : props.cy;
  const scale = props.scale === undefined ? 1 : props.scale;
  const diameter = size * 0.46 * scale;
  const stroke = Math.max(1.4, size * 0.055);
  return (
    <React.Fragment>
      <View
        style={{
          position: 'absolute',
          left: size * cx - diameter / 2,
          top: size * cy - diameter / 2,
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          borderWidth: stroke,
          borderColor: color,
        }}
      />
      {[0, 90, 180, 270].map((angle) => (
        <View
          key={angle}
          style={{
            position: 'absolute',
            left: size * cx - stroke / 2,
            top: size * cy - diameter * 0.16,
            width: stroke,
            height: diameter * 0.16,
            borderRadius: stroke,
            backgroundColor: color,
            transform: [{ rotate: angle + 'deg' }, { translateY: -(diameter * 0.62) }],
          }}
        />
      ))}
    </React.Fragment>
  );
};

const WeatherIcon = memo((props) => {
  const size = props.size;
  const color = props.color;
  const bg = props.bg;
  const kind = props.kind;
  const night = props.night;
  const stroke = Math.max(1.4, size * 0.055);
  const box = { width: size, height: size };

  if (kind === 'clear' && night) {
    return (
      <View style={box}>
        <View style={{ position: 'absolute', left: size * 0.18, top: size * 0.18, width: size * 0.64, height: size * 0.64, borderRadius: size * 0.32, backgroundColor: color }} />
        <View style={{ position: 'absolute', left: size * 0.36, top: size * 0.06, width: size * 0.64, height: size * 0.64, borderRadius: size * 0.32, backgroundColor: bg }} />
      </View>
    );
  }

  if (kind === 'clear') {
    return (
      <View style={box}>
        <SunParts size={size} color={color} scale={1.1} />
      </View>
    );
  }

  if (kind === 'partly') {
    return (
      <View style={box}>
        {night ? (
          <React.Fragment>
            <View style={{ position: 'absolute', left: size * 0.1, top: size * 0.1, width: size * 0.34, height: size * 0.34, borderRadius: size * 0.17, backgroundColor: color }} />
            <View style={{ position: 'absolute', left: size * 0.2, top: size * 0.03, width: size * 0.34, height: size * 0.34, borderRadius: size * 0.17, backgroundColor: bg }} />
          </React.Fragment>
        ) : (
          <SunParts size={size} color={color} cx={0.3} cy={0.3} scale={0.78} />
        )}
        <CloudParts size={size} color={color} shift={0.14} />
      </View>
    );
  }

  if (kind === 'rain' || kind === 'drizzle' || kind === 'storm' || kind === 'snow') {
    const marks = kind === 'drizzle' ? [0.32, 0.58] : [0.26, 0.47, 0.68];
    return (
      <View style={box}>
        <CloudParts size={size} color={color} shift={-0.12} opacity={0.9} />
        {kind === 'snow' &&
          marks.map((x) => (
            <View key={x} style={{ position: 'absolute', left: size * x, top: size * 0.76, width: size * 0.09, height: size * 0.09, borderRadius: size * 0.05, backgroundColor: color }} />
          ))}
        {(kind === 'rain' || kind === 'drizzle') &&
          marks.map((x) => (
            <View key={x} style={{ position: 'absolute', left: size * x, top: size * 0.72, width: stroke, height: size * (kind === 'drizzle' ? 0.12 : 0.18), borderRadius: stroke, backgroundColor: color, transform: [{ rotate: '16deg' }] }} />
          ))}
        {kind === 'storm' && (
          <React.Fragment>
            <View style={{ position: 'absolute', left: size * 0.44, top: size * 0.66, width: stroke * 1.3, height: size * 0.2, borderRadius: stroke, backgroundColor: color, transform: [{ rotate: '20deg' }] }} />
            <View style={{ position: 'absolute', left: size * 0.52, top: size * 0.78, width: stroke * 1.3, height: size * 0.2, borderRadius: stroke, backgroundColor: color, transform: [{ rotate: '-20deg' }] }} />
          </React.Fragment>
        )}
      </View>
    );
  }

  if (kind === 'mist') {
    return (
      <View style={box}>
        {[0.34, 0.5, 0.66].map((y, index) => (
          <View
            key={y}
            style={{
              position: 'absolute',
              left: size * (index === 1 ? 0.2 : 0.13),
              top: size * y,
              width: size * (index === 1 ? 0.6 : 0.74),
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              opacity: 0.85 - index * 0.12,
            }}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={box}>
      <CloudParts size={size} color={color} />
    </View>
  );
});

/* Hero icon with a slow vertical drift. */
const FloatingIcon = memo((props) => {
  const drift = useDrift(props.enabled, 3200);
  const translateY = useMemo(
    () => drift.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }),
    [drift]
  );
  return (
    <Animated.View style={{ transform: [{ translateY }] }}>
      <WeatherIcon kind={props.kind} night={props.night} size={props.size} color={props.color} bg={props.bg} />
    </Animated.View>
  );
});

/* ═══ 12 · Interface atoms ═════════════════════════════════════════════ */

const Hairline = (props) => (
  <View style={[{ height: HAIRLINE, backgroundColor: PALETTE.hairline }, props.style]} />
);

const LinkButton = (props) => (
  <Pressable
    onPress={props.onPress}
    disabled={props.disabled}
    hitSlop={10}
    accessibilityRole="button"
    accessibilityLabel={props.label}
    style={(state) => [{ opacity: state.pressed || props.disabled ? 0.4 : 1 }, props.style]}
  >
    <Text style={{ color: props.tone || PALETTE.muted, fontSize: 14, fontWeight: '500' }}>
      {props.label}
    </Text>
  </Pressable>
);

/* Invisible until pressed; a quiet scale on touch. */
const TapZone = (props) => (
  <Pressable
    onPress={props.onPress}
    accessibilityRole="button"
    accessibilityLabel={props.label}
    accessibilityHint="Opens a detailed breakdown"
    style={(state) => [
      props.style,
      state.pressed && { backgroundColor: PALETTE.surface, borderRadius: 8, transform: [{ scale: 0.985 }] },
    ]}
  >
    {props.children}
  </Pressable>
);

const Enter = memo((props) => {
  const progress = useRef(new Animated.Value(props.enabled ? 0 : 1)).current;
  const startAt = props.delay || 0;

  useEffect(() => {
    if (!props.enabled) {
      progress.setValue(1);
      return undefined;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 420,
      delay: startAt,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [props.enabled, progress, startAt]);

  const translateY = useMemo(
    () => progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }),
    [progress]
  );

  return (
    <Animated.View style={[props.style, { opacity: progress, transform: [{ translateY }] }]}>
      {props.children}
    </Animated.View>
  );
});

/* A meter that measures itself, then grows left → right. */
const GrowBar = (props) => {
  const [width, setWidth] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const target = clamp(Number(props.ratio) || 0, 0, 1);

  useEffect(() => {
    if (!width) return undefined;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: props.instant ? 0 : 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [width, target, progress, props.instant]);

  const fillWidth = width * target;
  const translateX = useMemo(
    () => progress.interpolate({ inputRange: [0, 1], outputRange: [-fillWidth, 0] }),
    [progress, fillWidth]
  );

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        height: props.height,
        borderRadius: props.height / 2,
        backgroundColor: PALETTE.track,
        overflow: 'hidden',
      }}
    >
      {width > 0 ? (
        <Animated.View
          style={{
            width: fillWidth,
            height: '100%',
            borderRadius: props.height / 2,
            backgroundColor: props.tone || PALETTE.blue,
            transform: [{ translateX }],
          }}
        />
      ) : null}
    </View>
  );
};

const Block = (props) => (
  <View style={{ marginTop: SPACE.xxl }}>
    <Text style={{ color: PALETTE.muted, fontSize: 14, fontWeight: '500', marginBottom: SPACE.lg }}>
      {props.title}
    </Text>
    {props.children}
  </View>
);

const BlockTitle = (props) => (
  <View
    style={{
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginTop: SPACE.xl,
      marginBottom: SPACE.md,
    }}
  >
    <Text style={{ color: PALETTE.muted, fontSize: 13, fontWeight: '500', flex: 1, paddingRight: SPACE.sm }}>
      {props.children}
    </Text>
    {props.hint ? <Text style={{ color: PALETTE.faint, fontSize: 11 }}>{props.hint}</Text> : null}
  </View>
);

const Paragraph = (props) => (
  <Text style={{ color: PALETTE.muted, fontSize: 13, lineHeight: 20, marginTop: SPACE.lg }}>
    {props.children}
  </Text>
);

/* Infographic 1 — a single labelled bar (animated fill). */
const ProgressBar = (props) => (
  <View style={{ marginTop: SPACE.md }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
      <Text style={{ color: PALETTE.muted, fontSize: 13, flex: 1, paddingRight: SPACE.sm }}>{props.label}</Text>
      <Text style={{ color: PALETTE.text, fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] }}>
        {props.value}
      </Text>
    </View>
    <GrowBar ratio={props.ratio} tone={props.tone} height={6} instant={props.instant} />
    {props.hint ? (
      <Text style={{ color: PALETTE.faint, fontSize: 11, marginTop: 6, lineHeight: 16 }}>{props.hint}</Text>
    ) : null}
  </View>
);

/* Infographic 2 — labelled horizontal bars. */
const LabeledBars = (props) => {
  const rows = props.rows || [];
  if (!rows.length) return null;
  const ceiling = Math.max(props.max || 0, maxOf(rows.map((r) => r.value), 0), 0.0001);
  return (
    <View>
      {rows.map((row, index) => (
        <View key={row.label + '-' + index} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ color: PALETTE.muted, fontSize: 12, width: props.ui.barLabelWidth }} numberOfLines={1}>
            {row.label}
          </Text>
          <View
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              backgroundColor: PALETTE.track,
              marginHorizontal: SPACE.sm,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: clamp(row.value / ceiling, 0, 1) * 100 + '%',
                height: '100%',
                backgroundColor: row.color || PALETTE.blue,
                borderRadius: 4,
              }}
            />
            {props.reference ? (
              <View
                style={{
                  position: 'absolute',
                  left: props.reference * 100 + '%',
                  top: 0,
                  bottom: 0,
                  width: 1,
                  backgroundColor: PALETTE.text,
                  opacity: 0.55,
                }}
              />
            ) : null}
          </View>
          <Text
            style={{
              color: PALETTE.text,
              fontSize: 12,
              width: props.ui.barValueWidth,
              textAlign: 'right',
              fontVariant: ['tabular-nums'],
            }}
            numberOfLines={1}
          >
            {row.text}
          </Text>
        </View>
      ))}
    </View>
  );
};

/* Infographic 3 — min to max inside a shared scale. */
const RangeBars = (props) => {
  const rows = props.rows || [];
  if (!rows.length) return null;
  const width = Math.max(1, props.ceiling - props.floor);
  return (
    <View>
      {rows.map((row) => (
        <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7 }}>
          <Text
            style={{ color: row.strong ? PALETTE.text : PALETTE.muted, fontSize: 12, width: props.ui.barLabelWidth + 12 }}
            numberOfLines={1}
          >
            {row.label}
          </Text>
          <Text style={{ color: PALETTE.muted, fontSize: 12, width: props.ui.dayTempWidth, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
            {formatTemp(row.low, props.units)}
          </Text>
          <View
            style={{
              flex: 1,
              height: 6,
              borderRadius: 3,
              backgroundColor: PALETTE.track,
              marginHorizontal: SPACE.sm,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: clamp(((row.low - props.floor) / width) * 100, 0, 100) + '%',
                width: Math.max(5, ((row.high - row.low) / width) * 100) + '%',
                backgroundColor: row.strong ? PALETTE.blue : PALETTE.blueDim,
                borderRadius: 3,
              }}
            />
          </View>
          <Text
            style={{
              color: row.strong ? PALETTE.text : PALETTE.muted,
              fontSize: 12,
              width: props.ui.dayTempWidth,
              textAlign: 'right',
              fontWeight: row.strong ? '600' : '400',
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatTemp(row.high, props.units)}
          </Text>
        </View>
      ))}
    </View>
  );
};

/* Infographic 4 — plain readings. */
const FactGrid = (props) => {
  const items = props.items || [];
  if (!items.length) return null;
  const columns = Math.max(1, props.columns || 2);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {items.map((item) => (
        <View key={item[0]} style={{ width: 100 / columns + '%', paddingVertical: SPACE.md, paddingRight: SPACE.md }}>
          <Text style={{ color: PALETTE.faint, fontSize: 12 }}>{item[0]}</Text>
          <Text style={{ color: PALETTE.text, fontSize: 15, fontWeight: '500', marginTop: 4 }} numberOfLines={1}>
            {item[1]}
          </Text>
        </View>
      ))}
    </View>
  );
};

/* Infographic 5 — label, description, value. */
const DetailRows = (props) => {
  const rows = props.rows || [];
  if (!rows.length) return null;
  return (
    <View>
      {rows.map((row, index) => (
        <View key={row.label + '-' + index}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: SPACE.md }}>
            <View style={{ flex: 1, paddingRight: SPACE.md }}>
              <Text style={{ color: PALETTE.text, fontSize: 14 }}>{row.label}</Text>
              {row.note ? (
                <Text style={{ color: PALETTE.faint, fontSize: 11, marginTop: 2 }}>{row.note}</Text>
              ) : null}
            </View>
            <Text style={{ color: PALETTE.muted, fontSize: 14, fontVariant: ['tabular-nums'] }}>{row.value}</Text>
          </View>
          {index < rows.length - 1 ? <Hairline /> : null}
        </View>
      ))}
    </View>
  );
};

const TipList = (props) => {
  const items = props.items || [];
  if (!items.length) return null;
  return (
    <View>
      {items.map((text) => (
        <View key={text} style={{ flexDirection: 'row', marginTop: SPACE.md }}>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: PALETTE.blue, marginTop: 8, marginRight: SPACE.md }} />
          <Text style={{ color: PALETTE.muted, fontSize: 13, lineHeight: 20, flex: 1 }}>{text}</Text>
        </View>
      ))}
    </View>
  );
};

/* ═══ 13 · Metric detail model ═════════════════════════════════════════ */

const METRIC_TITLES = {
  overview: 'Conditions',
  temperature: 'Temperature',
  feels: 'Feels like',
  humidity: 'Humidity',
  dew: 'Dew point',
  wind: 'Wind',
  gust: 'Gusts',
  pressure: 'Pressure',
  visibility: 'Visibility',
  clouds: 'Cloud cover',
  sun: 'Sun',
  air: 'Air quality',
  hour: 'Hour detail',
  day: 'Day detail',
  hazard: 'Weather notice',
};

const METRIC_SEQUENCE = {
  overview: 'temperature',
  temperature: 'feels',
  feels: 'humidity',
  humidity: 'dew',
  dew: 'wind',
  wind: 'gust',
  gust: 'pressure',
  pressure: 'visibility',
  visibility: 'clouds',
  clouds: 'sun',
  sun: 'air',
  air: 'overview',
  hazard: 'overview',
};

const buildMetricDetail = (selection, context) => {
  const data = context.data;
  const units = context.units;
  const use24h = context.use24h;
  const ui = context.ui;
  const timestamp = context.timestamp;

  const current = data.current;
  const tz = data.tzSeconds;
  const place = data.place;
  const forecastSlots = data.list.slice(0, CONFIG.hourCount).map(toSlot);
  const observation = toCurrentSlot(current, data.list);
  const timeline = [{ label: 'Now', slot: observation }].concat(
    forecastSlots.map((slot) => ({ label: formatHour(slot.dt, tz, use24h), slot }))
  );
  const todayKey = dateKeyOf(current.dt, tz);
  const weekFloor = minOf(data.days.map((d) => d.min));
  const weekCeiling = maxOf(data.days.map((d) => d.max));
  const dewNow = calcDewPoint(observation.temp, observation.humidity);
  const firstDay = data.days[0];

  const barsFromTimeline = (pick, render, extra) =>
    Object.assign(
      {
        rows: timeline.map((entry) => {
          const value = pick(entry.slot);
          return { label: entry.label, value: value, text: render(value) };
        }),
      },
      extra || {}
    );

  const weekRows = (activeKey) =>
    data.days.map((day) => ({
      label: formatDayName(day.key, todayKey),
      low: day.min,
      high: day.max,
      strong: day.key === activeKey,
    }));

  const header = {
    title: METRIC_TITLES[selection.type] || 'Conditions',
    subtitle: place.name + ' · ' + formatClock(current.dt, tz, use24h),
  };

  switch (selection.type) {
    case 'temperature': {
      const temps = timeline.map((entry) => entry.slot.temp);
      return Object.assign({}, header, {
        value: formatTemp(observation.temp, units),
        unit: tempLabel(units),
        caption:
          formatTemp(minOf(temps), units) + ' to ' + formatTemp(maxOf(temps), units) + ' over the next 24 hours',
        rows: {
          title: 'Hour by hour',
          hint: 'air · feels like',
          items: timeline.map((entry) => ({
            label: entry.label,
            note: 'Feels like ' + formatTemp(entry.slot.feels, units),
            value: formatTemp(entry.slot.temp, units),
          })),
        },
        ranges: { title: 'This week', items: weekRows(todayKey), floor: weekFloor, ceiling: weekCeiling },
        note: 'Air temperature is measured in shade, 2 m above ground. A surface in direct sun can read 10–15° higher.',
      });
    }

    case 'feels': {
      const heat = calcHeatIndex(observation.temp, observation.humidity);
      const chill = calcWindChill(observation.temp, observation.wind);
      const gap = observation.feels - observation.temp;
      return Object.assign({}, header, {
        value: formatTemp(observation.feels, units),
        unit: tempLabel(units),
        caption:
          gap === 0
            ? 'Same as the measured air temperature'
            : formatDelta(gap, units) + ' versus the measured air temperature',
        meter: {
          label: 'Difference from air temperature',
          ratio: clamp(Math.abs(gap) / 10, 0, 1),
          value: formatDelta(gap, units),
          hint: 'Scale runs to a 10° difference.',
        },
        rows: {
          title: 'Hour by hour',
          hint: 'feels like · air',
          items: timeline.map((entry) => ({
            label: entry.label,
            note: 'Air ' + formatTemp(entry.slot.temp, units),
            value: formatTemp(entry.slot.feels, units),
          })),
        },
        facts: {
          title: 'What drives it',
          items: [
            ['Wind', toWind(observation.wind, units) + ' ' + windLabel(units)],
            ['Humidity', observation.humidity + '%'],
            ['Heat index', heat === null ? 'Not applicable' : formatTemp(heat, units)],
            ['Wind chill', chill === null ? 'Not applicable' : formatTemp(chill, units)],
          ],
        },
        note: 'Heat index applies above roughly 27°C. Wind chill applies below 10°C with wind over 5 km/h. Outside those ranges the apparent temperature follows the shade reading closely.',
      });
    }

    case 'humidity':
      return Object.assign({}, header, {
        value: String(observation.humidity),
        unit: '%',
        caption: humidityLabel(observation.humidity) + ' · dew point ' + formatTemp(dewNow, units),
        meter: {
          label: 'Relative humidity',
          ratio: observation.humidity / 100,
          value: observation.humidity + '%',
          hint: 'Dry below 30%. Comfortable 30–50%. Humid above 70%.',
        },
        bars: Object.assign({ title: 'Through the day', hint: 'percent' }, barsFromTimeline(
          (slot) => slot.humidity,
          (value) => Math.round(value) + '%',
          { max: 100 }
        )),
        facts: {
          title: 'Readings',
          items: [
            ['Dew point', formatTemp(dewNow, units)],
            ['Gap to saturation', Math.round(observation.temp - dewNow) + '°'],
            ['Comfort', comfortLabel(dewNow)],
            ['Cloud cover', observation.clouds + '%'],
          ],
        },
        note: 'Relative humidity is how close the air is to saturation at its current temperature. Warm air holds more moisture, so the same air reads lower in the afternoon.',
      });

    case 'dew':
      return Object.assign({}, header, {
        value: formatTemp(dewNow, units),
        unit: tempLabel(units),
        caption: comfortLabel(dewNow),
        meter: {
          label: 'Comfort scale',
          ratio: clamp((dewNow + 5) / 33, 0, 1),
          value: comfortLabel(dewNow),
          hint: 'Dry under 10°. Comfortable 10–16°. Humid above 19°. Oppressive above 24°.',
        },
        rows: {
          title: 'Dew point through the day',
          hint: 'dew · air',
          items: timeline.map((entry) => ({
            label: entry.label,
            note: 'Air ' + formatTemp(entry.slot.temp, units),
            value: formatTemp(calcDewPoint(entry.slot.temp, entry.slot.humidity), units),
          })),
        },
        note: 'Dew point is the temperature at which moisture condenses. It measures how much water is actually in the air, which is why it describes comfort better than relative humidity. When it meets the air temperature, expect fog or dew.',
      });

    case 'wind': {
      const scale = beaufortFor(observation.wind);
      const peak = maxOf(forecastSlots.map((slot) => slot.wind), observation.wind);
      const dayPeak = maxOf(firstDay.items.map((item) => (item.wind && item.wind.speed) || 0), 0);
      return Object.assign({}, header, {
        value: String(toWind(observation.wind, units)),
        unit: windLabel(units),
        caption: 'From ' + compassPoint(observation.degrees) + ' · ' + scale.label,
        meter: {
          label: 'Strength on the Beaufort scale',
          ratio: scale.force / 12,
          value: 'Force ' + scale.force + ' of 12',
          hint: scale.note,
        },
        bars: Object.assign({ title: 'Through the day', hint: windLabel(units) }, barsFromTimeline(
          (slot) => toWind(slot.wind, units),
          (value) => String(value),
          { max: toWind(peak, units) }
        )),
        facts: {
          title: 'Readings',
          items: [
            ['Direction', compassPoint(observation.degrees) + ' · ' + Math.round(observation.degrees) + '°'],
            ['Gusts', observation.gust ? toWind(observation.gust, units) + ' ' + windLabel(units) : 'None reported'],
            ['Peak today', toWind(dayPeak, units) + ' ' + windLabel(units)],
            ['Description', scale.label],
          ],
        },
        note: 'Direction is where the air comes from, so a westerly blows from west to east. Sustained speed is a 10-minute average at 10 m; gusts are short peaks.',
      });
    }

    case 'gust': {
      const gustNow = observation.gust === null ? observation.wind : observation.gust;
      const factor = observation.wind > 0.2 ? gustNow / observation.wind : 1;
      const peakSlot = forecastSlots.length
        ? forecastSlots.reduce((best, slot) => {
            const a = best.gust === null ? best.wind : best.gust;
            const b = slot.gust === null ? slot.wind : slot.gust;
            return b > a ? slot : best;
          }, forecastSlots[0])
        : observation;
      const peakValue = maxOf(
        forecastSlots.map((slot) => toWind(slot.gust === null ? slot.wind : slot.gust, units)),
        toWind(gustNow, units)
      );
      return Object.assign({}, header, {
        value: String(toWind(gustNow, units)),
        unit: windLabel(units),
        caption: observation.gust ? factor.toFixed(1) + '× the sustained wind' : 'No separate gust reported',
        meter: {
          label: 'Gust factor',
          ratio: clamp((factor - 1) / 1.5, 0, 1),
          value: factor.toFixed(1) + '×',
          hint: 'Above 1.5× means turbulent air — typical near buildings, hills or storms.',
        },
        bars: {
          title: 'Gusts through the day',
          hint: windLabel(units),
          max: peakValue,
          rows: timeline.map((entry) => {
            const value = toWind(entry.slot.gust === null ? entry.slot.wind : entry.slot.gust, units);
            return { label: entry.label, value: value, text: String(value) };
          }),
        },
        facts: {
          title: 'Peak window',
          items: [
            ['Strongest', toWind(peakSlot.gust === null ? peakSlot.wind : peakSlot.gust, units) + ' ' + windLabel(units)],
            ['Around', formatHour(peakSlot.dt, tz, use24h)],
            ['Direction then', compassPoint(peakSlot.degrees)],
            ['Sustained now', toWind(observation.wind, units) + ' ' + windLabel(units)],
          ],
        },
        note: 'Plan exposed routes around the peak window rather than the average.',
      });
    }

    case 'pressure': {
      const upcoming = data.list.slice(0, 2).map((item) => item.main.pressure);
      const change = upcoming.length ? meanOf(upcoming) - observation.pressure : 0;
      const trend = change > 1.2 ? 'Rising' : change < -1.2 ? 'Falling' : 'Steady';
      const meaning =
        change > 1.2
          ? 'Settling conditions likely over the next few hours.'
          : change < -1.2
          ? 'Deterioration possible — cloud and wind often follow.'
          : 'Little change expected in the near term.';
      return Object.assign({}, header, {
        value: toPressure(observation.pressure, units),
        unit: pressureLabel(units),
        caption: trend + ' · ' + (change >= 0 ? '+' : '') + change.toFixed(1) + ' hPa over 3–6 h',
        meter: {
          label: 'Position on the pressure scale',
          ratio: clamp((observation.pressure - 960) / 90, 0, 1),
          value: Math.round(observation.pressure) + ' hPa',
          hint: 'Low under 1000. Fair 1013–1025. High above 1025.',
        },
        bars: {
          title: 'Through the day',
          hint: 'hPa · scale 960–1050',
          max: 90,
          rows: timeline.map((entry) => ({
            label: entry.label,
            value: clamp(entry.slot.pressure - 960, 0, 90),
            text: String(Math.round(entry.slot.pressure)),
          })),
        },
        facts: {
          title: 'Context',
          items: [
            ['Sea-level standard', '1013 hPa'],
            ['Departure', (observation.pressure - 1013 >= 0 ? '+' : '') + Math.round(observation.pressure - 1013) + ' hPa'],
            ['3-hour change', (change >= 0 ? '+' : '') + change.toFixed(1) + ' hPa'],
            ['Trend', trend],
          ],
        },
        note: meaning + ' Pressure is reduced to sea level so stations at different altitudes compare fairly. A fall of 3 hPa in three hours usually precedes wind and rain.',
      });
    }

    case 'visibility': {
      const km = observation.visibility / 1000;
      return Object.assign({}, header, {
        value: toDistance(observation.visibility, units),
        unit: distanceLabel(units),
        caption: visibilityLabel(km) + ' visibility',
        meter: {
          label: 'Range',
          ratio: clamp(km / 12, 0, 1),
          value: km.toFixed(1) + ' km',
          hint: 'Fog under 1 km. Mist 1–2. Haze 2–4. Clear above 4.',
        },
        bars: {
          title: 'Through the day',
          hint: 'km',
          max: 12,
          rows: timeline.map((entry) => ({
            label: entry.label,
            value: entry.slot.visibility / 1000,
            text: (entry.slot.visibility / 1000).toFixed(1),
          })),
        },
        facts: {
          title: 'What reduces it',
          items: [
            ['Humidity', observation.humidity + '%'],
            ['Dew gap', Math.round(observation.temp - dewNow) + '°'],
            ['Cloud', observation.clouds + '%'],
            ['Precipitation', observation.rain || observation.snow ? 'Active' : 'None'],
          ],
        },
        note: 'Visibility is the distance at which a dark object can be recognised against the sky. When the temperature falls to the dew point, water condenses into droplets and the range collapses — that is fog forming.',
      });
    }

    case 'clouds':
      return Object.assign({}, header, {
        value: String(observation.clouds),
        unit: '%',
        caption: cloudLabel(observation.id, observation.clouds),
        meter: {
          label: 'Sky covered',
          ratio: observation.clouds / 100,
          value: observation.clouds + '%',
          hint: 100 - observation.clouds + '% open sky right now.',
        },
        bars: Object.assign({ title: 'Through the day', hint: 'percent' }, barsFromTimeline(
          (slot) => slot.clouds,
          (value) => Math.round(value) + '%',
          { max: 100 }
        )),
        facts: {
          title: 'Readings',
          items: [
            ['Open sky', 100 - observation.clouds + '%'],
            ['Description', cloudLabel(observation.id, observation.clouds)],
            ['Humidity', observation.humidity + '%'],
            ['Rain chance', Math.round(observation.pop * 100) + '%'],
          ],
        },
        note: 'Cloud cover is the fraction of sky obscured, reported in oktas by observers and modelled as a percentage. Broken cloud means light will change quickly.',
      });

    case 'sun': {
      const solar = solarTimes(timestamp, tz, place.lat, place.lon);
      const sunrise = (current.sys && current.sys.sunrise) || (solar.official && solar.official.rise) || null;
      const sunset = (current.sys && current.sys.sunset) || (solar.official && solar.official.set) || null;
      const nowSeconds = timestamp / 1000;
      const daylight = sunrise !== null && sunset !== null ? sunset - sunrise : null;
      const above = sunrise !== null && sunset !== null && nowSeconds >= sunrise && nowSeconds <= sunset;
      const elapsed = daylight ? clamp((nowSeconds - sunrise) / daylight, 0, 1) : 0;
      const moon = moonPhase(timestamp);
      const timeRow = (label, value, note) => ({
        label: label,
        note: note,
        value: value ? formatClock(value, tz, use24h) : 'Not today',
      });
      return Object.assign({}, header, {
        value: daylight ? formatDuration(daylight) : '—',
        unit: 'of daylight',
        caption: above ? formatDuration(sunset - nowSeconds) + ' remaining today' : 'The sun is below the horizon',
        meter: {
          label: 'Daylight elapsed',
          ratio: elapsed,
          value: Math.round(elapsed * 100) + '%',
          hint:
            sunrise && sunset
              ? formatClock(sunrise, tz, use24h) + ' to ' + formatClock(sunset, tz, use24h)
              : 'No sunrise or sunset at this latitude today.',
        },
        rows: {
          title: 'Times',
          items: [
            timeRow('Astronomical dawn', solar.astronomical && solar.astronomical.rise, 'Sky begins to brighten'),
            timeRow('Nautical dawn', solar.nautical && solar.nautical.rise, 'Horizon becomes visible'),
            timeRow('Civil dawn', solar.civil && solar.civil.rise, 'Enough light to be outdoors'),
            timeRow('Sunrise', sunrise, 'Upper limb clears the horizon'),
            timeRow('Solar noon', solar.noon, 'Sun at its highest'),
            timeRow('Sunset', sunset, 'Upper limb drops below'),
            timeRow('Civil dusk', solar.civil && solar.civil.set, 'Street lighting needed'),
            timeRow('Nautical dusk', solar.nautical && solar.nautical.set, 'Horizon lost'),
            timeRow('Astronomical dusk', solar.astronomical && solar.astronomical.set, 'Full darkness'),
          ],
        },
        facts: {
          title: 'Tonight',
          items: [
            ['Moon', moon.name],
            ['Illuminated', moon.lit + '%'],
            ['Lunar day', moon.age + ' of 29'],
            ['Solar declination', solar.declination.toFixed(1) + '°'],
          ],
        },
        note:
          'Sunrise and sunset come from the station report. Twilight times are computed from solar geometry for ' +
          place.lat.toFixed(2) + '°, ' + place.lon.toFixed(2) +
          '°, accurate to about a minute and ignoring local terrain.',
      });
    }

    case 'air': {
      if (!data.air) {
        return Object.assign({}, header, {
          value: '—',
          caption: 'No air-quality station reported for this location.',
          note: 'Air quality comes from a separate model and is not available everywhere. Everything else on this screen is unaffected.',
        });
      }
      const band = AIR_BANDS[clamp(data.air.index - 1, 0, 4)];
      const rows = POLLUTANTS.map((item) => {
        const value = Number(data.air.components[item.key]) || 0;
        return {
          label: item.label,
          value: clamp(value / item.limit, 0, 2),
          text: value.toFixed(1) + ' / ' + item.limit,
          color: value > item.limit ? PALETTE.red : PALETTE.blue,
        };
      });
      const worst = POLLUTANTS.reduce((best, item) => {
        const a = (Number(data.air.components[best.key]) || 0) / best.limit;
        const b = (Number(data.air.components[item.key]) || 0) / item.limit;
        return b > a ? item : best;
      }, POLLUTANTS[0]);
      const worstValue = Number(data.air.components[worst.key]) || 0;
      return Object.assign({}, header, {
        value: String(data.air.index),
        unit: 'of 5',
        caption: band.label + ' · ' + band.note,
        meter: {
          label: 'Index',
          ratio: data.air.index / 5,
          value: band.label,
          hint: '1 Good · 2 Fair · 3 Moderate · 4 Poor · 5 Very poor',
          tone: data.air.index >= 4 ? PALETTE.red : data.air.index === 3 ? PALETTE.amber : PALETTE.blue,
        },
        bars: { title: 'Pollutants against reference limits', hint: 'µg/m³', rows: rows, max: 2, reference: 0.5 },
        facts: {
          title: 'Summary',
          items: [
            ['Dominant', worst.label],
            ['Versus limit', Math.round((worstValue / worst.limit) * 100) + '%'],
            ['Band', band.label],
            ['Index', data.air.index + ' / 5'],
          ],
        },
        note: worst.note + ' The tick on each bar marks the reference limit; bars run to twice that value. Limits are indicative WHO and EU guideline levels, not legal thresholds.',
      });
    }

    case 'hour': {
      const index = selection.index;
      const slot = index < 0 ? observation : forecastSlots[index];
      if (!slot) {
        return Object.assign({}, header, { value: '—', caption: 'That hour is no longer in the model run.' });
      }
      const label = index < 0 ? 'Now' : formatHour(slot.dt, tz, use24h);
      const dayTemps = firstDay.items.map((item) => item.main.temp);
      const dayLow = minOf(dayTemps, slot.temp);
      const dayHigh = maxOf(dayTemps, slot.temp + 1);
      const lastIndex = Math.min(CONFIG.hourCount, data.list.length) - 1;
      return Object.assign({}, header, {
        subtitle: place.name + ' · ' + label,
        value: formatTemp(slot.temp, units),
        unit: tempLabel(units),
        caption: titleize(slot.description) + ' · feels like ' + formatTemp(slot.feels, units),
        nav: [
          { label: 'Earlier', disabled: index <= -1, target: { type: 'hour', index: index - 1 } },
          { label: 'Later', disabled: index >= lastIndex, target: { type: 'hour', index: index + 1 } },
        ],
        meter: {
          label: 'Where this hour sits today',
          ratio: clamp((slot.temp - dayLow) / Math.max(1, dayHigh - dayLow), 0, 1),
          value: formatTemp(slot.temp, units),
          hint: 'Today runs from ' + formatTemp(dayLow, units) + ' to ' + formatTemp(dayHigh, units) + '.',
        },
        facts: {
          title: 'Full breakdown',
          items: [
            ['Versus now', index < 0 ? '—' : formatDelta(slot.temp - observation.temp, units)],
            ['Humidity', slot.humidity + '%'],
            ['Dew point', formatTemp(calcDewPoint(slot.temp, slot.humidity), units)],
            ['Wind', toWind(slot.wind, units) + ' ' + windLabel(units)],
            ['Direction', compassPoint(slot.degrees) + ' · ' + Math.round(slot.degrees) + '°'],
            ['Gusts', slot.gust ? toWind(slot.gust, units) + ' ' + windLabel(units) : 'None'],
            ['Pressure', toPressure(slot.pressure, units) + ' ' + pressureLabel(units)],
            ['Cloud cover', slot.clouds + '%'],
            ['Visibility', toDistance(slot.visibility, units) + ' ' + distanceLabel(units)],
            ['Rain chance', Math.round(slot.pop * 100) + '%'],
            ['Rain volume', slot.rain.toFixed(1) + ' mm'],
            ['Snow volume', slot.snow.toFixed(1) + ' cm'],
          ],
        },
        bars: {
          title: 'Rain chance across the day',
          hint: 'percent',
          max: 100,
          rows: forecastSlots.map((item, i) => ({
            label: formatHour(item.dt, tz, use24h),
            value: Math.round(item.pop * 100),
            text: Math.round(item.pop * 100) + '%',
            color: i === index ? PALETTE.blue : PALETTE.blueDim,
          })),
        },
        note: 'Forecast slots are three-hour model windows. Volume is the total expected inside the window; the chance is the probability of any measurable fall at the point.',
      });
    }

    case 'day': {
      const found = data.days.findIndex((day) => day.key === selection.key);
      const index = found < 0 ? 0 : found;
      const day = data.days[index];
      if (!day) return Object.assign({}, header, { value: '—', caption: 'That day is no longer in the model run.' });
      return Object.assign({}, header, {
        subtitle: place.name + ' · ' + formatDayName(day.key, todayKey) + ', ' + formatDate(day.key),
        value: formatTemp(day.max, units) + ' / ' + formatTemp(day.min, units),
        caption: titleize(day.description),
        nav: [
          { label: 'Previous day', disabled: index <= 0, target: { type: 'day', key: data.days[Math.max(0, index - 1)].key } },
          { label: 'Next day', disabled: index >= data.days.length - 1, target: { type: 'day', key: data.days[Math.min(data.days.length - 1, index + 1)].key } },
        ],
        rows: {
          title: 'Across the day',
          hint: 'temperature · rain chance',
          items: day.items.map((item) => ({
            label: formatHour(item.dt, tz, use24h),
            note: Math.round((item.pop || 0) * 100) + '% rain chance',
            value: formatTemp(item.main.temp, units),
          })),
        },
        facts: {
          title: 'Day totals',
          items: [
            ['Mean', formatTemp(day.mean, units)],
            ['Versus today', index === 0 ? '—' : formatDelta(day.mean - firstDay.mean, units)],
            ['Rain', day.rain.toFixed(1) + ' mm'],
            ['Snow', day.snow.toFixed(1) + ' cm'],
            ['Peak wind', toWind(day.wind, units) + ' ' + windLabel(units)],
            ['Peak gust', day.gust ? toWind(day.gust, units) + ' ' + windLabel(units) : 'None'],
            ['Humidity', day.humidity + '%'],
            ['Cloud', day.clouds + '%'],
          ],
        },
        ranges: { title: 'Against the rest of the week', items: weekRows(day.key), floor: weekFloor, ceiling: weekCeiling },
        note:
          'Built from ' + day.items.length +
          ' three-hour windows in local time. Days near the end of the model run use fewer windows, so totals there are a floor rather than a complete estimate.',
      });
    }

    case 'hazard': {
      const hazard = hazardFor(current);
      const kind = (hazard && hazard.kind) || 'wind';
      const affected = forecastSlots.filter((slot) => {
        const slotKind = weatherKind(slot.id);
        if (kind === 'wind') return (slot.gust || slot.wind) >= 14;
        if (kind === 'rain') return slotKind === 'rain' || slotKind === 'storm';
        if (kind === 'snow') return slotKind === 'snow';
        if (kind === 'mist') return slotKind === 'mist' || slot.visibility < 4000;
        return slotKind === kind;
      });
      return Object.assign({}, header, {
        value: titleize(kind === 'mist' ? 'Visibility' : kind === 'storm' ? 'Thunder' : kind),
        caption: (hazard && hazard.text) || 'Conditions are currently settled.',
        facts: {
          title: 'Readings behind this notice',
          items: [
            ['Conditions', titleize(observation.description)],
            ['Wind', toWind(observation.wind, units) + ' ' + windLabel(units)],
            ['Gusts', observation.gust ? toWind(observation.gust, units) + ' ' + windLabel(units) : 'None'],
            ['Visibility', toDistance(observation.visibility, units) + ' ' + distanceLabel(units)],
            ['Rain rate', observation.rain.toFixed(1) + ' mm/h'],
            ['Snow rate', observation.snow.toFixed(1) + ' cm/h'],
          ],
        },
        rows: affected.length
          ? {
              title: 'Hours to watch',
              items: affected.map((slot) => ({
                label: formatHour(slot.dt, tz, use24h),
                value: titleize(slot.description),
              })),
            }
          : null,
        tips: { title: 'Precautions', items: SAFETY_TIPS[kind] || SAFETY_TIPS.wind },
        note: affected.length
          ? 'This is derived from the live observation, not an official warning. Always follow your national meteorological service and local emergency services.'
          : 'Nothing in the next 24 hours matches this hazard. The notice is based on the current observation only. Always follow official warnings.',
      });
    }

    default: {
      const scale = beaufortFor(observation.wind);
      return Object.assign({}, header, {
        value: formatTemp(observation.temp, units),
        unit: tempLabel(units),
        caption: titleize(observation.description) + ' · feels like ' + formatTemp(observation.feels, units),
        rows: {
          title: 'Next 24 hours',
          hint: 'temperature · rain chance',
          items: timeline.map((entry) => ({
            label: entry.label,
            note: Math.round(entry.slot.pop * 100) + '% rain chance',
            value: formatTemp(entry.slot.temp, units),
          })),
        },
        bars: Object.assign({ title: 'Rain chance', hint: 'percent' }, barsFromTimeline(
          (slot) => Math.round(slot.pop * 100),
          (value) => value + '%',
          { max: 100 }
        )),
        facts: {
          title: 'Right now',
          items: [
            ['Humidity', observation.humidity + '%'],
            ['Wind', toWind(observation.wind, units) + ' ' + windLabel(units) + ' ' + compassPoint(observation.degrees)],
            ['Pressure', toPressure(observation.pressure, units) + ' ' + pressureLabel(units)],
            ['Cloud cover', observation.clouds + '%'],
            ['Visibility', toDistance(observation.visibility, units) + ' ' + distanceLabel(units)],
            ['Conditions', scale.label],
          ],
        },
        note: 'The coming hours come from the model run closest to this location. Readings on the main screen are the observed station values.',
      });
    }
  }
};

/* ═══ 14 · Metric sheet ════════════════════════════════════════════════ */

const MetricSheet = (props) => {
  const selection = props.selection;
  const data = props.data;
  const visible = Boolean(selection && data);
  const sheet = useBottomSheet(visible, props.motionOff);

  const scrollRef = useRef(null);
  const scrollOffset = useRef(new Animated.Value(0)).current;
  const [headerHeight, setHeaderHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [timestamp] = useState(() => Date.now());
  const signature = selection ? selection.type + ':' + (selection.index !== undefined ? selection.index : selection.key || '') : '';
  const lastSignature = useRef(signature);

  useEffect(() => {
    if (signature !== lastSignature.current) {
      lastSignature.current = signature;
      scrollOffset.setValue(0);
      if (scrollRef.current && typeof scrollRef.current.scrollTo === 'function') {
        scrollRef.current.scrollTo({ y: 0, animated: false });
      }
    }
  }, [signature, scrollOffset]);

  const maxScroll = Math.max(1, contentHeight - viewportHeight);
  const thumbHeight = clamp(
    viewportHeight * (viewportHeight / Math.max(contentHeight, 1)),
    24,
    Math.max(24, viewportHeight)
  );
  const thumbTravel = Math.max(0, viewportHeight - thumbHeight);
  const thumbY = useMemo(
    () => scrollOffset.interpolate({ inputRange: [0, maxScroll], outputRange: [0, thumbTravel], extrapolate: 'clamp' }),
    [scrollOffset, maxScroll, thumbTravel]
  );
  const handleScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: scrollOffset } } }], { useNativeDriver: true }),
    [scrollOffset]
  );

  if (!sheet.mounted || !selection || !data) return null;

  const model = buildMetricDetail(selection, {
    data: data,
    units: props.units,
    use24h: props.use24h,
    ui: props.ui,
    timestamp: timestamp,
  });

  const nextType = selection.type === 'air' && !data.air ? 'overview' : METRIC_SEQUENCE[selection.type];
  const scrollCeiling = Math.max(160, props.ui.sheetMaxHeight - headerHeight - 4);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={props.onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: PALETTE.scrim, opacity: sheet.progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={props.onClose} accessibilityLabel="Close details" />
        </Animated.View>

        <Animated.View
          onLayout={sheet.measure}
          style={{
            backgroundColor: PALETTE.surface,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            maxHeight: props.ui.sheetMaxHeight,
            transform: [{ translateY: sheet.translateY }],
            overflow: 'hidden',
          }}
        >
          <View
            onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
            style={{ paddingHorizontal: props.ui.gutter, paddingTop: SPACE.lg, paddingBottom: SPACE.md }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: SPACE.lg }}>
                <Text style={{ color: PALETTE.text, fontSize: 18, fontWeight: '600' }}>{model.title}</Text>
                <Text style={{ color: PALETTE.faint, fontSize: 12, marginTop: 3 }} numberOfLines={1}>
                  {model.subtitle}
                </Text>
              </View>
              <LinkButton label="Done" onPress={props.onClose} tone={PALETTE.blue} />
            </View>
            <Hairline style={{ marginTop: SPACE.md }} />
          </View>

          <View>
            <ScrollView
              ref={scrollRef}
              onScroll={handleScroll}
              scrollEventThrottle={16}
              onContentSizeChange={(width, height) => setContentHeight(height)}
              onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
              showsVerticalScrollIndicator={false}
              bounces={false}
              nestedScrollEnabled
              style={{ maxHeight: scrollCeiling }}
              contentContainerStyle={{ paddingHorizontal: props.ui.gutter, paddingBottom: SPACE.xl }}
            >
              <Enter enabled={!props.motionOff} key={signature}>
                {model.nav ? (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACE.lg }}>
                    {model.nav.map((item) => (
                      <LinkButton
                        key={item.label}
                        label={item.label}
                        disabled={item.disabled}
                        onPress={() => props.onNavigate(item.target)}
                        tone={PALETTE.blue}
                      />
                    ))}
                  </View>
                ) : null}

                <View style={{ marginTop: SPACE.lg }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <Text
                      style={{
                        color: PALETTE.text,
                        fontSize: props.ui.compact ? 42 : 50,
                        fontWeight: '200',
                        letterSpacing: -1.5,
                        fontVariant: ['tabular-nums'],
                        includeFontPadding: false,
                      }}
                    >
                      {model.value}
                    </Text>
                    {model.unit ? (
                      <Text style={{ color: PALETTE.muted, fontSize: 16, fontWeight: '500', marginLeft: 6, marginBottom: 8 }}>
                        {model.unit}
                      </Text>
                    ) : null}
                  </View>
                  {model.caption ? (
                    <Text style={{ color: PALETTE.muted, fontSize: 14, marginTop: SPACE.xs, lineHeight: 20 }}>
                      {model.caption}
                    </Text>
                  ) : null}
                </View>

                {model.meter ? (
                  <View>
                    <BlockTitle>{model.meter.label}</BlockTitle>
                    <ProgressBar
                      label={model.meter.label}
                      ratio={model.meter.ratio}
                      value={model.meter.value}
                      hint={model.meter.hint}
                      tone={model.meter.tone}
                      instant={props.motionOff}
                    />
                  </View>
                ) : null}

                {model.bars ? (
                  <View>
                    <BlockTitle hint={model.bars.hint}>{model.bars.title}</BlockTitle>
                    <LabeledBars rows={model.bars.rows} max={model.bars.max} reference={model.bars.reference} ui={props.ui} />
                  </View>
                ) : null}

                {model.ranges ? (
                  <View>
                    <BlockTitle hint="low · high">{model.ranges.title}</BlockTitle>
                    <RangeBars
                      rows={model.ranges.items}
                      floor={model.ranges.floor}
                      ceiling={model.ranges.ceiling}
                      units={props.units}
                      ui={props.ui}
                    />
                  </View>
                ) : null}

                {model.rows ? (
                  <View>
                    <BlockTitle hint={model.rows.hint}>{model.rows.title}</BlockTitle>
                    <DetailRows rows={model.rows.items} />
                  </View>
                ) : null}

                {model.facts ? (
                  <View>
                    <BlockTitle>{model.facts.title}</BlockTitle>
                    <FactGrid items={model.facts.items} columns={2} />
                  </View>
                ) : null}

                {model.tips ? (
                  <View>
                    <BlockTitle>{model.tips.title}</BlockTitle>
                    <TipList items={model.tips.items} />
                  </View>
                ) : null}

                {model.note ? <Paragraph>{model.note}</Paragraph> : null}

                <Hairline style={{ marginTop: SPACE.xl }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACE.lg }}>
                  <Text style={{ color: PALETTE.faint, fontSize: 12 }}>
                    {data.stale ? 'Saved data' : 'Updated ' + formatAgo(data.at)}
                  </Text>
                  {nextType ? (
                    <LinkButton
                      label={'Next: ' + METRIC_TITLES[nextType]}
                      onPress={() => props.onNavigate({ type: nextType })}
                      tone={PALETTE.blue}
                    />
                  ) : null}
                </View>
              </Enter>
            </ScrollView>

            {contentHeight > viewportHeight + 4 && viewportHeight > 0 ? (
              <View
                pointerEvents="none"
                style={{ position: 'absolute', right: 4, top: 4, bottom: 4, width: 3, borderRadius: 2, backgroundColor: PALETTE.track }}
              >
                <Animated.View
                  style={{ width: 3, height: thumbHeight, borderRadius: 2, backgroundColor: PALETTE.blueDim, transform: [{ translateY: thumbY }] }}
                />
              </View>
            ) : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

/* ═══ 15 · Main screen sections ════════════════════════════════════════ */

/* Two slow, barely-there glows drifting behind everything. */
const AmbientGlow = (props) => {
  const first = useDrift(props.enabled, 24000);
  const second = useDrift(props.enabled, 30000);
  const firstX = useMemo(() => first.interpolate({ inputRange: [0, 1], outputRange: [-28, 28] }), [first]);
  const secondX = useMemo(() => second.interpolate({ inputRange: [0, 1], outputRange: [24, -24] }), [second]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View
        style={{
          position: 'absolute',
          top: -150,
          left: -90,
          width: 380,
          height: 380,
          borderRadius: 190,
          backgroundColor: PALETTE.blue,
          opacity: 0.05,
          transform: [{ translateX: firstX }],
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          top: 140,
          right: -130,
          width: 320,
          height: 320,
          borderRadius: 160,
          backgroundColor: PALETTE.blue,
          opacity: 0.032,
          transform: [{ translateX: secondX }],
        }}
      />
    </View>
  );
};

const UpdatedLine = memo((props) => {
  const [, forceTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => forceTick((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Text style={{ color: PALETTE.faint, fontSize: 12, marginTop: 4 }}>
      {props.stale ? 'Offline · saved data' : 'Updated ' + formatAgo(props.at)}
      {' · '}
      {formatClock(Math.floor(Date.now() / 1000), props.tzSeconds, props.use24h)} local
    </Text>
  );
});

const CurrentBlock = memo((props) => {
  const data = props.data;
  const current = data.current;
  const today = data.days[0];
  const weather = (current.weather && current.weather[0]) || {};

  const underline = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (props.motionOff) {
      underline.setValue(1);
      return undefined;
    }
    underline.setValue(0);
    const animation = Animated.timing(underline, {
      toValue: 1,
      duration: 1000,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [underline, props.motionOff]);
  const underlineScale = useMemo(
    () => underline.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
    [underline]
  );

  return (
    <View style={{ marginTop: SPACE.xl, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
      <TapZone
        onPress={() => props.onOpen({ type: 'overview' })}
        label={'Current conditions, ' + formatTemp(current.main.temp, props.units) + ', ' + (weather.description || '')}
        style={{ flex: 1, paddingRight: SPACE.lg, paddingVertical: SPACE.xs }}
      >
        <Text
          style={{
            color: PALETTE.text,
            fontSize: props.ui.displaySize,
            fontWeight: '200',
            letterSpacing: -2,
            fontVariant: ['tabular-nums'],
            includeFontPadding: false,
          }}
        >
          {toTemp(current.main.temp, props.units) + '°'}
        </Text>
        <Animated.View
          style={{
            width: 48,
            height: 2,
            borderRadius: 1,
            backgroundColor: PALETTE.blue,
            marginTop: SPACE.xs,
            transform: [{ scaleX: underlineScale }],
          }}
        />
        <Text style={{ color: PALETTE.text, fontSize: 17, fontWeight: '500', marginTop: SPACE.sm }}>
          {titleize(weather.description)}
        </Text>
        <Text style={{ color: PALETTE.muted, fontSize: 14, marginTop: 6 }}>
          {'Feels like ' + formatTemp(current.main.feels_like, props.units) +
            ' · H ' + formatTemp(today.max, props.units) +
            ' · L ' + formatTemp(today.min, props.units)}
        </Text>
      </TapZone>

      <View style={{ alignItems: 'center', paddingTop: SPACE.sm }}>
        <TapZone onPress={() => props.onOpen({ type: 'temperature' })} label="Temperature detail" style={{ padding: SPACE.xs }}>
          <FloatingIcon
            kind={weatherKind(weather.id)}
            night={isNightTime(current)}
            size={props.ui.iconSize}
            color={PALETTE.text}
            bg={PALETTE.bg}
            enabled={!props.motionOff}
          />
        </TapZone>
        <LinkButton
          label={props.saved ? 'Saved' : 'Save'}
          onPress={props.onSave}
          tone={props.saved ? PALETTE.blue : PALETTE.muted}
          style={{ marginTop: SPACE.md }}
        />
      </View>
    </View>
  );
});

const HazardBlock = memo((props) => {
  if (!props.hazard) return null;
  return (
    <TapZone
      onPress={() => props.onOpen({ type: 'hazard' })}
      label={'Weather notice: ' + props.hazard.text}
      style={{ marginTop: SPACE.xl }}
    >
      <View style={{ borderLeftWidth: 2, borderLeftColor: props.hazard.tone, paddingLeft: SPACE.md, paddingVertical: SPACE.xs }}>
        <Text style={{ color: PALETTE.text, fontSize: 14, lineHeight: 20 }}>{props.hazard.text}</Text>
      </View>
    </TapZone>
  );
});

const HourStrip = memo((props) => {
  const data = props.data;
  const slots = data.list.slice(0, CONFIG.hourCount);
  const currentWeather = (data.current.weather && data.current.weather[0]) || {};
  return (
    <Block title="Next 24 hours">
      <Hairline />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: SPACE.md }}>
        <TapZone
          onPress={() => props.onOpen({ type: 'hour', index: -1 })}
          label="Current hour detail"
          style={{ width: props.ui.hourWidth, alignItems: 'center', marginRight: SPACE.sm, paddingVertical: SPACE.sm }}
        >
          <Text style={{ color: PALETTE.blue, fontSize: 13, fontWeight: '500' }}>Now</Text>
          <View style={{ marginVertical: SPACE.md }}>
            <FloatingIcon
              kind={weatherKind(currentWeather.id)}
              night={isNightTime(data.current)}
              size={24}
              color={PALETTE.text}
              bg={PALETTE.bg}
              enabled={!props.motionOff}
            />
          </View>
          <Text style={{ color: PALETTE.text, fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'] }}>
            {formatTemp(data.current.main.temp, props.units)}
          </Text>
          <Text style={{ color: PALETTE.faint, fontSize: 11, marginTop: 6 }}>{data.current.main.humidity + '%'}</Text>
        </TapZone>

        {slots.map((item, index) => {
          const hour = dateParts(item.dt, data.tzSeconds).hour;
          const weather = (item.weather && item.weather[0]) || {};
          const pop = Math.round((item.pop || 0) * 100);
          return (
            <TapZone
              key={item.dt}
              onPress={() => props.onOpen({ type: 'hour', index: index })}
              label={formatHour(item.dt, data.tzSeconds, props.use24h) + ', ' + formatTemp(item.main.temp, props.units) + ', ' + (weather.description || '')}
              style={{ width: props.ui.hourWidth, alignItems: 'center', marginRight: SPACE.sm, paddingVertical: SPACE.sm }}
            >
              <Text style={{ color: PALETTE.muted, fontSize: 13 }}>
                {formatHour(item.dt, data.tzSeconds, props.use24h)}
              </Text>
              <View style={{ marginVertical: SPACE.md }}>
                <WeatherIcon kind={weatherKind(weather.id)} night={hour < 6 || hour >= 19} size={24} color={PALETTE.muted} bg={PALETTE.bg} />
              </View>
              <Text style={{ color: PALETTE.text, fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'] }}>
                {formatTemp(item.main.temp, props.units)}
              </Text>
              <Text style={{ color: pop >= 30 ? PALETTE.blue : PALETTE.faint, fontSize: 11, marginTop: 6 }}>{pop + '%'}</Text>
            </TapZone>
          );
        })}
      </ScrollView>
      <Hairline />
    </Block>
  );
});

const ForecastBlock = memo((props) => {
  const data = props.data;
  const floor = minOf(data.days.map((day) => day.min));
  const ceiling = maxOf(data.days.map((day) => day.max));
  const width = Math.max(1, ceiling - floor);
  const todayKey = dateKeyOf(data.current.dt, data.tzSeconds);

  return (
    <Block title="5-day forecast">
      <Hairline />
      {data.days.map((day, index) => (
        <View key={day.key}>
          <TapZone
            onPress={() => props.onOpen({ type: 'day', key: day.key })}
            label={formatDayName(day.key, todayKey) + ', high ' + formatTemp(day.max, props.units) + ', low ' + formatTemp(day.min, props.units)}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: SPACE.md }}
          >
            <Text style={{ color: PALETTE.text, fontSize: 15, width: props.ui.dayNameWidth }} numberOfLines={1}>
              {formatDayName(day.key, todayKey)}
            </Text>
            <View style={{ width: props.ui.dayIconWidth, alignItems: 'center' }}>
              <WeatherIcon kind={weatherKind(day.id)} night={false} size={22} color={PALETTE.muted} bg={PALETTE.bg} />
            </View>
            <Text
              style={{
                color: day.pop >= 0.3 ? PALETTE.blue : PALETTE.faint,
                fontSize: 12,
                width: props.ui.dayPopWidth,
                textAlign: 'center',
              }}
            >
              {Math.round(day.pop * 100) + '%'}
            </Text>
            <Text style={{ color: PALETTE.muted, fontSize: 15, width: props.ui.dayTempWidth, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
              {formatTemp(day.min, props.units)}
            </Text>
            <View
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: PALETTE.track,
                marginHorizontal: SPACE.sm,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: clamp(((day.min - floor) / width) * 100, 0, 100) + '%',
                  width: Math.max(6, ((day.max - day.min) / width) * 100) + '%',
                  borderRadius: 2,
                  backgroundColor: PALETTE.blue,
                }}
              />
            </View>
            <Text
              style={{
                color: PALETTE.text,
                fontSize: 15,
                fontWeight: '500',
                width: props.ui.dayTempWidth,
                textAlign: 'right',
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatTemp(day.max, props.units)}
            </Text>
          </TapZone>
          {index < data.days.length - 1 ? <Hairline /> : null}
        </View>
      ))}
      <Hairline />
    </Block>
  );
});

const ReadingBlock = memo((props) => {
  const current = props.data.current;
  const dew = calcDewPoint(current.main.temp, current.main.humidity);
  const windSpeed = (current.wind && current.wind.speed) || 0;
  const windDegrees = (current.wind && current.wind.deg) || 0;
  const gust = current.wind && current.wind.gust;
  const items = [
    ['Feels like', formatTemp(current.main.feels_like, props.units), 'feels'],
    ['Humidity', current.main.humidity + '%', 'humidity'],
    ['Wind', toWind(windSpeed, props.units) + ' ' + windLabel(props.units) + ' ' + compassPoint(windDegrees), 'wind'],
    ['Pressure', toPressure(current.main.pressure, props.units) + ' ' + pressureLabel(props.units), 'pressure'],
    ['Visibility', toDistance(current.visibility || 0, props.units) + ' ' + distanceLabel(props.units), 'visibility'],
    ['Cloud cover', ((current.clouds && current.clouds.all) || 0) + '%', 'clouds'],
    ['Dew point', formatTemp(dew, props.units) + ' · ' + comfortLabel(dew), 'dew'],
    ['Gusts', gust ? toWind(gust, props.units) + ' ' + windLabel(props.units) : 'None reported', 'gust'],
  ];

  return (
    <Block title="Details">
      <Hairline />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {items.map((item) => (
          <TapZone
            key={item[0]}
            onPress={() => props.onOpen({ type: item[2] })}
            label={item[0] + ', ' + item[1]}
            style={{ width: 100 / props.ui.factColumns + '%', paddingVertical: SPACE.lg, paddingRight: SPACE.md }}
          >
            <Text style={{ color: PALETTE.faint, fontSize: 12 }}>{item[0]}</Text>
            <Text style={{ color: PALETTE.text, fontSize: 16, fontWeight: '500', marginTop: 5 }} numberOfLines={1}>
              {item[1]}
            </Text>
          </TapZone>
        ))}
      </View>
      <Hairline />
    </Block>
  );
});

const SunBlock = memo((props) => {
  const current = props.data.current;
  const sunrise = current.sys && current.sys.sunrise;
  const sunset = current.sys && current.sys.sunset;
  if (!sunrise || !sunset) return null;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const ratio = clamp((nowSeconds - sunrise) / Math.max(1, sunset - sunrise), 0, 1);
  const daytime = nowSeconds >= sunrise && nowSeconds <= sunset;

  return (
    <Block title="Sun">
      <TapZone
        onPress={() => props.onOpen({ type: 'sun' })}
        label={'Sun, sunrise ' + formatClock(sunrise, props.data.tzSeconds, props.use24h) + ', sunset ' + formatClock(sunset, props.data.tzSeconds, props.use24h)}
        style={{ paddingVertical: SPACE.sm }}
      >
        <GrowBar
          ratio={ratio}
          height={4}
          tone={PALETTE.blue}
          instant={props.motionOff}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACE.md }}>
          <Text style={{ color: PALETTE.muted, fontSize: 14 }}>
            {'Sunrise ' + formatClock(sunrise, props.data.tzSeconds, props.use24h)}
          </Text>
          <Text style={{ color: PALETTE.faint, fontSize: 13 }}>{formatDuration(sunset - sunrise)}</Text>
          <Text style={{ color: PALETTE.muted, fontSize: 14 }}>
            {'Sunset ' + formatClock(sunset, props.data.tzSeconds, props.use24h)}
          </Text>
        </View>
      </TapZone>
    </Block>
  );
});

const AirBlock = memo((props) => {
  if (!props.air) return null;
  const band = AIR_BANDS[clamp(props.air.index - 1, 0, 4)];
  const pm = Number(props.air.components.pm2_5);
  return (
    <Block title="Air quality">
      <TapZone onPress={() => props.onOpen({ type: 'air' })} label={'Air quality, ' + band.label} style={{ paddingVertical: SPACE.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Text style={{ color: PALETTE.text, fontSize: 16, fontWeight: '500' }}>{band.label}</Text>
          {Number.isFinite(pm) ? (
            <Text style={{ color: PALETTE.faint, fontSize: 12 }}>{'PM2.5 ' + pm.toFixed(1) + ' µg/m³'}</Text>
          ) : null}
        </View>
        <GrowBar
          ratio={props.air.index / 5}
          height={4}
          tone={props.air.index >= 4 ? PALETTE.red : props.air.index === 3 ? PALETTE.amber : PALETTE.blue}
          instant={props.motionOff}
        />
        <Text style={{ color: PALETTE.muted, fontSize: 13, marginTop: SPACE.md }}>{band.note}</Text>
      </TapZone>
    </Block>
  );
});

const LoadingBlock = (props) => (
  <View style={{ marginTop: SPACE.xl }}>
    <View style={{ height: props.ui.displaySize * 0.9, width: '55%', backgroundColor: PALETTE.surface, borderRadius: 8 }} />
    <View style={{ height: 16, width: '40%', backgroundColor: PALETTE.surface, borderRadius: 6, marginTop: SPACE.lg }} />
    <View style={{ height: 14, width: '65%', backgroundColor: PALETTE.surface, borderRadius: 6, marginTop: SPACE.md }} />
    <View style={{ height: 96, backgroundColor: PALETTE.surface, borderRadius: 8, marginTop: SPACE.xxl }} />
    <View style={{ height: 180, backgroundColor: PALETTE.surface, borderRadius: 8, marginTop: SPACE.xl }} />
    <Text style={{ color: PALETTE.faint, fontSize: 13, marginTop: SPACE.xl }}>Loading forecast…</Text>
  </View>
);

const FailureBlock = (props) => (
  <View style={{ marginTop: SPACE.xxl }}>
    <Text style={{ color: PALETTE.text, fontSize: 17, fontWeight: '500' }}>Couldn’t load the forecast</Text>
    <Text style={{ color: PALETTE.muted, fontSize: 14, lineHeight: 21, marginTop: SPACE.sm }}>{props.message}</Text>
    <LinkButton label="Try again" onPress={props.onRetry} tone={PALETTE.blue} style={{ marginTop: SPACE.lg, alignSelf: 'flex-start' }} />
  </View>
);

/* Toast that slides up when a message appears. */
const ToastNotice = memo((props) => {
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    rise.setValue(0);
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [rise, props.text]);
  const translateY = useMemo(
    () => rise.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }),
    [rise]
  );
  const opacity = useMemo(
    () => rise.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
    [rise]
  );
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: props.gutter,
        right: props.gutter,
        bottom: SPACE.xl,
        backgroundColor: PALETTE.surface,
        borderWidth: HAIRLINE,
        borderColor: PALETTE.hairline,
        borderRadius: 10,
        paddingVertical: SPACE.md,
        paddingHorizontal: SPACE.lg,
        opacity: opacity,
        transform: [{ translateY }],
      }}
    >
      <Text style={{ color: PALETTE.muted, fontSize: 13 }}>{props.text}</Text>
    </Animated.View>
  );
});

/* ═══ 16 · Preferences ═════════════════════════════════════════════════ */

const ChoiceRow = (props) => (
  <View style={{ flexDirection: 'row' }}>
    {props.options.map((option) => {
      const active = option.key === props.value;
      return (
        <Pressable
          key={option.key}
          onPress={() => props.onChange(option.key)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          accessibilityLabel={option.label}
          style={(state) => ({ marginLeft: SPACE.lg, opacity: state.pressed ? 0.5 : 1 })}
        >
          <Text style={{ color: active ? PALETTE.text : PALETTE.faint, fontSize: 14, fontWeight: active ? '600' : '400' }}>
            {option.label}
          </Text>
          <View style={{ height: 2, backgroundColor: active ? PALETTE.blue : 'transparent', marginTop: 4, borderRadius: 1 }} />
        </Pressable>
      );
    })}
  </View>
);

const PreferenceRow = (props) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACE.lg }}>
    <Text style={{ color: PALETTE.text, fontSize: 15, flex: 1, paddingRight: SPACE.md }}>{props.label}</Text>
    {props.children}
  </View>
);

const PreferencesSheet = (props) => {
  const sheet = useBottomSheet(props.visible, props.motionOff);
  if (!sheet.mounted) return null;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={props.onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: PALETTE.scrim, opacity: sheet.progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={props.onClose} accessibilityLabel="Close settings" />
        </Animated.View>

        <Animated.View
          onLayout={sheet.measure}
          style={{
            backgroundColor: PALETTE.surface,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            paddingHorizontal: props.ui.gutter,
            paddingTop: SPACE.lg,
            paddingBottom: SPACE.xxl,
            maxHeight: props.ui.sheetMaxHeight,
            transform: [{ translateY: sheet.translateY }],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACE.sm }}>
            <Text style={{ color: PALETTE.text, fontSize: 18, fontWeight: '600' }}>Settings</Text>
            <LinkButton label="Done" onPress={props.onClose} tone={PALETTE.blue} />
          </View>

          <Hairline />
          <PreferenceRow label="Units">
            <ChoiceRow
              options={[{ key: 'metric', label: '°C' }, { key: 'imperial', label: '°F' }]}
              value={props.prefs.units}
              onChange={(units) => props.onChange({ units: units })}
            />
          </PreferenceRow>
          <Hairline />
          <PreferenceRow label="Time">
            <ChoiceRow
              options={[{ key: '12', label: '12h' }, { key: '24', label: '24h' }]}
              value={props.prefs.use24h ? '24' : '12'}
              onChange={(key) => props.onChange({ use24h: key === '24' })}
            />
          </PreferenceRow>
          <Hairline />
          <PreferenceRow label="Transitions">
            <Switch
              value={props.prefs.motion}
              onValueChange={(motion) => props.onChange({ motion: motion })}
              trackColor={{ true: PALETTE.blue, false: PALETTE.track }}
              thumbColor={Platform.OS === 'android' ? PALETTE.bg : undefined}
              accessibilityLabel="Interface transitions"
            />
          </PreferenceRow>
          <Hairline />
          <PreferenceRow label="Tap hint">
            <Switch
              value={props.prefs.showHint}
              onValueChange={(showHint) => props.onChange({ showHint: showHint })}
              trackColor={{ true: PALETTE.blue, false: PALETTE.track }}
              thumbColor={Platform.OS === 'android' ? PALETTE.bg : undefined}
              accessibilityLabel="Show the tap hint"
            />
          </PreferenceRow>
          <Hairline />

          <LinkButton
            label="Clear saved and recent cities"
            onPress={props.onClear}
            tone={PALETTE.red}
            style={{ marginTop: SPACE.xl, alignSelf: 'flex-start' }}
          />

          <Text style={{ color: PALETTE.faint, fontSize: 12, lineHeight: 18, marginTop: SPACE.xl }}>
            Data from OpenWeatherMap, cached for 10 minutes. The last good response is shown when you’re offline.
            Twilight and moon figures are computed on device.
          </Text>
        </Animated.View>
      </View>
    </Modal>
  );
};

/* ═══ 17 · Screen ══════════════════════════════════════════════════════ */

const STAGGER = [0, 60, 120, 180, 240, 300, 360, 420];

const AtmosScreen = () => {
  const ui = useLayoutMetrics();
  const prefsState = usePreferences();
  const prefs = prefsState.prefs;
  const library = useCityLibrary();
  const weather = useWeatherData();
  const motionOff = useReduceMotion(prefs.motion);

  const [query, setQuery] = useState(CONFIG.startCity);
  const [searchFocused, setSearchFocused] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState('');
  const lastPlaceKey = useRef(null);
  const blurTimer = useRef(null);

  const suggestions = useAutocomplete(query, searchFocused);
  const data = weather.data;

  useEffect(() => {
    if (!data) return;
    library.rememberPlace(data.place);
    setQuery(data.place.name);
    if (lastPlaceKey.current !== data.place.key) {
      lastPlaceKey.current = data.place.key;
      setSelection(null);
    }
  }, [data, library.rememberPlace]);

  useEffect(() => {
    if (!weather.error) return;
    setNotice(weather.error);
    weather.dismissError();
  }, [weather.error, weather.dismissError]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
  }, []);

  const openMetric = useCallback((target) => {
    Keyboard.dismiss();
    setSearchFocused(false);
    setPrefsOpen(false);
    setSelection(target);
  }, []);

  const runSearch = useCallback(() => {
    const term = query.trim();
    if (!term) return;
    Keyboard.dismiss();
    setSearchFocused(false);
    weather.loadCity({ query: term });
  }, [query, weather.loadCity]);

  const choosePlace = useCallback(
    (place) => {
      Keyboard.dismiss();
      setSearchFocused(false);
      setQuery(place.name);
      weather.loadCity(place);
    },
    [weather.loadCity]
  );

  const handleSave = useCallback(() => {
    if (!data) return;
    const added = library.toggleSaved(data.place);
    setNotice(added ? data.place.name + ' saved' : data.place.name + ' removed');
  }, [data, library.toggleSaved]);

  const handleBlur = useCallback(() => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    blurTimer.current = setTimeout(() => setSearchFocused(false), 160);
  }, []);

  const chips = useMemo(() => {
    const savedRows = library.saved.map((place) => Object.assign({}, place, { isSaved: true }));
    const recentRows = library.recent.filter((place) => !library.saved.some((item) => item.key === place.key));
    return savedRows.concat(recentRows).slice(0, 8);
  }, [library.saved, library.recent]);

  const isSaved = Boolean(data && library.saved.some((place) => place.key === data.place.key));
  const busy = weather.status === 'loading' || weather.status === 'refreshing';
  const hazard = hazardFor(data ? data.current : null);

  return (
    <View style={{ flex: 1, backgroundColor: PALETTE.bg }}>
      <StatusBar barStyle="light-content" backgroundColor={PALETTE.bg} translucent={false} />

      <AmbientGlow enabled={!motionOff} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: ui.gutter,
          paddingTop: ui.topInset + SPACE.lg,
          paddingBottom: SPACE.xxl * 2,
          width: '100%',
          maxWidth: CONFIG.maxContentWidth,
          alignSelf: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={weather.status === 'refreshing' && Boolean(data)}
            onRefresh={weather.reload}
            tintColor={PALETTE.muted}
            colors={[PALETTE.blue]}
            progressBackgroundColor={PALETTE.surface}
          />
        }
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: SPACE.lg }}>
            <Text style={{ color: PALETTE.text, fontSize: 24, fontWeight: '600', letterSpacing: -0.4 }} numberOfLines={1}>
              {data ? data.place.name : 'Weather'}
            </Text>
            {data ? (
              <UpdatedLine at={data.at} tzSeconds={data.tzSeconds} use24h={prefs.use24h} stale={data.stale} />
            ) : (
              <Text style={{ color: PALETTE.faint, fontSize: 12, marginTop: 4 }}>Loading location…</Text>
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 4 }}>
            {busy && data ? (
              <ActivityIndicator size="small" color={PALETTE.muted} style={{ marginRight: SPACE.lg }} />
            ) : (
              <LinkButton label="Refresh" onPress={weather.reload} style={{ marginRight: SPACE.lg }} />
            )}
            <LinkButton label="Settings" onPress={() => setPrefsOpen(true)} />
          </View>
        </View>

        <View style={{ marginTop: SPACE.xl, zIndex: 20 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={runSearch}
            onFocus={() => setSearchFocused(true)}
            onBlur={handleBlur}
            placeholder="Search for a city"
            placeholderTextColor={PALETTE.faint}
            selectionColor={PALETTE.blue}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="words"
            accessibilityLabel="Search for a city"
            style={Object.assign(
              {
                color: PALETTE.text,
                fontSize: 16,
                paddingVertical: SPACE.md,
                borderBottomWidth: HAIRLINE,
                borderBottomColor: searchFocused ? PALETTE.blue : PALETTE.hairline,
              },
              Platform.OS === 'web' ? { outlineStyle: 'none' } : null
            )}
          />

          {searchFocused && suggestions.length ? (
            <View
              style={{
                position: 'absolute',
                top: 48,
                left: 0,
                right: 0,
                backgroundColor: PALETTE.surface,
                borderRadius: 10,
                borderWidth: HAIRLINE,
                borderColor: PALETTE.hairline,
                overflow: 'hidden',
                elevation: 8,
                shadowColor: '#000',
                shadowOpacity: 0.35,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 8 },
              }}
            >
              {suggestions.map((item, index) => (
                <Pressable
                  key={item.key}
                  onPress={() => choosePlace(item)}
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  style={(state) => ({
                    paddingVertical: SPACE.md,
                    paddingHorizontal: SPACE.lg,
                    backgroundColor: state.pressed ? PALETTE.bg : 'transparent',
                    borderTopWidth: index === 0 ? 0 : HAIRLINE,
                    borderTopColor: PALETTE.hairline,
                  })}
                >
                  <Text style={{ color: PALETTE.text, fontSize: 15 }}>{item.name}</Text>
                  <Text style={{ color: PALETTE.faint, fontSize: 12, marginTop: 2 }}>
                    {[item.state, item.country].filter(Boolean).join(', ')}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {chips.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: SPACE.lg }}
            keyboardShouldPersistTaps="handled"
          >
            {chips.map((place) => (
              <Pressable
                key={place.key}
                onPress={() => choosePlace(place)}
                onLongPress={place.isSaved ? () => library.forgetSaved(place.key) : undefined}
                accessibilityRole="button"
                accessibilityLabel={'Open ' + place.name}
                style={(state) => ({
                  paddingHorizontal: SPACE.md,
                  paddingVertical: 7,
                  borderRadius: 8,
                  marginRight: SPACE.sm,
                  backgroundColor: data && place.key === data.place.key ? PALETTE.surface : 'transparent',
                  borderWidth: HAIRLINE,
                  borderColor: data && place.key === data.place.key ? PALETTE.hairline : 'transparent',
                  opacity: state.pressed ? 0.5 : 1,
                })}
              >
                <Text style={{ color: place.isSaved ? PALETTE.text : PALETTE.muted, fontSize: 13 }}>{place.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {!data ? (
          weather.status === 'error' ? (
            <FailureBlock message={weather.error || 'The service is unreachable.'} onRetry={weather.reload} />
          ) : (
            <LoadingBlock ui={ui} />
          )
        ) : (
          <React.Fragment>
            {prefs.showHint ? (
              <Enter enabled={!motionOff} delay={STAGGER[0]}>
                <Text style={{ color: PALETTE.faint, fontSize: 12, marginTop: SPACE.lg }}>
                  Tap any reading below for a closer look.
                </Text>
              </Enter>
            ) : null}
            <Enter enabled={!motionOff} delay={STAGGER[0]}>
              <CurrentBlock
                data={data}
                units={prefs.units}
                ui={ui}
                saved={isSaved}
                onSave={handleSave}
                onOpen={openMetric}
                motionOff={motionOff}
              />
            </Enter>
            <Enter enabled={!motionOff} delay={STAGGER[1]}>
              <HazardBlock hazard={hazard} onOpen={openMetric} />
            </Enter>
            <Enter enabled={!motionOff} delay={STAGGER[2]}>
              <HourStrip data={data} units={prefs.units} use24h={prefs.use24h} ui={ui} onOpen={openMetric} motionOff={motionOff} />
            </Enter>
            <Enter enabled={!motionOff} delay={STAGGER[3]}>
              <ForecastBlock data={data} units={prefs.units} ui={ui} onOpen={openMetric} />
            </Enter>
            <Enter enabled={!motionOff} delay={STAGGER[4]}>
              <ReadingBlock data={data} units={prefs.units} ui={ui} onOpen={openMetric} />
            </Enter>
            <Enter enabled={!motionOff} delay={STAGGER[5]}>
              <SunBlock data={data} use24h={prefs.use24h} onOpen={openMetric} motionOff={motionOff} />
            </Enter>
            <Enter enabled={!motionOff} delay={STAGGER[6]}>
              <AirBlock air={data.air} onOpen={openMetric} motionOff={motionOff} />
            </Enter>
          </React.Fragment>
        )}

        <Text style={{ color: PALETTE.faint, fontSize: 12, marginTop: SPACE.xxl }}>
          {'Data from OpenWeatherMap' +
            (data ? ' · ' + data.place.lat.toFixed(2) + ', ' + data.place.lon.toFixed(2) : '')}
        </Text>
      </ScrollView>

      {notice ? <ToastNotice key={notice} text={notice} gutter={ui.gutter} /> : null}

      <MetricSheet
        selection={selection}
        onClose={() => setSelection(null)}
        onNavigate={setSelection}
        data={data}
        units={prefs.units}
        use24h={prefs.use24h}
        ui={ui}
        motionOff={motionOff}
      />

      <PreferencesSheet
        visible={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        prefs={prefs}
        onChange={prefsState.updatePrefs}
        onClear={() => {
          library.clearLibrary();
          setNotice('Saved and recent cities cleared');
        }}
        ui={ui}
        motionOff={motionOff}
      />
    </View>
  );
};

/* ═══ 18 · Boundary ════════════════════════════════════════════════════ */

class AtmosBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failure: null, attempt: 0 };
    this.reset = this.reset.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { failure: error };
  }

  reset() {
    this.setState((previous) => ({ failure: null, attempt: previous.attempt + 1 }));
  }

  render() {
    if (!this.state.failure) {
      return <AtmosScreen key={this.state.attempt} />;
    }
    const message =
      (this.state.failure && this.state.failure.message) || 'An unexpected error occurred.';
    return (
      <View style={{ flex: 1, backgroundColor: PALETTE.bg, justifyContent: 'center', padding: SPACE.xl }}>
        <StatusBar barStyle="light-content" backgroundColor={PALETTE.bg} translucent={false} />
        <Text style={{ color: PALETTE.text, fontSize: 20, fontWeight: '600' }}>Atmos stopped</Text>
        <Text style={{ color: PALETTE.muted, fontSize: 14, lineHeight: 21, marginTop: SPACE.md }}>{message}</Text>
        <Hairline style={{ marginTop: SPACE.xl }} />
        <LinkButton label="Restart" onPress={this.reset} tone={PALETTE.blue} style={{ marginTop: SPACE.xl, alignSelf: 'flex-start' }} />
      </View>
    );
  }
}

const Atmos = () => (
  <AtmosBoundary>
    <AtmosScreen />
  </AtmosBoundary>
);

export default Atmos;