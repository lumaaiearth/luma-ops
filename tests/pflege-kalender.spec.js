// Abnahme Pflege → Planung → „Abgleich mit dem Google-Kalender“ (Fixture-Build).
// Bis 01/2027 ein eigener Reiter „Kalender & Planung“; seine alte Adresse
// (?tab=kalender) führt weiter hierher.
// Die Pflege-Seite hat im Abnahme-Build keine Pflegepläne (sie liest direkt
// aus der Datenbank) — geprüft wird, dass der Abschnitt erreichbar ist, ohne
// Absturz rendert und die drei Bereiche zeigt. Die Logik (Zuordnung,
// Terminvorschlag, Kosten) prüfen scripts/test-pflege-kalender.mjs und
// scripts/test-kalender-ics.mjs.
import { test, expect } from '@playwright/test'

test('Pflege: der Kalender-Abgleich ist unter „Planung“ erreichbar und rendert', async ({ page }) => {
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await page.goto('/pflege?tab=kalender')
  const bereich = page.locator('[data-test=pflege-kalender]')
  await expect(bereich).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#pflege-abschnitt-kalender')).toContainText('Abgleich mit dem Google-Kalender')
  await expect(page.locator('main').getByRole('button', { name: /^(Standorte|Planung|Auswertung)$/ })).toHaveCount(3)
  await expect(bereich).toContainText('Google-Kalender abonniert')
  await expect(bereich).toContainText('Pflegegänge ohne Kalendertermin')
  await expect(bereich).toContainText('einplanen')
  // Admin ohne abonnierten Kalender: Eingabe für die geheime Adresse
  await expect(bereich.locator('[data-test=kalender-url]')).toBeVisible()
  expect(fehler).toEqual([])
})

test('Einstellungen: alter iCal-Import ist ersetzt, keine Adresse mehr im Browser', async ({ page }) => {
  await page.goto('/settings')
  await page.evaluate(() => localStorage.setItem('luma_gcal_url', 'https://calendar.google.com/calendar/ical/x/private-y/basic.ics'))
  await page.reload()
  await expect(page.getByText('Google Kalender abonnieren (iCal)')).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('link', { name: /Pflege → Planung/ })).toHaveAttribute('href', '/pflege?tab=kalender')
  expect(await page.evaluate(() => localStorage.getItem('luma_gcal_url'))).toBeNull()
})
