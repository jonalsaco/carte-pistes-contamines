/* Météo : tentative en direct via Open-Meteo (gratuit, sans clé), sinon données de repli data/weather.json */
(function () {
  'use strict';
  const LAT = 45.8219, LON = 6.7279;
  const PLACES = [
    { id: 'village', name: 'Village', alt: 1160 },
    { id: 'signal', name: 'Signal', alt: 1900 },
    { id: 'aiguille', name: 'Aiguille Croche', alt: 2450 }
  ];

  // Codes météo WMO -> [icône, libellé]
  function wmo(c) {
    if (c === 0) return ['clear', 'Ensoleillé'];
    if (c === 1) return ['clear', 'Plutôt dégagé'];
    if (c === 2) return ['partly', 'Éclaircies'];
    if (c === 3) return ['cloud', 'Couvert'];
    if (c === 45 || c === 48) return ['fog', 'Brouillard'];
    if (c >= 51 && c <= 57) return ['rain', 'Bruine'];
    if (c >= 61 && c <= 67) return ['rain', 'Pluie'];
    if (c === 71) return ['snow', 'Neige faible'];
    if (c === 73) return ['snow', 'Neige'];
    if (c === 75) return ['snow', 'Forte neige'];
    if (c === 77) return ['snow', 'Grains de neige'];
    if (c >= 80 && c <= 82) return ['rain', 'Averses'];
    if (c === 85 || c === 86) return ['snow', 'Averses de neige'];
    if (c >= 95) return ['storm', 'Orage'];
    return ['cloud', '—'];
  }
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const compass = d => (d == null ? '' : COMPASS[Math.round((((d % 360) + 360) % 360) / 45) % 8]);

  function timeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }

  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-store', signal: timeout(7000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function live() {
    const places = await Promise.all(PLACES.map(async p => {
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + '&elevation=' + p.alt +
        '&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,wind_gusts_10m_max' +
        '&hourly=freezing_level_height&timezone=Europe%2FParis&forecast_days=7';
      const j = await getJSON(u);
      const c = j.current, d = j.daily;
      if (!c || !d) throw new Error('réponse inattendue');
      const hour = String(c.time || '').slice(0, 13);
      const fi = j.hourly && j.hourly.time ? j.hourly.time.findIndex(t => t.startsWith(hour)) : -1;
      return {
        id: p.id, name: p.name, alt: p.alt,
        now: { t: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m, gust: c.wind_gusts_10m, dir: c.wind_direction_10m },
        fl: fi >= 0 ? j.hourly.freezing_level_height[fi] : null,
        days: d.time.map((date, i) => ({
          date, code: d.weather_code[i], tmin: d.temperature_2m_min[i], tmax: d.temperature_2m_max[i],
          snow: d.snowfall_sum[i], gust: d.wind_gusts_10m_max[i]
        }))
      };
    }));
    return { live: true, source: 'Open-Meteo', updated: new Date().toISOString(), places };
  }

  async function snapshot() {
    const s = await getJSON('data/weather.json?t=' + Date.now());
    s.live = false;
    return s;
  }

  async function load() {
    const snapP = snapshot().catch(() => null);
    let w = null;
    try { w = await live(); } catch (e) { w = null; }
    const snap = await snapP;
    if (!w) {
      if (!snap) return null;
      w = snap;
    } else if (snap) {
      w.snow = snap.snow; w.snowUpdated = snap.snowUpdated; w.snowSource = snap.snowSource;
    }
    return w;
  }

  window.Weather = { load, wmo, compass, PLACES };
})();
