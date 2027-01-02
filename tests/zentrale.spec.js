// Abnahme Zentrale auf der Startseite: Zuletzt passiert, Wetter, Sensoren,
// Team, Kennzahlen. Läuft gegen den Fixture-Build (VITE_BIOME_FIXTURE=1);
// alle Daten kommen aus fixtures/dashboard.js (`luma_abnahme_dashboard`),
// die Zentrale holt im Test nichts aus dem Netz.
import { test, expect } from '@playwright/test'

async function vorbereiten(page, variante, rolle, thema) {
  const fehler = []
  const anfragen = []
  page.on('console', m => { if (m.type() === 'error') fehler.push(m.text()) })
  page.on('pageerror', e => fehler.push(String(e)))
  page.on('request', r => { if (r.url().includes('open-meteo')) anfragen.push(r.url()) })
  // Der Wetterdienst der App (nicht der Zentrale) bekommt eine leere Antwort statt des Netzes.
  await page.route('**/api.open-meteo.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.addInitScript(([v, r, t]) => {
    if (v) localStorage.setItem('luma_abnahme_dashboard', v); else localStorage.removeItem('luma_abnahme_dashboard')
    if (r) localStorage.setItem('luma_abnahme_rolle', r); else localStorage.removeItem('luma_abnahme_rolle')
    if (t) localStorage.setItem('luma-theme', t)
  }, [variante, rolle, thema])
  await page.goto('/dashboard')
  await expect(page.locator('[data-test="zentrale"]')).toBeVisible()
  return { fehler, anfragen }
}
const ohneUeberbreite = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test.describe('Zentrale, Geschäftsführung, viele Daten', () => {
  test('Zuletzt passiert, Verlauf und Kennzahlen', async ({ page }) => {
    const { fehler } = await vorbereiten(page, 'viel')
    const zuletzt = page.locator('[data-test="zentrale-zuletzt"]')
    await expect(zuletzt.locator('[data-test="zuletzt-ort"]')).toHaveText(/Testfläche/)
    await expect(zuletzt.locator('[data-test="zuletzt-wann"]')).not.toBeEmpty()
    await expect(zuletzt.locator('[data-test="zuletzt-was"]')).not.toBeEmpty()
    const zeilen = page.locator('[data-test="verlauf-zeile"]')
    expect(await zeilen.count()).toBeGreaterThanOrEqual(3)
    expect(await zeilen.count()).toBeLessThanOrEqual(5)
    const k = page.locator('[data-test="zentrale-kennzahlen"]')
    await expect(k.locator('[data-test="kennzahl-einsaetze"]')).toBeVisible()
    await expect(k.locator('[data-test="kennzahl-stunden"]')).toBeVisible()
    await expect(k.locator('[data-test="kennzahl-sensoren"]')).toContainText('3')
    // Die Zentrale steht über der Liste für heute.
    const yZ = (await page.locator('[data-test="zentrale"]').boundingBox()).y
    const yH = (await page.locator('[data-test="heute-liste"]').boundingBox()).y
    expect(yZ).toBeLessThan(yH)
    expect(await ohneUeberbreite(page)).toBeLessThanOrEqual(0)
    expect(fehler).toEqual([])
  })

  test('Wetter: Kurve, Regenbalken, Tabelle zum Vorlesen, nichts aus dem Netz', async ({ page }) => {
    const { anfragen } = await vorbereiten(page, 'viel')
    const w = page.locator('[data-test="zentrale-wetter"]')
    await expect(w.locator('[data-test="wetter-heute"]')).toContainText('°C')
    await expect(w.locator('[data-test="wetter-temperatur"] .recharts-line').first()).toBeVisible()
    await expect(w.locator('[data-test="wetter-niederschlag"] .recharts-bar-rectangle path')).toHaveCount(8)
    await expect(w.locator('table tbody tr')).toHaveCount(14)
    await expect(w).toContainText('mm')
    expect(anfragen.filter(u => u.includes('past_days'))).toEqual([])
  })

  test('Sensoren mit Zustand nur bei Grenzwert, Team mit Stunden, kein Geld', async ({ page }) => {
    await vorbereiten(page, 'viel')
    const s = page.locator('[data-test="zentrale-sensoren"]')
    // Auffällige stehen immer da; wie viele weitere eine Kurve bekommen, hängt von der Breite ab.
    const zeilen = await s.locator('[data-test="sensor-zeile"]').count()
    expect(zeilen).toBeGreaterThanOrEqual(2)
    if (zeilen < 4) await expect(s).toContainText(/und \d weitere/)
    await expect(s.locator('[data-test="sensor-zeile"][data-stufe="warning"]')).toContainText('Braucht Wasser')
    await expect(s.locator('[data-test="sensor-zeile"][data-stufe="warning"]')).toContainText('Grenzwert')
    const inOrdnung = s.locator('[data-test="sensor-zeile"][data-stufe="ok"]')
    if (await inOrdnung.count()) await expect(inOrdnung.first()).toContainText('In Ordnung')
    // Ohne Grenzwert gibt es kein Urteil.
    for (const z of await s.locator('[data-test="sensor-zeile"][data-stufe="ohne"]').all()) await expect(z).not.toContainText(/In Ordnung|Braucht Wasser/)
    await expect(s).toContainText(/Seit \d+ Tagen kein neuer Wert/)
    const t = page.locator('[data-test="zentrale-team"]')
    expect(await t.locator('[data-test="team-balken"]').count()).toBeGreaterThanOrEqual(2)
    await expect(t.locator('[data-test="team-stunden"]')).toContainText(/\d,\d\d? h|\d h/)
    await expect(t.locator('[data-test="team-heute"]')).toBeVisible()
    const text = await page.locator('[data-test="zentrale"]').innerText()
    expect(text).not.toMatch(/€|Stundensatz|Kosten/)
    await s.locator('[data-test="sensor-zeile"]').first().click()
    await expect(page).toHaveURL(/\/sensors\/test-sensor-1/)
  })

  test('Dunkles Thema: Kacheln auf Tanne, lesbar, keine Überbreite', async ({ page }) => {
    await vorbereiten(page, 'viel', null, 'luma-dunkel')
    const farbe = await page.locator('[data-test="zentrale-wetter"]').evaluate(el => getComputedStyle(el).backgroundColor)
    expect(farbe).toBe('rgb(31, 61, 46)')
    await expect(page.locator('[data-test="wetter-temperatur"] .recharts-line').first()).toBeVisible()
    expect(await ohneUeberbreite(page)).toBeLessThanOrEqual(0)
  })
})

test.describe('Zentrale, Mitarbeitende', () => {
  test('Der eigene Tag steht zuerst, fremde Stunden fehlen', async ({ page }) => {
    await vorbereiten(page, 'viel', 'mitarbeiter')
    const yZ = (await page.locator('[data-test="zentrale"]').boundingBox()).y
    const yH = (await page.locator('[data-test="heute-liste"]').boundingBox()).y
    expect(yH).toBeLessThan(yZ)
    await expect(page.locator('[data-test="team-stunden"]')).toHaveCount(0)
    await expect(page.locator('[data-test="team-eigene-woche"]')).toBeVisible()
    const text = await page.locator('[data-test="zentrale"]').innerText()
    expect(text).not.toMatch(/Testbuchung Lager aufräumen|Testbuchung Fahrzeugpflege/)
    expect(text).not.toMatch(/€|Stundensatz|Kosten/)
    // Die Summe des Einsatzes von gestern (9 h mit der Kollegin) darf nicht erscheinen.
    expect(await page.locator('[data-test="zentrale-verlauf"]').innerText()).not.toMatch(/\b9 h/)
  })
})

test.describe('Zentrale, wenig Daten', () => {
  test('Leer: Sätze statt leerer Diagramme, nur wahre Kennzahlen', async ({ page }) => {
    const { fehler } = await vorbereiten(page, '')
    await expect(page.locator('[data-test="wetter-leer"]')).toBeVisible()
    await expect(page.locator('[data-test="sensoren-leer"]')).toBeVisible()
    await expect(page.locator('[data-test="zentrale"] .recharts-wrapper')).toHaveCount(0)
    await expect(page.locator('[data-test="kennzahl-einsaetze"]')).toHaveCount(0)
    await expect(page.locator('[data-test="kennzahl-stunden"]')).toHaveCount(0)
    await expect(page.locator('[data-test="kennzahl-sensoren"]')).toHaveCount(0)
    expect(await ohneUeberbreite(page)).toBeLessThanOrEqual(0)
    expect(fehler).toEqual([])
  })

  test('Eins: Wetterkurve ja, Sensoren als Satz', async ({ page }) => {
    await vorbereiten(page, 'eins')
    await expect(page.locator('[data-test="wetter-temperatur"] .recharts-line').first()).toBeVisible()
    await expect(page.locator('[data-test="sensoren-leer"]')).toBeVisible()
  })
})
