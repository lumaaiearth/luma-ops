// Wetterverlauf für die Zentrale: sieben Tage zurück, heute, sechs Tage voraus.
//
// Gleiche Quelle wie src/lib/weather.js (Open-Meteo, ohne Schlüssel, gleicher
// Ort), aber mit `past_days`: die vorhandene Abfrage liefert nur die Vorhersage.
// Die zurückliegenden Tage sind Modellwerte von Open-Meteo für den Ort, keine
// Messung einer eigenen Station – die Kachel nennt sie deshalb „letzte 7 Tage“,
// nicht „gemessen“.
import { WEATHER_LAT, WEATHER_LON } from '../../lib/weather.js'

const SCHLUESSEL = 'luma-wetterverlauf-v1'
const HALTBAR_MS = 30 * 60 * 1000
let imSpeicher = null

const runde = (v) => (v == null ? null : Math.round(v * 10) / 10)

/** @returns {Promise<Array<{date:string,tempMax:number,tempMin:number,precip:number,precipProb:number|null,wmoCode:number}>>} leer, wenn nicht erreichbar */
export async function ladeWetterVerlauf() {
  const jetzt = Date.now()
  if (imSpeicher && jetzt - imSpeicher.ts < HALTBAR_MS) return imSpeicher.tage
  try {
    const roh = JSON.parse(sessionStorage.getItem(SCHLUESSEL) || 'null')
    if (roh && jetzt - roh.ts < HALTBAR_MS) { imSpeicher = roh; return roh.tage }
  } catch { /* ohne Speicher: neu laden */ }

  const qs = new URLSearchParams({
    latitude: WEATHER_LAT, longitude: WEATHER_LON,
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weathercode',
    timezone: 'Europe/Berlin', past_days: 7, forecast_days: 7,
  })
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${qs}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const { daily } = await res.json()
    const tage = daily.time.map((date, i) => ({
      date,
      tempMax: runde(daily.temperature_2m_max[i]), tempMin: runde(daily.temperature_2m_min[i]),
      precip: runde(daily.precipitation_sum[i]) ?? 0,
      precipProb: daily.precipitation_probability_max?.[i] ?? null,
      wmoCode: daily.weathercode[i],
    })).filter(t => t.tempMax != null && t.tempMin != null)
    imSpeicher = { ts: jetzt, tage }
    try { sessionStorage.setItem(SCHLUESSEL, JSON.stringify(imSpeicher)) } catch { /* ohne Speicher */ }
    return tage
  } catch (e) {
    console.warn('[Wetterverlauf]', e.message)
    return imSpeicher?.tage || []
  }
}
