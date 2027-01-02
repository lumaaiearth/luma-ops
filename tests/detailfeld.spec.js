// Abnahme Detailfeld (KRITIK-RUNDE2, Änderung 3 – S5, S23, Teile von B1/B2):
// ein Feld je Objekt mit Kopf, Kennwerten, einem Hauptknopf und „Mehr“.
// Läuft gegen den Fixture-Build (Testprojekte aus fixtures/karte.json).
import { test, expect } from '@playwright/test'

const karte = (page) => page.locator('.leaflet-container').first()
const detail = (page) => page.locator('[data-test=objekt-detail]')

/** Öffnet ein Testobjekt so, wie es an diesem Gerät und in dieser Ansicht geht. */
async function oeffne(page, route, isMobile, was) {
  const name = { baum: 'B-0001', beet: 'Staudenbeet 1' }[was]
  if (isMobile) {
    // Telefon: zur Testfläche fliegen und das Objekt auf der Karte antippen
    await page.locator('button[title^="Suchen"]').first().click()
    await page.locator('input[placeholder^="Adresse, Projekt"]').fill('Testfläche Nord')
    await page.getByText('Testfläche Nord').last().click()
    await page.waitForTimeout(1400)
    await page.keyboard.press('Escape')
    // Kartenmitte ins Bild holen, dann eine Stelle des Objekts suchen, die frei liegt
    // (nicht unter der Werkzeugleiste und nicht unter einem anderen Objekt).
    await karte(page).evaluate(el => el.scrollIntoView({ block: 'center' }))
    const ziel = was === 'baum' ? page.locator('.leaflet-marker-pane > *').first() : page.locator('path.leaflet-interactive').last()
    const punkt = await ziel.evaluate(el => {
      const r = el.getBoundingClientRect()
      for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
        const x = r.left + r.width * i / 8, y = r.top + r.height * j / 8
        const oben = document.elementFromPoint(x, y)
        if (oben && (oben === el || el.contains(oben))) return { x, y }
      }
      return null
    })
    expect(punkt, `${name} liegt frei auf der Karte`).not.toBeNull()
    await page.touchscreen.tap(punkt.x, punkt.y)
  } else {
    const liste = route === '/biome' ? page.locator('[data-test=objekte-panel]') : page
    if (route === '/biome') await page.locator('[data-test=objekte-knopf]').click()
    const eintrag = liste.getByText(name, { exact: false }).first()
    if (!(await eintrag.isVisible().catch(() => false))) {
      await liste.getByText('Testkunde A', { exact: true }).click()
      await liste.getByText('Testfläche Nord', { exact: true }).first().click()
    }
    await eintrag.click()
    if (route === '/biome') await page.keyboard.press('Escape')
  }
  await expect(detail(page)).toBeVisible()
  await expect(detail(page).locator('[data-test=detail-titel]')).toHaveText(name)
}

/** Sichtbare Bedienelemente im Detailfeld. */
const bedienelemente = (page) => detail(page).evaluate(el => [...el.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')]
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }).length)

const heute = () => new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' })

for (const route of ['/karte-vollbild', '/biome']) {
  test.describe(`Detailfeld ${route}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(route)
      await karte(page).waitFor()
    })

    test('Baum: Kopf, Kennwerte, ein Hauptknopf; Werkzeuge erst hinter „Mehr“', async ({ page, isMobile }) => {
      await oeffne(page, route, isMobile, 'baum')
      const d = detail(page)
      // Kopf: Nummer, Art, Projekt
      await expect(d).toContainText('Winter-Linde')
      await expect(d).toContainText('Tilia cordata')
      await expect(d).toContainText('Testfläche Nord')
      // Kennwerte: höchstens fünf; Koordinaten stehen nicht oben
      const kennwerte = d.locator('[data-test=detail-kennwerte] > div, [data-test=detail-kennwerte] > [data-test=flaechenbezug] > div')
      expect(await kennwerte.count()).toBeGreaterThan(0)
      expect(await kennwerte.count()).toBeLessThanOrEqual(5)
      await expect(d.locator('[data-test=kennwert-kontrolle]')).toContainText('noch keine')
      await expect(d.getByText(/\d{2}\.\d{5,},/)).toHaveCount(0)
      // genau ein Hauptknopf, sonst nur Schließen und Mehr
      await expect(d.locator('[data-test=detail-hauptknopf]')).toHaveCount(1)
      await expect(d.locator('[data-test=detail-hauptknopf]')).toHaveText(/Kontrolle eintragen/)
      expect(await bedienelemente(page)).toBe(3)
      await expect(d.getByText('Sonnenstunden berechnen')).toHaveCount(0)
      await expect(d.getByText('Klima-Steckbrief öffnen')).toHaveCount(0)
      // Altangabe bleibt lesbar, der Erklärkasten zur Regelkontrolle steht nicht mehr oben
      await expect(d.getByText('Fällung empfohlen')).toBeVisible()
      await expect(d.getByText(/Regelkontrolle ist eine visuelle/)).toHaveCount(0)
      // Verlauf aus den Daten
      await expect(d.locator('[data-test=detail-verlauf]')).toContainText('01.10.2026')
      await expect(d.locator('[data-test=detail-verlauf]')).toContainText('Erfasst')
      // Icons statt Emojis
      expect(await d.evaluate(el => /\p{Extended_Pictographic}/u.test(el.innerText.replace(/™/g, '')))).toBe(false)
      // nichts läuft seitlich über
      expect(await d.evaluate(el => [el, ...el.querySelectorAll('*')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX === 'hidden' || getComputedStyle(e).display === 'inline'))).toBe(true)
      const b = await d.boundingBox()
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width + 1)

      // „Mehr“: nichts ist entfallen
      await d.locator('[data-test=detail-mehr]').click()
      await expect(d.locator('[data-test=detail-mehr]')).toHaveAttribute('aria-expanded', 'true')
      for (const z of ['sonne', 'regen', 'steckbrief', 'fotos', 'masse', 'hinweise', 'bearbeiten', 'projekt', 'loeschen']) {
        await expect(d.locator(`[data-test=zeile-${z}]`)).toBeVisible()
      }
      await d.locator('[data-test=zeile-sonne] button').first().click()
      await expect(d.getByRole('button', { name: 'Sonnenstunden berechnen' })).toBeVisible()
      await d.locator('[data-test=zeile-regen] button').first().click()
      await expect(d.getByRole('button', { name: 'Überflutungsgefahr prüfen' })).toBeVisible()
      await d.locator('[data-test=zeile-masse] button').first().click()
      await expect(d.locator('[data-test=zeile-masse]')).toContainText('Koordinaten')
      await d.locator('[data-test=zeile-hinweise] button').first().click()
      await expect(d.locator('[data-test=zeile-hinweise]')).toContainText('Regelkontrolle ist eine visuelle')
      if (isMobile) {
        // Tippziele am Telefon mindestens 44 px hoch
        const hoehen = await d.locator('button').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)))
        expect(Math.min(...hoehen)).toBeGreaterThanOrEqual(44)
      }
    })

    test('Baum: „Kontrolle eintragen“ setzt das Datum und erscheint im Verlauf', async ({ page, isMobile }) => {
      await oeffne(page, route, isMobile, 'baum')
      const d = detail(page)
      await d.locator('[data-test=detail-hauptknopf]').click()
      const formular = d.locator('[data-test=detail-kontrolle]')
      await expect(formular.locator('input[type=text]')).toHaveValue(heute())
      // Was „Kontrolle“ heißt, steht am Ort der Eingabe
      await expect(formular).toContainText('Regelkontrolle ist eine visuelle')
      await formular.locator('[data-test=detail-kontrolle-speichern]').click()
      await expect(formular).toHaveCount(0)
      await expect(d.locator('[data-test=kennwert-kontrolle]')).toContainText(heute())
      await expect(d.locator('[data-test=detail-verlauf]')).toContainText('Kontrolle eingetragen')
      await expect(d.locator('[data-test=detail-hauptknopf]')).toBeVisible()
    })

    test('Beet: gleicher Aufbau, „In Florales™ planen“ öffnet den neuen Planer', async ({ page, isMobile }) => {
      await oeffne(page, route, isMobile, 'beet')
      const d = detail(page)
      await expect(d.locator('[data-test=detail-kennwerte]')).toContainText('Fläche')
      await expect(d.locator('[data-test=flaechenbezug]')).toContainText('liegt in „Projektfläche Nord“')
      await expect(d.locator('[data-test=detail-hauptknopf]')).toHaveText(/In Florales™ planen/)
      // Fotos stehen bei Flächen direkt im Feld: ein Knopf, mehrere Bilder auf einmal
      await expect(d.locator('[data-test=detail-fotos]').getByRole('button', { name: 'Fotos hinzufügen' })).toBeVisible()
      await expect(d.locator('[data-test=detail-fotos] input[type=file]')).toHaveAttribute('multiple', '')
      expect(await bedienelemente(page)).toBe(4)
      await d.locator('[data-test=detail-mehr]').click()
      for (const z of ['sonne', 'regen', 'steckbrief', 'masse', 'bearbeiten', 'projekt', 'loeschen']) {
        await expect(d.locator(`[data-test=zeile-${z}]`)).toBeVisible()
      }
      await d.locator('[data-test=detail-hauptknopf]').click()
      // nicht die alte Flächenplanung (/planning/karte), sondern der Planer
      await expect(page).toHaveURL(/\/planning$/)
      const planer = page.frameLocator('iframe[title=Pflanzplaner]')
      await expect.poll(async () => planer.locator('input').evaluateAll(els => els.some(e => e.value === 'Staudenbeet 1')), { timeout: 15000 }).toBe(true)
    })

    test('Fläche: mehrere Fotos auf einmal, die Großansicht liegt über der Karte', async ({ page, isMobile }) => {
      await oeffne(page, route, isMobile, 'beet')
      const d = detail(page)
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFklEQVQYV2Ng+M9Qz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC', 'base64')
      // Der Speicher wird im Test beantwortet: Hochladen gelingt, Abrufen liefert das Bild.
      await page.route('**/storage/v1/object/**', r => r.request().method() === 'GET'
        ? r.fulfill({ status: 200, contentType: 'image/png', body: png })
        : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: 'job-photos/test', Id: 'test' }) }))
      await d.locator('[data-test=detail-fotos] input[type=file]').setInputFiles([
        { name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }])
      const bilder = d.locator('[data-test=detail-fotos] img')
      await expect(bilder).toHaveCount(2, { timeout: 15000 })
      await bilder.first().click()
      const gross = page.locator('[data-test=foto-gross]')
      await expect(gross).toBeVisible()
      // hängt am body und ist in der Bildschirmmitte das oberste Element
      expect(await gross.evaluate(el => el.parentElement === document.body)).toBe(true)
      expect(await gross.evaluate(el => { const o = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return el === o || el.contains(o) })).toBe(true)
      await page.keyboard.press('Escape')
    })
  })
}
