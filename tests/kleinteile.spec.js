// Abnahme Kleinteile (Kritik Runde 2, Änderung 10): Datumsmuster (K8),
// Dashboard ohne Doppelungen (S16), Tippziele (S27), Baum-Kurzformular
// (B1, B2) und Suche über das Baumkataster (K5, sichtbarer Teil).
// Läuft gegen den Fixture-Build (VITE_BIOME_FIXTURE=1). Einsätze und Aufgaben
// kommen aus fixtures/dashboard.js (localStorage `luma_abnahme_dashboard`).
import { test, expect } from '@playwright/test'

function konsolenfehler(page) {
  const fehler = []
  page.on('console', m => { if (m.type() === 'error') fehler.push(m.text()) })
  page.on('pageerror', e => fehler.push(String(e)))
  return fehler
}
const mitDaten = (page, variante) => page.addInitScript(v => localStorage.setItem('luma_abnahme_dashboard', v), variante)

test.describe('Datumsfeld (K8)', () => {
  test('Prüfmuster ist gültig, prüft wirklich und erzeugt keinen Konsolenfehler', async ({ page }) => {
    const fehler = konsolenfehler(page)
    await page.goto('/time')
    // Das Datumsfeld liegt seit „Stunden bestätigen“ im freien Formular.
    await page.getByRole('button', { name: 'Anderen Eintrag erfassen' }).first().click()
    const feld = page.locator('input[placeholder="TT.MM.JJJJ"]').first()
    await expect(feld).toBeVisible()
    // Browser lesen das Muster im strengen Modus: dort muss es sich bauen lassen.
    const muster = await feld.getAttribute('pattern')
    expect(await page.evaluate(m => { try { new RegExp(`^(?:${m})$`, 'v'); return 'gültig' } catch (e) { return String(e) } }, muster)).toBe('gültig')
    // Die Prüfung greift: Unsinn fällt durch, ein Datum besteht.
    const passt = wert => feld.evaluate((el, w) => { el.value = w; return el.checkValidity() && !el.validity.patternMismatch }, wert)
    expect(await passt('abc')).toBe(false)
    expect(await passt('12.07.2026')).toBe(true)
    expect(await passt('12/7/26')).toBe(true)
    expect(await passt('12-07-2026')).toBe(true)
    expect(fehler.filter(f => /regular expression|Pattern attribute/i.test(f))).toEqual([])
  })

  test('Seiten mit Formular laden ohne Konsolenfehler', async ({ page }) => {
    const fehler = konsolenfehler(page)
    for (const weg of ['/dashboard', '/tasks', '/time', '/data']) {
      await page.goto(weg)
      await page.waitForTimeout(600)
      // Felder einmal prüfen lassen: ein ungültiges Muster meldet sich erst dann.
      await page.evaluate(() => document.querySelectorAll('input[pattern]').forEach(el => el.checkValidity()))
    }
    expect(fehler).toEqual([])
  })
})

test.describe('Dashboard mit Daten (S16)', () => {
  test('ein Einsatz und eine Aufgabe: Einzahl, jede Angabe einmal', async ({ page }) => {
    await mitDaten(page, 'eins')
    await page.goto('/dashboard')
    const satz = page.locator('[data-test=stand-satz]')
    await expect(satz).toContainText('Heute 1 Einsatz, morgen keiner.')
    await expect(satz).toContainText('Für dich ist 1 Aufgabe offen.')
    // Der Einsatz steht einmal da, nicht in Kachel, Block und Tabelle zugleich.
    await expect(page.getByText('Testeinsatz Pflegegang Nord')).toHaveCount(1)
    await expect(page.getByText('Testaufgabe Gießplan prüfen')).toHaveCount(1)
    await expect(page.locator('[data-test=heute-liste]')).toContainText('Testeinsatz Pflegegang Nord')
    await expect(page.locator('[data-test=naechste-einsaetze]')).toContainText('Nach heute ist kein Einsatz geplant')
    await expect(page.locator('main')).not.toContainText(/\b1 (Einträge|Einsätze|Aufgaben|Tagen)\b/)
  })

  test('mehrere: Mehrzahl, Heutiges nur unter „Heute“, Späteres nur darunter', async ({ page }) => {
    await mitDaten(page, 'viel')
    await page.goto('/dashboard')
    const satz = page.locator('[data-test=stand-satz]')
    await expect(satz).toContainText('Heute 2 Einsätze, morgen 1.')
    await expect(satz).toContainText('Für dich sind 3 Aufgaben offen, 1 überfällig.')
    for (const titel of ['Testeinsatz Pflegegang Nord', 'Testeinsatz Gießen Süd', 'Testeinsatz Mähen Nord', 'Testeinsatz Baumkontrolle Süd',
      'Testaufgabe Gießplan prüfen', 'Testaufgabe Angebot nachfassen', 'Testaufgabe Werkzeug bestellen']) {
      await expect(page.getByText(titel), titel).toHaveCount(1)
    }
    await expect(page.locator('[data-test=heute-liste]')).toContainText('Testaufgabe Angebot nachfassen')
    await expect(page.locator('[data-test=naechste-einsaetze]')).toContainText('Testeinsatz Mähen Nord')
    await expect(page.locator('[data-test=naechste-einsaetze]')).not.toContainText('Pflegegang Nord')
    await expect(page.locator('[data-test=meine-aufgaben]')).toContainText('Testaufgabe Werkzeug bestellen')
    // Ein Klick auf den Einsatz führt in die Einsatzliste.
    await page.getByText('Testeinsatz Pflegegang Nord').click()
    await expect(page).toHaveURL(/\/einsaetze/)
  })

  test('ohne Daten: ein ruhiger Satz, keine Nullen in Kacheln', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page.locator('[data-test=stand-satz]')).toContainText('Heute kein Einsatz, morgen keiner. Für dich ist keine Aufgabe offen.')
    await expect(page.locator('[data-test=heute-liste]')).toHaveCount(0)
  })
})

test.describe('Suche (K5)', () => {
  const suchen = async (page, text) => {
    await page.evaluate(() => window.__lumaSearch())
    await page.getByRole('textbox', { name: 'Suchen', exact: true }).fill(text)
  }

  test('findet einen Bestandsbaum nach Nummer und öffnet ihn im Bestand', async ({ page }) => {
    await page.goto('/dashboard')
    await suchen(page, 'B-001')
    const treffer = page.locator('[data-test=suchtreffer][data-art=Baum]').first()
    await expect(treffer).toContainText('B-001')
    await expect(treffer).toContainText('Baumkataster')
    await treffer.click()
    await expect(page).toHaveURL(/\/biome\/baeume\?baum=/)
    await expect(page.getByRole('button', { name: 'Details zu B-001' })).toHaveAttribute('aria-expanded', 'true')
  })

  test('findet einen Bestandsbaum nach Art', async ({ page }) => {
    await page.goto('/dashboard')
    await suchen(page, 'Winterlinde')
    await expect(page.locator('[data-test=suchtreffer][data-art=Baum]').first()).toContainText('Winterlinde')
  })

  test('findet den Standort und führt in den Bestand', async ({ page }) => {
    await page.goto('/dashboard')
    await suchen(page, 'Marzahner')
    const treffer = page.locator('[data-test=suchtreffer][data-art=Standort]')
    await expect(treffer).toHaveCount(1)
    await expect(treffer).toContainText('Marzahner Promenade Nord')
    await expect(treffer).toContainText('12 Bäume im Kataster')
    await treffer.click()
    await expect(page).toHaveURL(/\/biome\/baeume\?standort=/)
    await expect(page.getByText('Marzahner Promenade Nord').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Details zu B-001' })).toBeVisible()
  })

  test('Kartenobjekte bleiben auffindbar', async ({ page }) => {
    await page.goto('/dashboard')
    await suchen(page, 'Projektfläche Nord')
    await expect(page.locator('[data-test=suchtreffer][data-art=Kartenobjekt]').first()).toContainText('Projektfläche Nord')
  })
})

test.describe('Fingerbedienung (S27)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  const zuKlein = (page, auswahl) => page.evaluate(sel => [...document.querySelectorAll(sel)]
    .map(el => ({ el, q: el.getBoundingClientRect() }))
    .filter(({ q }) => q.width > 0 && q.height > 0 && (q.width < 43.5 || q.height < 43.5))
    .map(({ el, q }) => `${Math.round(q.width)}x${Math.round(q.height)} ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}`), auswahl)

  const BAUSTEINE = '.lu-tap, .lu-chip, .lu-btn-primary, .lu-btn-ghost, .lu-btn-danger, .lu-panel-link, select'

  test('Bausteine sind auf Dashboard, Aufgaben, Zeiten und Stammdaten mindestens 44 px groß', async ({ page }) => {
    await mitDaten(page, 'viel')
    for (const weg of ['/dashboard', '/tasks', '/time', '/data']) {
      await page.goto(weg)
      await page.waitForTimeout(800)
      expect(await zuKlein(page, BAUSTEINE), weg).toEqual([])
    }
  })

  test('Suche: Treffer und Schließen sind groß genug', async ({ page }) => {
    await page.goto('/dashboard')
    await page.evaluate(() => window.__lumaSearch())
    await page.getByRole('textbox', { name: 'Suchen', exact: true }).fill('Test')
    await expect(page.locator('[data-test=suchtreffer]').first()).toBeVisible()
    expect(await zuKlein(page, '[data-test=suchtreffer], [aria-label=Schließen]')).toEqual([])
  })
})

test.describe('Baum-Kurzformular (B1, B2)', () => {
  test('Icon statt Emoji, Akzentfarbe statt fremdem Grün', async ({ page, isMobile }) => {
    await page.goto('/karte-vollbild')
    const karte = page.locator('.leaflet-container').first()
    await karte.waitFor()
    await page.locator('button[title^="Suchen"]').first().click()
    await page.locator('input[placeholder^="Adresse, Projekt"]').fill('Testfläche Nord')
    await page.getByText('Testfläche Nord').last().click()
    await page.waitForTimeout(1200)
    await page.keyboard.press('Escape')
    await page.locator('[data-test=erfassen-knopf]').click()
    await page.locator('button[title^="Baum"]').first().click()
    await karte.evaluate(el => el.scrollIntoView({ block: 'center' }))
    const b = await karte.boundingBox()
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    const formular = page.locator('[data-test=baum-kurzformular]')
    await expect(formular).toBeVisible()
    await expect(formular.locator('svg').first()).toBeVisible()
    expect(await formular.innerText()).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(await formular.evaluate(el => el.outerHTML)).not.toMatch(/80B164/i)
    // Der Rahmen trägt die Akzentfarbe der CI.
    const farben = await formular.evaluate(el => {
      const probe = document.createElement('i'); probe.style.color = 'color-mix(in srgb, var(--luma-a) 40%, transparent)'
      document.body.appendChild(probe); const soll = getComputedStyle(probe).color; probe.remove()
      return { ist: getComputedStyle(el).borderTopColor, soll }
    })
    expect(farben.ist).toBe(farben.soll)
    if (isMobile) {
      const box = await formular.getByRole('button', { name: 'Serie beenden' }).boundingBox()
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    await formular.getByRole('button', { name: 'Verwerfen' }).click()
    await expect(formular).toHaveCount(0)
  })
})
