// Abnahme „Zeiten: bestätigen statt eintippen“ (Fixture-Build).
// Testeinsätze kommen aus fixtures/zeiten.js: einer heute (08:00–12:30) und
// ein offener von gestern. localStorage `luma_abnahme_zeiten` = 'ohne' leert sie.
import { test, expect } from '@playwright/test'

const alsRolle = (page, rolle) => page.addInitScript(r => localStorage.setItem('luma_abnahme_rolle', r), rolle)

test('Zeiten: Start zeigt die eigenen Einsätze, ein Tipp bestätigt die geplante Dauer', async ({ page }) => {
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await alsRolle(page, 'mitarbeiter')
  await page.goto('/time')
  const start = page.locator('[data-test=zeiten-heute]')
  await expect(start).toBeVisible({ timeout: 15000 })
  await expect(start).toContainText('Deine Einsätze heute')
  await expect(start).toContainText('Noch nicht bestätigt')
  await expect(start.locator('[data-test=zeiten-einsatz]')).toHaveCount(2)

  // Kein Formular auf der Startseite
  await expect(page.locator('[data-test=zeiten-formular]')).toHaveCount(0)
  await expect(page.locator('select')).toHaveCount(0)

  // Geplante Dauer ist vorbelegt, deutsch geschrieben
  const heute = start.locator('[data-einsatz=test-einsatz-heute]')
  await expect(heute.getByLabel('Stunden für Pflegegang')).toHaveValue('4,5')
  await heute.getByRole('button', { name: 'Stunden bestätigen' }).click()
  await expect(heute.locator('[data-test=zeiten-bestaetigt]')).toContainText('4,5 h bestätigt')

  // Der Eintrag steht unter „Einträge“, Spalten unter ihren Köpfen
  await page.getByRole('button', { name: 'Einträge', exact: true }).click()
  await expect(page.getByText('1 Eintrag · 4,5 h')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody tr')).toContainText('4,5 h')
  const kopf = await page.locator('thead th').nth(5).boundingBox()
  const zelle = await page.locator('tbody tr td').nth(5).boundingBox()
  expect(Math.abs(kopf.x - zelle.x)).toBeLessThan(2)
  expect(fehler).toEqual([])
})

test('Zeiten: Stunden in Viertelschritten anpassen, Komma und Punkt, zurücknehmen', async ({ page }) => {
  await alsRolle(page, 'mitarbeiter')
  await page.goto('/time')
  const gestern = page.locator('[data-einsatz=test-einsatz-gestern]')
  await expect(gestern).toBeVisible({ timeout: 15000 })
  const feld = gestern.getByLabel('Stunden für Rückschnitt Hecke')
  await expect(feld).toHaveValue('3')
  await gestern.getByRole('button', { name: /Viertelstunde mehr/ }).click()
  await expect(feld).toHaveValue('3,25')
  await gestern.getByRole('button', { name: /Viertelstunde weniger/ }).click()
  await gestern.getByRole('button', { name: /Viertelstunde weniger/ }).click()
  await expect(feld).toHaveValue('2,75')

  const knopf = gestern.getByRole('button', { name: 'Stunden bestätigen' })
  await feld.fill('abc')
  await expect(knopf).toBeDisabled()
  await feld.fill('2.5')
  await expect(knopf).toBeEnabled()
  await feld.fill('2,5')
  await knopf.click()
  // Ein bestätigter Einsatz von gestern verschwindet aus der Liste
  await expect(gestern).toHaveCount(0)
  await expect(page.getByText('Diese Woche hast du')).toBeVisible()

  const heute = page.locator('[data-einsatz=test-einsatz-heute]')
  await heute.getByRole('button', { name: 'Stunden bestätigen' }).click()
  await heute.getByRole('button', { name: 'Zurücknehmen' }).click()
  await expect(heute.getByRole('button', { name: 'Stunden bestätigen' })).toBeVisible()
})

test('Zeiten: ohne Einsätze ein Satz und der Weg zum freien Eintrag', async ({ page }) => {
  await alsRolle(page, 'mitarbeiter')
  await page.addInitScript(() => localStorage.setItem('luma_abnahme_zeiten', 'ohne'))
  await page.goto('/time')
  const start = page.locator('[data-test=zeiten-heute]')
  await expect(start).toContainText('Heute ist kein Einsatz für dich eingeplant.', { timeout: 15000 })
  await expect(start.locator('[data-test=zeiten-einsatz]')).toHaveCount(0)

  // Das freie Formular bleibt vollständig, liegt aber hinter einem Knopf
  await start.getByRole('button', { name: 'Anderen Eintrag erfassen' }).click()
  const formular = page.locator('[data-test=zeiten-formular]')
  for (const feld of ['Person', 'Projekt / Auftraggeber', 'Datum', 'Stunden', 'Einsatzstart', 'Einsatzende', 'Tätigkeit']) {
    await expect(formular).toContainText(feld)
  }
  const stunden = formular.getByLabel('Stunden', { exact: true })
  await expect(stunden).toHaveAttribute('placeholder', 'z. B. 4,5')
})

test('Zeiten: freier Eintrag nimmt Stunden mit Komma an', async ({ page }) => {
  await page.goto('/time')
  await page.getByRole('button', { name: 'Anderen Eintrag erfassen' }).click({ timeout: 15000 })
  const formular = page.locator('[data-test=zeiten-formular]')
  await formular.locator('select').nth(1).selectOption('test-nord')
  await formular.getByLabel('Stunden', { exact: true }).fill('1,75')
  await formular.getByRole('button', { name: 'Eintragen' }).click()
  await expect(page.getByText('Eintrag gespeichert')).toBeVisible()
  await page.getByRole('button', { name: 'Zu den Einträgen' }).click()
  await expect(page.getByText('1 Eintrag · 1,75 h')).toBeVisible()
  await expect(page.locator('tbody tr')).toContainText(/\d{2}\.\d{2}\.\d{4}/)
})

test('Zeiten: „Stunden bestätigen“ schließt den Einsatz ab, „Zurücknehmen“ öffnet ihn wieder', async ({ page }) => {
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await alsRolle(page, 'mitarbeiter')
  await page.goto('/time')
  // Nur eine Person eingeteilt: mit der Bestätigung ist der Einsatz sofort erledigt.
  const heute = page.locator('[data-einsatz=test-einsatz-heute]')
  await expect(heute).toBeVisible({ timeout: 15000 })
  await expect(heute.locator('[data-test=zeiten-stand]')).toHaveCount(0)
  await heute.getByRole('button', { name: 'Stunden bestätigen' }).click()
  await expect(heute.locator('[data-test=zeiten-bestaetigt]')).toContainText('4,5 h bestätigt')
  await expect(heute.locator('[data-test=zeiten-stand]')).toHaveText('Einsatz erledigt')

  // Zurücknehmen macht auch das Erledigt rückgängig.
  await heute.getByRole('button', { name: 'Zurücknehmen' }).click()
  await expect(heute.getByRole('button', { name: 'Stunden bestätigen' })).toBeVisible()
  await expect(heute.locator('[data-test=zeiten-stand]')).toHaveCount(0)
  await expect(heute).not.toContainText('Einsatz erledigt')
  expect(fehler).toEqual([])
})

test('Zeiten: fehlt noch jemand, steht am Einsatz „wartet auf <Name>“ und er bleibt offen', async ({ page }) => {
  await alsRolle(page, 'mitarbeiter')
  await page.addInitScript(() => localStorage.setItem('luma_abnahme_zeiten', 'team'))
  await page.goto('/time')
  const heute = page.locator('[data-einsatz=test-einsatz-heute]')
  await expect(heute).toBeVisible({ timeout: 15000 })
  await heute.getByRole('button', { name: 'Stunden bestätigen' }).click()
  await expect(heute.locator('[data-test=zeiten-bestaetigt]')).toContainText('4,5 h bestätigt')
  await expect(heute.locator('[data-test=zeiten-stand]')).toHaveText('wartet auf Jona')
  await expect(heute).not.toContainText('Einsatz erledigt')
})

test('Abrechnung: eigener Punkt in der Navigation der Geschäftsführung, eigene Adresse', async ({ page, isMobile }) => {
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await page.goto('/time')
  await expect(page.locator('[data-test=zeiten-heute]')).toBeVisible({ timeout: 15000 })
  // Der Knopf im Kopf der Zeiten-Seite ist weg, die drei Reiter bleiben.
  await expect(page.locator('[data-test=zeiten-abrechnung]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Abrechnung/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Statistiken', exact: true })).toBeVisible()
  await page.locator('[data-einsatz=test-einsatz-heute]').getByRole('button', { name: 'Stunden bestätigen' }).click()

  // Der Weg führt über die Navigation (am Handy über „Mehr“).
  if (isMobile) await page.getByRole('button', { name: 'Mehr', exact: true }).click()
  await page.getByRole('link', { name: 'Abrechnung', exact: true }).first().click()
  await expect(page).toHaveURL(/\/abrechnung$/)
  await expect(page.getByRole('heading', { name: 'Abrechnung' })).toBeVisible()
  await expect(page.locator('[data-test=abrechnung-offen]')).toHaveText('1 Zeiteintrag noch nicht abgerechnet')
  // Abschnitt „Kunden“ mit allen bisherigen Teilen, je einer sichtbar
  const kunden = page.locator('[data-test=abrechnung-kunden]')
  await expect(kunden).toContainText('Kunden')
  const bereich = kunden.locator('[data-test=zeiten-abrechnung-bereich]')
  await expect(bereich).toBeVisible()
  // Datum und Stunden deutsch, kein „2027-01-01“ und kein „4.5h“
  await expect(bereich).toContainText(/\d{2}\.\d{2}\.\d{4}/)
  await expect(bereich).toContainText('4,5 h')
  await expect(bereich).not.toContainText(/\d{4}-\d{2}-\d{2}/)
  await expect(bereich).not.toContainText(/\d\.\d+\s?h/)
  await expect(bereich.getByRole('button', { name: 'Rechnung erstellen' })).toBeVisible()
  await bereich.getByRole('button', { name: 'Material', exact: true }).click()
  await expect(bereich).toContainText('Materialkosten')
  await bereich.getByRole('button', { name: 'Berichte', exact: true }).click()
  await expect(bereich.getByRole('button', { name: 'Report erzeugen' })).toBeVisible()
  await expect(bereich).toContainText('1 Eintrag · 4,5 h')
  await bereich.getByRole('button', { name: 'Stundensätze', exact: true }).click()
  await expect(bereich).toContainText('Stundensätze je Kunde')
  expect(fehler).toEqual([])
})

test('Abrechnung: die alte Adresse leitet weiter', async ({ page }) => {
  await page.goto('/time?bereich=abrechnung')
  await expect(page).toHaveURL(/\/abrechnung$/, { timeout: 15000 })
  await expect(page.locator('[data-test=zeiten-abrechnung-bereich]')).toBeVisible()
})

test('Abrechnung: Mitarbeitende sehen den Punkt nicht und kommen auch über die Adresse nicht hinein', async ({ page, isMobile }) => {
  await alsRolle(page, 'mitarbeiter')
  await page.goto('/time')
  await expect(page.locator('[data-test=zeiten-heute]')).toBeVisible({ timeout: 15000 })
  if (isMobile) await page.getByRole('button', { name: 'Mehr', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Zeiten', exact: true }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Abrechnung' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Abrechnung/ })).toHaveCount(0)
  // Einstellungen sind ebenfalls der Geschäftsführung vorbehalten.
  await expect(page.getByRole('link', { name: 'Einstellungen' })).toHaveCount(0)

  for (const adresse of ['/abrechnung', '/time?bereich=abrechnung']) {
    await page.goto(adresse)
    await expect(page.locator('[data-test=zeiten-heute]')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('[data-test=zeiten-abrechnung-bereich]')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Abrechnung' })).toHaveCount(0)
  }
  await expect(page).toHaveURL(/\/time/)
})

// Wettlauf aus dem Deploy-Tor: Die Antwort auf das erste Laden der Zeiteinträge
// kommt erst NACH dem Tipp auf „Stunden bestätigen“ an. Sie darf den gerade
// bestätigten Eintrag nicht wieder verschwinden lassen.
test('Zeiten: ein spät eintreffendes Laden verliert den gerade bestätigten Eintrag nicht', async ({ page }) => {
  let antworte
  const warte = new Promise(r => { antworte = r })
  let beantwortet = 0
  await page.route('**/rest/v1/time_entries*', async route => {
    if (route.request().method() !== 'GET') return route.continue()
    await warte
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    beantwortet++
  })
  await alsRolle(page, 'mitarbeiter')
  await page.goto('/time')
  const heute = page.locator('[data-einsatz=test-einsatz-heute]')
  await expect(heute).toBeVisible({ timeout: 15000 })
  await heute.getByRole('button', { name: 'Stunden bestätigen' }).click()
  await expect(heute.locator('[data-test=zeiten-bestaetigt]')).toContainText('4,5 h bestätigt')

  // Jetzt erst antwortet die Datenbank auf das Laden vom Seitenstart: ohne den Eintrag.
  antworte()
  await expect.poll(() => beantwortet).toBeGreaterThan(0)
  await page.waitForTimeout(300)
  await expect(heute.locator('[data-test=zeiten-bestaetigt]')).toContainText('4,5 h bestätigt')
  await page.getByRole('button', { name: 'Einträge', exact: true }).click()
  await expect(page.getByText('1 Eintrag · 4,5 h')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(1)

  // Zurücknehmen bleibt danach möglich und der Eintrag bleibt weg.
  await page.getByRole('button', { name: 'Heute', exact: true }).click()
  await heute.getByRole('button', { name: 'Zurücknehmen' }).click()
  await expect(heute.getByRole('button', { name: 'Stunden bestätigen' })).toBeVisible()
})
