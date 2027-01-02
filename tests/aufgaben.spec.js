// Abnahme Aufgaben (Fixture-Build): drei Felder und ein Haken.
// Befunde S8 (Dialog mit 49 Bedienelementen) und S9 (Kanban als Standard,
// Abhaken versteckt) aus KRITIK-RUNDE2. Der Fixture-Build kennt keine
// Aufgaben; die Tests legen sie über die Oberfläche an.
import { test, expect } from '@playwright/test'

const BEDIENBAR = 'button,input,select,textarea,a[href]'
async function sichtbareBedienelemente(wurzel) {
  return wurzel.evaluate((el, sel) => [...el.querySelectorAll(sel)].filter(e => {
    const s = getComputedStyle(e); const b = e.getBoundingClientRect()
    return e.getAttribute('aria-hidden') !== 'true' && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' && b.width > 4 && b.height > 4
  }).length, BEDIENBAR)
}

async function oeffne(page) {
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await page.goto('/tasks')
  await expect(page.locator('[data-test=aufgaben-seite]')).toBeVisible({ timeout: 15000 })
  return fehler
}

async function legeAn(page, titel) {
  await page.getByRole('button', { name: /Erste Aufgabe anlegen|^Neu/ }).click()
  await page.locator('[data-test=aufgabe-titel]').fill(titel)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('Aufgaben S8: der Dialog zeigt im Ruhezustand Titel, Verantwortlich, fällig am', async ({ page }) => {
  const fehler = await oeffne(page)
  await page.getByRole('button', { name: 'Erste Aufgabe anlegen' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-test=aufgabe-titel]')).toBeFocused()
  await expect(dialog.locator('[data-test=aufgabe-verantwortlich]')).toBeVisible()
  await expect(dialog.locator('[data-test=aufgabe-faellig]')).toBeVisible()
  await expect(dialog.locator('[data-test=aufgabe-mehr-bereich]')).toHaveCount(0)
  expect(await sichtbareBedienelemente(dialog)).toBeLessThanOrEqual(8)

  // Alles Übrige ist noch da, nur eingeklappt. Der Status kennt drei Zustände;
  // beim Anlegen stehen „Offen“ und „Wartet“ zur Wahl, weder „Erledigt“ noch „Archiv“.
  await dialog.locator('[data-test=aufgabe-mehr]').click()
  const mehr = dialog.locator('[data-test=aufgabe-mehr-bereich]')
  for (const feld of ['Bereich', 'Priorität', 'Projekt', 'Ort', 'Beschreibung', 'Checkliste', 'Mitarbeitende']) {
    await expect(mehr.getByText(feld, { exact: true }).first()).toBeVisible()
  }
  await expect(mehr.getByRole('button', { name: 'Offen', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(mehr.getByRole('button', { name: 'Wartet', exact: true })).toBeVisible()
  for (const alt of ['Nicht begonnen', 'In Arbeit', 'Wartet auf …', 'Entscheidung']) {
    await expect(mehr.getByRole('button', { name: alt, exact: true })).toHaveCount(0)
  }
  await expect(mehr.getByRole('button', { name: 'Erledigt', exact: true })).toHaveCount(0)
  await expect(mehr.getByRole('button', { name: 'Archiv', exact: true })).toHaveCount(0)
  expect(fehler).toEqual([])
})

test('Aufgaben S8: Titel und Enter legt an; beim Bearbeiten klappt „Mehr Angaben“ nur auf, wenn dort etwas steht', async ({ page }) => {
  const fehler = await oeffne(page)
  await legeAn(page, 'Werkzeugkiste auffüllen')
  const zeilen = page.locator('[data-test=aufgabe-zeile]')
  await expect(zeilen).toHaveCount(1)
  await expect(zeilen.first()).toContainText('Werkzeugkiste auffüllen')

  // Schlichte Aufgabe: Dialog bleibt schlicht.
  await zeilen.first().locator('[data-test=aufgabe-oeffnen]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-test=aufgabe-mehr-bereich]')).toHaveCount(0)
  expect(await sichtbareBedienelemente(dialog)).toBeLessThanOrEqual(8)

  // Eine Beschreibung eintragen, speichern, wieder öffnen: jetzt ist der Bereich offen.
  await dialog.locator('[data-test=aufgabe-mehr]').click()
  await dialog.locator('textarea').fill('Schrauben und Draht fehlen.')
  await dialog.getByRole('button', { name: 'Speichern' }).click()
  await expect(dialog).toHaveCount(0)
  await zeilen.first().locator('[data-test=aufgabe-oeffnen]').click()
  await expect(dialog.locator('[data-test=aufgabe-mehr-bereich]')).toBeVisible()
  await expect(dialog.locator('textarea')).toHaveValue('Schrauben und Draht fehlen.')
  expect(fehler).toEqual([])
})

test('Aufgaben S9: die Seite startet als Liste, der Haken ist 44 px groß und lässt sich zurücknehmen', async ({ page }) => {
  const fehler = await oeffne(page)
  await legeAn(page, 'Rankhilfen am Zaun anbringen')
  await legeAn(page, 'Gießplan abstimmen')
  await expect(page.locator('[data-test=aufgaben-liste]')).toBeVisible()
  await expect(page.locator('[data-test=ansicht-liste]')).toHaveAttribute('aria-pressed', 'true')

  const zeile = page.locator('[data-test=aufgabe-zeile]', { hasText: 'Rankhilfen' })
  const haken = zeile.locator('[data-test=aufgabe-haken]')
  const kasten = await haken.boundingBox()
  expect(kasten.width).toBeGreaterThanOrEqual(44)
  expect(kasten.height).toBeGreaterThanOrEqual(44)

  await haken.click()
  // Bleibt sichtbar abgehakt an seinem Platz, mit Hinweis zum Zurücknehmen.
  await expect(zeile).toHaveAttribute('data-erledigt', 'ja')
  await expect(haken).toHaveAttribute('aria-pressed', 'true')
  await expect(zeile).toContainText('noch einmal antippen')
  await expect(page.locator('[data-test=aufgaben-seite]')).toContainText('1 offen')

  await haken.click()
  await expect(zeile).toHaveAttribute('data-erledigt', 'nein')
  await expect(page.locator('[data-test=aufgaben-seite]')).toContainText('2 offen')
  expect(fehler).toEqual([])
})

test('Aufgaben S9: das Board bleibt als zweite Ansicht, die Wahl merkt sich das Gerät', async ({ page }) => {
  const fehler = await oeffne(page)
  await legeAn(page, 'Angebot nachfassen')
  await page.locator('[data-test=ansicht-board]').click()
  await expect(page.locator('[data-test=aufgaben-liste]')).toHaveCount(0)
  // Drei Spalten: offen, wartet, erledigt. Das Archiv kommt erst über den Filter dazu.
  const spalten = page.locator('[data-test=board-spalte]')
  await expect(spalten).toHaveCount(3)
  await expect(spalten.nth(0)).toContainText('Offen')
  await expect(spalten.nth(1)).toContainText('Wartet')
  await expect(spalten.nth(2)).toContainText('Erledigt')
  await expect(spalten.nth(0)).toContainText('Angebot nachfassen')
  expect(await page.evaluate(() => localStorage.getItem('luma_aufgaben_ansicht'))).toBe('board')

  // Nach dem Neuladen steht die gemerkte Ansicht wieder da (Aufgaben kennt der Fixture-Build dann nicht mehr).
  await page.reload()
  await legeAn(page, 'Angebot nachfassen')
  await expect(page.locator('[data-test=ansicht-board]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-test=ansicht-liste]').click()
  expect(await page.evaluate(() => localStorage.getItem('luma_aufgaben_ansicht'))).toBe('liste')
  await expect(page.locator('[data-test=aufgaben-liste]')).toBeVisible()

  // Filter sind eingeklappt und bleiben erreichbar.
  await expect(page.locator('[data-test=aufgaben-filterleiste]')).toHaveCount(0)
  await page.locator('[data-test=aufgaben-filter]').click()
  await expect(page.locator('[data-test=aufgaben-filterleiste]').getByLabel('Person')).toBeVisible()
  expect(fehler).toEqual([])
})

test('Aufgaben: drei Zustände – „wartet“ bleibt offen und steht in der Zeile, das Archiv ist eine vierte Spalte auf Wunsch', async ({ page }) => {
  const fehler = await oeffne(page)
  await legeAn(page, 'Freigabe vom Bezirksamt')
  const zeile = page.locator('[data-test=aufgabe-zeile]', { hasText: 'Freigabe' })

  // Im Dialog stehen beim Bearbeiten genau drei Zustände.
  await zeile.locator('[data-test=aufgabe-oeffnen]').click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-test=aufgabe-mehr]').click()
  const status = dialog.locator('[data-test=aufgabe-status]')
  await expect(status.getByRole('button')).toHaveText(['Offen', 'Wartet', 'Erledigt'])
  await status.getByRole('button', { name: 'Wartet', exact: true }).click()
  await dialog.getByRole('button', { name: 'Speichern' }).click()
  await expect(dialog).toHaveCount(0)

  // „Wartet“ zählt weiter als offen und ist in der Liste zu lesen.
  await expect(zeile).toContainText('wartet')
  await expect(zeile).toHaveAttribute('data-erledigt', 'nein')
  await expect(page.locator('[data-test=aufgaben-seite]')).toContainText('1 offen, davon 1 wartet')

  // Board: die Aufgabe liegt in der mittleren Spalte; ein Tipp auf den Stand schaltet weiter auf erledigt.
  await page.locator('[data-test=ansicht-board]').click()
  const spalten = page.locator('[data-test=board-spalte]')
  await expect(spalten).toHaveCount(3)
  await expect(page.locator('[data-test=board-spalte][data-status=waiting]')).toContainText('Freigabe vom Bezirksamt')
  // Drei Spalten passen ohne seitliches Wischen: nebeneinander am großen Bildschirm, untereinander am Handy.
  const breite = await page.locator('[data-test=aufgaben-board]').evaluate(el => [el.scrollWidth, el.clientWidth])
  expect(breite[0]).toBeLessThanOrEqual(breite[1] + 1)
  await page.getByTitle('Status weiterschalten').click()
  await expect(page.locator('[data-test=board-spalte][data-status=done]')).toContainText('Freigabe vom Bezirksamt')

  // „Archiv zeigen“ ergänzt die vierte Spalte.
  await page.locator('[data-test=aufgaben-filter]').click()
  await page.getByLabel('Archiv zeigen').check()
  await expect(spalten).toHaveCount(4)
  await expect(spalten.nth(3)).toContainText('Archiv')
  await page.locator('[data-test=ansicht-liste]').click()
  expect(fehler).toEqual([])
})
