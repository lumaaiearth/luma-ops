// Abnahme Kundenportal als Standortseite (Fixture-Build).
// Die Testdaten kommen aus fixtures/portal.js: „Testkunde A“ mit zwei
// Standorten, zwei dokumentierten Einsätzen, einem festen Termin und zwei
// Pflegegängen. Die Logik dahinter prüft scripts/test-portal-standort.mjs.
import { test, expect } from '@playwright/test'

async function alsKunde(page, variante = '') {
  await page.addInitScript((v) => {
    localStorage.setItem('luma_abnahme_rolle', 'kunde_viewer')
    if (v) localStorage.setItem('luma_abnahme_portal', v)
  }, variante)
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await page.goto('/portal')
  return fehler
}

test('Portal: der Stand des Standorts steht ohne Klick da', async ({ page }) => {
  const fehler = await alsKunde(page)
  const seite = page.locator('[data-test=portal-standort]')
  await expect(seite).toBeVisible({ timeout: 15000 })

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Testhof Birkenweg')
  const stand = page.locator('[data-test=portal-stand]')
  await expect(stand).toContainText('Zuletzt waren wir am')
  await expect(stand).toContainText('Rückschnitt und Mulchen')
  await expect(stand).toContainText('Der nächste Termin ist am')

  await expect(page.locator('[data-test=portal-lage]')).toBeVisible()
  const einsaetze = page.locator('[data-test=portal-einsaetze]')
  await expect(einsaetze).toContainText('Hecke geschnitten')
  await expect(einsaetze).toContainText('Herbstpflege')
  await expect(einsaetze.locator('img')).toHaveCount(3)
  const termine = page.locator('[data-test=portal-termine]')
  await expect(termine).toContainText('Winterkontrolle')
  await expect(termine).toContainText('Frühjahrsschnitt')
  const unterlagen = page.locator('[data-test=portal-unterlagen]')
  await expect(unterlagen).toContainText('Leistungsnachweis')
  await expect(unterlagen).toContainText('Pflanzplan: Testpflanzung Innenhof')
  await expect(unterlagen).toContainText('Angebot: Pflege Testhof')

  // Ein verstrichener, nie abgeschlossener Termin gilt nicht als erfolgt.
  await expect(seite).not.toContainText('Nicht erfolgter Termin')
  // Keine Beträge auf der Seite, auch nicht am Angebot.
  await expect(seite).not.toContainText('€')
  await expect(seite).not.toContainText('1.234')
  // Genau ein Hauptknopf.
  await expect(page.locator('button.lu-btn-primary')).toHaveCount(1)
  await expect(page.locator('button.lu-btn-primary')).toHaveText('Rückfrage stellen')

  // Nichts läuft seitlich aus dem Bild.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(fehler).toEqual([])
})

test('Portal: zweiter Standort zeigt nur, was für ihn vorliegt', async ({ page }) => {
  await alsKunde(page)
  await page.getByRole('button', { name: 'Testgarten Lindenplatz' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Testgarten Lindenplatz')
  await expect(page.locator('[data-test=portal-stand]')).toContainText('Ein nächster Termin steht noch nicht fest.')
  await expect(page.locator('[data-test=portal-einsaetze]')).toContainText('Einsatz vor Ort')
  await expect(page.locator('[data-test=portal-einsaetze]')).not.toContainText('Rückschnitt')
  await expect(page.locator('[data-test=portal-termine]')).toContainText('Sobald der nächste Termin feststeht')
})

test('Portal: Rückfrage stellen und wiederfinden', async ({ page }) => {
  const fehler = await alsKunde(page)
  await page.locator('[data-test=portal-rueckfrage]').click()
  const form = page.locator('[data-test=portal-rueckfrage-form]')
  await expect(form).toBeVisible()
  await form.locator('textarea[name=nachricht]').fill('Bitte das Tor am Hof wieder schließen.')
  await form.getByRole('button', { name: 'Senden' }).click()

  await expect(page.locator('[data-test=portal-gesendet]')).toBeVisible()
  await expect(form).toHaveCount(0)
  const fragen = page.locator('[data-test=portal-rueckfragen]')
  await expect(fragen).toContainText('Bitte das Tor am Hof wieder schließen.')
  await expect(fragen).toContainText('in Prüfung')
  await expect(page.locator('[data-test=portal-stand]')).toContainText('Ihre Rückfrage ist bei uns in Prüfung.')
  expect(fehler).toEqual([])
})

test('Portal: Standort ohne Einsätze sagt, was dort erscheinen wird', async ({ page }) => {
  const fehler = await alsKunde(page, 'neu')
  await expect(page.locator('[data-test=portal-stand]')).toContainText('Auf diesem Standort ist noch kein Einsatz dokumentiert.', { timeout: 15000 })
  await expect(page.locator('[data-test=portal-einsaetze]')).toContainText('Sobald der erste Einsatz')
  await expect(page.locator('[data-test=portal-termine]')).toContainText('Sobald der nächste Termin feststeht')
  await expect(page.locator('[data-test=portal-unterlagen]')).toContainText('Hier finden Sie künftig')
  await expect(page.locator('[data-test=portal-kennzeile]')).toHaveCount(0)
  expect(fehler).toEqual([])
})

test('Portal: Zugang ohne Standort erklärt, woran es liegt', async ({ page }) => {
  await alsKunde(page, 'ohne')
  const leer = page.locator('[data-test=portal-ohne-standort]')
  await expect(leer).toContainText('Ihr Zugang wird noch verknüpft', { timeout: 15000 })
  await expect(page.locator('button.lu-btn-primary')).toHaveCount(0)
})
