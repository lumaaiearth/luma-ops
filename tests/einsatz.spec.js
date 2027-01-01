// Abnahme Einsatz (Fixture-Build): anlegen in drei Angaben, abarbeiten mit
// einem Knopf. Befunde S13 und S14 aus KRITIK-RUNDE2.md.
// Die Liste ist im Abnahme-Build leer; jeder Test legt seinen Einsatz selbst an.
import { test, expect } from '@playwright/test'

async function zurListe(page) {
  const fehler = []
  page.on('pageerror', e => fehler.push(e.message))
  await page.goto('/einsaetze?view=liste')
  await expect(page.getByText('Noch keine Einsätze')).toBeVisible({ timeout: 15000 })
  return fehler
}

async function legeAn(page, { team = ['Jona', 'Anselm'] } = {}) {
  await page.getByRole('button', { name: 'Ersten Einsatz anlegen' }).click()
  const form = page.locator('[data-test=einsatz-formular]')
  await expect(form).toBeVisible()
  await form.locator('#einsatz-projekt').selectOption('test-nord')
  for (const name of team) await form.getByRole('button', { name }).click()
  await form.getByRole('button', { name: 'Einsatz anlegen' }).click()
  await expect(form).toBeHidden()
  return page.locator('[data-test=einsatz-zeile]')
}

test('Einsatz anlegen: Projekt, Tag, Team genügen, der Rest liegt hinter „Mehr Angaben“', async ({ page }) => {
  const fehler = await zurListe(page)
  await page.getByRole('button', { name: 'Ersten Einsatz anlegen' }).click()
  const form = page.locator('[data-test=einsatz-formular]')
  await expect(form).toBeVisible()

  // Ruhezustand: kein Titelfeld, keine Farbwahl, keine Uhrzeit, keine Notiz.
  await expect(form.locator('[data-test=einsatz-mehr-bereich]')).toHaveCount(0)
  await expect(form.locator('#einsatz-titel')).toHaveCount(0)
  await expect(form.locator('input[type=color]')).toHaveCount(0)
  await expect(form.locator('textarea')).toHaveCount(0)
  // Drei Angaben (Projekt, Tag, Team als eine Gruppe) plus „Mehr Angaben“,
  // „Abbrechen“ und „Einsatz anlegen“. Das Team zählt je Person einen Knopf.
  const felder = await form.locator('select:visible, input[type=text]:visible, textarea:visible').count()
  expect(felder).toBe(2)
  // Der Tag ist vorbelegt.
  await expect(form.locator('input[type=text]').first()).toHaveValue(/^\d{2}\.\d{2}\.\d{4}$/)

  await form.locator('#einsatz-projekt').selectOption('test-nord')
  // Der Titel ergibt sich aus Einsatzart und Projekt und steht schon im Kopf.
  await expect(page.getByRole('dialog')).toContainText('Pflege Testfläche Nord')
  await form.getByRole('button', { name: 'Jona' }).click()
  await form.getByRole('button', { name: 'Einsatz anlegen' }).click()

  const zeile = page.locator('[data-test=einsatz-zeile]')
  await expect(zeile).toHaveCount(1)
  await expect(zeile).toContainText('Pflege Testfläche Nord')
  expect(fehler).toEqual([])
})

test('Einsatz anlegen: die Adresse kommt aus dem Projekt und lässt sich überschreiben', async ({ page }) => {
  await zurListe(page)
  await page.getByRole('button', { name: 'Ersten Einsatz anlegen' }).click()
  const form = page.locator('[data-test=einsatz-formular]')
  // Projekt mit Adresse anlegen (die Testprojekte haben keine).
  await form.locator('#einsatz-projekt').selectOption('__new__')
  await page.getByPlaceholder('Projektname *').fill('Hof Birkenweg')
  await page.getByPlaceholder('Adresse').fill('Birkenweg 1, Berlin')
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click()

  await expect(form.locator('[data-test=einsatz-aus-projekt]')).toContainText('Birkenweg 1, Berlin')
  await form.locator('[data-test=einsatz-mehr]').click()
  await expect(form.locator('#einsatz-adresse')).toHaveValue('')
  await expect(form.locator('#einsatz-adresse')).toHaveAttribute('placeholder', 'Birkenweg 1, Berlin')
  await form.getByRole('button', { name: 'Einsatz anlegen' }).click()

  const zeile = page.locator('[data-test=einsatz-zeile]')
  await expect(zeile).toContainText('Pflege Hof Birkenweg')
  if (!test.info().project.name.includes('mobil')) await expect(zeile).toContainText('Birkenweg 1')

  // Überschreiben: eigener Titel. Danach ist „Mehr Angaben“ beim Öffnen offen.
  await zeile.getByRole('button', { name: 'Pflege Hof Birkenweg' }).click()
  await expect(form.locator('[data-test=einsatz-mehr-bereich]')).toHaveCount(0)
  await form.locator('[data-test=einsatz-mehr]').click()
  await form.locator('#einsatz-titel').fill('Heckenschnitt')
  await form.getByRole('button', { name: 'Speichern' }).click()
  await expect(zeile).toContainText('Heckenschnitt')
  await zeile.getByRole('button', { name: 'Heckenschnitt' }).click()
  await expect(form.locator('[data-test=einsatz-mehr-bereich]')).toBeVisible()
  await expect(form.locator('#einsatz-titel')).toHaveValue('Heckenschnitt')
})

test('Einsatzliste: ein Klick auf die Zeile öffnet den Einsatz, jeder Knopf ist beschriftet', async ({ page }) => {
  const fehler = await zurListe(page)
  const zeile = await legeAn(page)
  await expect(zeile).toHaveCount(1)

  // Kein Knopf ohne Namen (früher: ein Kreis ohne Beschriftung).
  const knoepfe = zeile.locator('button')
  for (let i = 0; i < await knoepfe.count(); i++) {
    const k = knoepfe.nth(i)
    const name = ((await k.innerText()).trim() || await k.getAttribute('aria-label') || '').trim()
    expect(name, `Knopf ${i} hat einen Namen`).not.toBe('')
  }
  await expect(zeile.locator('[data-test=einsatz-abschliessen]')).toHaveText('Abschließen')

  // Klick in die Zeile (nicht auf einen Knopf) öffnet den Einsatz.
  await zeile.click({ position: { x: 40, y: 8 } })
  await expect(page.locator('[data-test=einsatz-formular]')).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText('Einsatz bearbeiten')
  await page.getByRole('button', { name: 'Abbrechen' }).click()

  // „Läuft gerade“ liegt im Menü und zeigt sich als Schild.
  await zeile.getByRole('button', { name: 'Weitere Aktionen' }).click()
  await page.getByRole('menuitem', { name: 'Läuft gerade' }).click()
  await expect(zeile).toContainText('Läuft')
  await expect(page.locator('[data-test=einsatz-formular]')).toHaveCount(0)
  expect(fehler).toEqual([])
})

test('Einsatz abschließen: ein Knopf bucht die Stunden je Person und markiert als erledigt', async ({ page }) => {
  const fehler = await zurListe(page)
  page.on('dialog', d => d.accept())
  const zeile = await legeAn(page)

  await zeile.locator('[data-test=einsatz-abschliessen]').click()
  const abschluss = page.locator('[data-test=einsatz-abschluss]')
  await expect(abschluss).toBeVisible()
  // Ohne Uhrzeit und Soll wird nichts geraten: der Knopf wartet auf Stunden.
  const buchen = abschluss.locator('button[type=submit]')
  await expect(buchen).toBeDisabled()
  await abschluss.locator('#abschluss-h-jona').fill('3.5')
  await abschluss.getByRole('button', { name: /für alle/ }).click()
  await expect(abschluss.locator('#abschluss-h-anselm')).toHaveValue('3.5')
  await expect(buchen).toHaveText('Abschließen und 7 h buchen')
  await buchen.click()

  await expect(abschluss).toBeHidden()
  const erledigt = zeile.locator('[data-test=einsatz-erledigt]')
  await expect(erledigt).toHaveText('Erledigt')
  await expect(zeile.locator('[data-test=einsatz-abschliessen]')).toHaveCount(0)

  // Die Stunden hängen am Einsatz: wieder geöffnet, kennt der Abschluss sie.
  await erledigt.click()
  await zeile.locator('[data-test=einsatz-abschliessen]').click()
  await expect(abschluss.locator('[data-test=abschluss-gebucht]')).toContainText('7 h')
  await abschluss.getByRole('button', { name: 'Als erledigt markieren' }).click()
  await expect(zeile.locator('[data-test=einsatz-erledigt]')).toBeVisible()
  expect(fehler).toEqual([])
})

test('Einsatz abschließen ohne Team: ein Knopf markiert als erledigt', async ({ page }) => {
  await zurListe(page)
  const zeile = await legeAn(page, { team: [] })
  await zeile.locator('[data-test=einsatz-abschliessen]').click()
  const abschluss = page.locator('[data-test=einsatz-abschluss]')
  await expect(abschluss).toContainText('niemand eingeteilt')
  await expect(abschluss.locator('button[type=submit]')).toHaveCount(0)
  await abschluss.getByRole('button', { name: 'Als erledigt markieren' }).click()
  await expect(zeile.locator('[data-test=einsatz-erledigt]')).toBeVisible()
})
