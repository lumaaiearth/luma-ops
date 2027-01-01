// Sensor-Typen: Labels & Icons, geteilt von Sensoren-Liste und Detailseite.
export const SENSOR_TYPE_LABELS = {
  soil_moisture: 'Bodenfeuchte',
  soil_temp: 'Bodentemperatur',
  air_temp: 'Lufttemperatur',
  rainfall: 'Niederschlag',
}
export const SENSOR_TYPE_ICONS = {
  soil_moisture: '💧',
  soil_temp: '🌡',
  air_temp: '🌤',
  rainfall: '🌧',
}

// Dieselben Typen als Icons aus lucide-react (CI: keine Emojis als Icons).
// SENSOR_TYPE_ICONS oben bleibt nur noch für die Karte (MapPage) bestehen,
// bis sie umgestellt ist.
import { Droplet, Thermometer, CloudSun, CloudRain, Radio } from 'lucide-react'
export const SENSOR_TYPE_SYMBOLS = {
  soil_moisture: Droplet,
  soil_temp: Thermometer,
  air_temp: CloudSun,
  rainfall: CloudRain,
}
export const sensorSymbol = typ => SENSOR_TYPE_SYMBOLS[typ] || Radio
