// Abnahme Einsätze-Ansichten und Pflege (Fixture-Build).
// Befunde K6, S15, S11 und S18 aus KRITIK-RUNDE2.md:
//   · Wochenplan, Liste, Kalender teilen eine feste Kopfzeile: Reiter links,
//     ein Knopf „Einsatz“ rechts, beides in jeder Ansicht an derselben Stelle.
//   · Der Kalender zeigt seine Raster hinter einer Auswahl, „Heute“ und
//     „Jetzt“ sind ein Knopf.
//   · Der Wochenplan nennt über den Jahreswechsel beide Jahre.
//   · Abwesenheiten trägt ein beschrifteter Knopf ein, kein Symbol je Person.
//   · Die Pflege hat drei Reiter, startet mit „Standorte“ und zeigt an;
//     der Abschluss eines Pflege-Einsatzes (/pflege?abschluss=…) bucht weiter.
// Die Wochen- und Jahresrechnung selbst prüft scripts/test-kalenderwoche.mjs.
import { test, expect } from '@playwright/test'

const ANSICHTEN = ['wochenplan', 'liste', 'kalender']

// Die Tests beantworten Datenbank-Anfragen selbst (page.route). Ein Service
// Worker des Builds würde sie daran vorbei ins Netz schicken.
test.use({ serviceWorkers: 'block' })

async function oeffne(page, ansicht) {
  await page.goto(`/einsaetze?view=${ansicht}`)
  await expect(page.locator(`[data-test=einsaetze-reiter-${ansicht}]`)).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
}

async function legeAn(page) {
  await page.locator('[data-test=einsatz-neu]').click()
  const form = page.locator('[data-test=einsatz-formular]')
  await expect(form).toBeVisible()
  await form.locator('#einsatz-projekt').selectOption('test-nord')
  await form.getByRole('button', { name: 'Jona' }).click()
  await form.getByRole('button', { name: 'Einsatz anlegen' }).click()
  await expect(form).toBeHidden()
}

// Der Wochenplan lädt Verfügbarkeit und Abwesenheiten direkt aus der Datenbank.
// Im Abnahme-Build gibt es keine Anmeldung; die Anfragen werden hier beantwortet.
async function abwesenheitenOhneServer(page) {
  await page.route('**/rest/v1/user_availability*', r => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/user_absences*', r =>
    r.fulfill(r.request().method() === 'GET' ? { json: [] } : { status: 201, json: [] }))
}

test.describe('Einsätze: eine feste Kopfzeile (S15)', () => {
  test('Reiter und der Knopf „Einsatz“ stehen in allen drei Ansichten an derselben Stelle', async ({ page }) => {
    const fehler = []
    page.on('pageerror', e => fehler.push(e.message))
    const lage = {}
    for (const ansicht of ANSICHTEN) {
      await oeffne(page, ansicht)
      const kasten = async sel => {
        const b = await page.locator(sel).boundingBox()
        return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)].join(',')
      }
      lage[ansicht] = {
        woche: await kasten('[data-test=einsaetze-reiter-wochenplan]'),
        liste: await kasten('[data-test=einsaetze-reiter-liste]'),
        kalender: await kasten('[data-test=einsaetze-reiter-kalender]'),
        einsatz: await kasten('[data-test=einsatz-neu]'),
      }
      // Genau ein Knopf zum Anlegen in der Kopfzeile, kein zweiter Seitenkopf darunter.
      await expect(page.locator('[data-test=einsatz-neu]')).toHaveCount(1)
      await expect(page.getByRole('button', { name: /^(Neuer Einsatz|Neu)$/ })).toHaveCount(0)
    }
    expect(lage.liste).toEqual(lage.wochenplan)
    expect(lage.kalender).toEqual(lage.wochenplan)
    expect(fehler).toEqual([])
  })

  test('der Knopf „Einsatz“ legt in jeder Ansicht an; der Einsatz steht danach in Wochenplan und Liste', async ({ page }) => {
    await abwesenheitenOhneServer(page)
    await oeffne(page, 'wochenplan')
    await legeAn(page)
    await expect(page.locator('[data-test=wochenplan-chip]')).toHaveCount(1)

    await page.locator('[data-test=einsaetze-reiter-liste]').click()
    await expect(page.locator('[data-test=einsatz-zeile]')).toHaveCount(1)
    await legeAn(page)
    await expect(page.locator('[data-test=einsatz-zeile]')).toHaveCount(2)
    // Mit Einsätzen in der Liste bleibt es bei dem einen Knopf in der Kopfzeile.
    await expect(page.getByRole('button', { name: /^(Neuer Einsatz|Neu)$/ })).toHaveCount(0)
    await expect(page.locator('[data-einsaetze-liste] h1')).toBeHidden()

    await page.locator('[data-test=einsaetze-reiter-kalender]').click()
    await expect(page.locator('[data-test=kalender-navi]')).toBeVisible()
    await legeAn(page)
    await page.locator('[data-test=einsaetze-reiter-liste]').click()
    await expect(page.locator('[data-test=einsatz-zeile]')).toHaveCount(3)
  })

  test('Kalender: die Raster liegen hinter einer Auswahl, „Heute“ und „Jetzt“ sind ein Knopf', async ({ page }) => {
    await oeffne(page, 'kalender')
    const navi = page.locator('[data-test=kalender-navi]')
    await expect(navi).toBeVisible()
    // Die Navigation sitzt in der festen Kopfzeile, nicht in einer zweiten Leiste.
    await expect(page.locator('[data-test=einsaetze-kopf] [data-test=kalender-navi]')).toHaveCount(1)
    for (const raster of ['Terminliste', 'Tag', 'Monat']) {
      await expect(page.getByRole('button', { name: raster, exact: true })).toHaveCount(0)
    }
    await expect(page.getByRole('button', { name: 'Jetzt', exact: true })).toHaveCount(0)
    await expect(navi.getByRole('button', { name: 'Heute', exact: true })).toHaveCount(1)
    // Raster, Heute, zurück, weiter, Zeitraum: fünf Bedienelemente.
    await expect(navi.locator('button')).toHaveCount(5)

    const auswahl = page.locator('[data-test=kalender-ansicht]')
    await auswahl.click()
    const lade = page.locator('[data-test=kalender-auswahl]')
    for (const raster of ['Terminliste', 'Tag', '3 Tage', 'Woche', 'Monat']) {
      await expect(lade.getByRole('button', { name: raster, exact: true })).toBeVisible()
    }
    await lade.getByRole('button', { name: 'Monat', exact: true }).click()
    await expect(lade).toHaveCount(0)
    await expect(auswahl).toContainText('Monat')
    await expect(page.getByRole('button', { name: 'Terminliste', exact: true })).toHaveCount(0)
    const zeitraum = page.locator('[data-test=kalender-zeitraum]')
    const monat = await zeitraum.innerText()
    await navi.getByRole('button', { name: 'Weiter' }).click()
    await expect(zeitraum).not.toHaveText(monat)
    await navi.getByRole('button', { name: 'Heute', exact: true }).click()
    await expect(zeitraum).toHaveText(monat)
  })
})

test.describe('Wochenplan', () => {
  test('K6: über den Jahreswechsel stehen beide Jahre im Kopf', async ({ page, isMobile }) => {
    await abwesenheitenOhneServer(page)
    await page.clock.setFixedTime(new Date('2027-01-01T10:00:00'))
    await oeffne(page, 'wochenplan')
    const kopf = page.locator('[data-test=wochenplan-kopf]')
    if (isMobile) {
      // Am Telefon zeigt der Kopf den Tag; die Woche steht darunter.
      await expect(kopf).toHaveText('Freitag, 1. Januar')
      await expect(page.locator('[data-test=wochenplan-navi]')).toContainText('KW 53')
      return
    }
    await expect(kopf).toHaveText('KW 53 · 28.12.2026 – 3.1.2027')
    await page.getByRole('button', { name: 'Woche weiter' }).click()
    await expect(kopf).toHaveText('KW 1 · 4.1. – 10.1.2027')
    await page.getByRole('button', { name: 'Woche zurück' }).click()
    await page.getByRole('button', { name: 'Woche zurück' }).click()
    await expect(kopf).toHaveText('KW 52 · 21.12. – 27.12.2026')
    await page.getByRole('button', { name: 'Heute', exact: true }).click()
    await expect(kopf).toHaveText('KW 53 · 28.12.2026 – 3.1.2027')
  })

  test('Abwesenheit: ein beschrifteter Knopf statt eines Symbols je Person', async ({ page }) => {
    await abwesenheitenOhneServer(page)
    await oeffne(page, 'wochenplan')
    const bereich = page.locator('[data-test=abwesenheiten]')
    await expect(bereich).toContainText('keine')
    // Kein Knopf ohne Namen auf der Seite.
    const ohneNamen = await page.locator('main button').evaluateAll(knoepfe => knoepfe
      .filter(k => k.getClientRects().length && !(k.textContent || '').trim() && !k.getAttribute('aria-label') && !k.getAttribute('title')).length)
    expect(ohneNamen).toBe(0)
    await expect(page.getByRole('button', { name: 'Abwesenheit eintragen' })).toHaveCount(1)

    await page.locator('[data-test=abwesenheit-neu]').click()
    const form = page.locator('[data-test=abwesenheit-formular]')
    await form.locator('#abwesenheit-wer').selectOption({ label: 'Jona' })
    await form.locator('#abwesenheit-grund').fill('Urlaub')
    await form.getByRole('button', { name: 'Eintragen' }).click()
    await expect(form).toBeHidden()
    await expect(bereich).toContainText('Jona')
    await expect(bereich).toContainText('Urlaub')
    await bereich.getByRole('button', { name: 'Abwesenheit von Jona löschen' }).click()
    await expect(bereich).toContainText('keine')
  })
})

// ── Pflege ──────────────────────────────────────────────────────────────────
// Die Pflege liest Pläne und Gänge direkt aus der Datenbank. Für den Abschluss
// wird hier ein Standort mit einem fälligen Gang bereitgestellt.
const PLAN = { id: 'plan-1', project_id: 'test-nord', objekt: null, jahr: new Date().getFullYear(), status: 'aktiv', kalib_faktor: 1 }
const GANG = {
  id: 'gang-1', plan_id: 'plan-1', jahr: PLAN.jahr, kw: 2, status: 'geplant', titel: 'Frühjahrspflege',
  soll_stunden: 6, fahrt_stunden: 0, crew_size: 2, job_id: null,
  aufgaben: [{ titel: 'Beikraut entfernen', stunden: 4 }, { titel: 'Wege reinigen', stunden: 2 }],
}

async function pflegeMitPlan(page) {
  const antworte = daten => r => r.fulfill(r.request().method() === 'GET' ? { json: daten } : { status: 204, body: '' })
  await page.route('**/rest/v1/pflege_plaene*', antworte([PLAN]))
  await page.route('**/rest/v1/pflege_gaenge*', antworte([GANG]))
  await page.route('**/rest/v1/pflege_aufgaben*', antworte([
    { id: 'aufgabe-1', plan_id: 'plan-1', titel: 'Beikraut entfernen', jahres_stunden: 24, fenster: [], sort_order: 1 },
  ]))
  await page.route('**/rest/v1/angebote*', antworte([]))
}

test.describe('Pflege zeigt an (S11, S18)', () => {
  test('drei Reiter, Start mit „Standorte“, kein Eingabeformular', async ({ page }) => {
    const fehler = []
    page.on('pageerror', e => fehler.push(e.message))
    await pflegeMitPlan(page)
    await page.goto('/pflege')
    await expect(page.getByText('Testfläche Nord').first()).toBeVisible({ timeout: 15000 })
    const reiter = page.locator('main').getByRole('button', { name: /^(Standorte|Planung|Auswertung|Erfassung|Statistik|Jahresplanung|Kalender & Planung|Angebote & Verträge)$/ })
    await expect(reiter).toHaveText(['Standorte', 'Planung', 'Auswertung'])
    // Start: was ist wo fällig. Keine Eingabefelder, keine Filter.
    await expect(page.getByText('Fällig', { exact: true })).toBeVisible()
    await expect(page.locator('main').locator('input:visible, select:visible, textarea:visible')).toHaveCount(0)
    await expect(page.getByText('Neuer Eintrag')).toHaveCount(0)

    // Eingetragen wird unter Zeiten.
    await page.locator('[data-test=pflege-zu-zeiten]').click()
    await expect(page).toHaveURL(/\/time/)
    expect(fehler).toEqual([])
  })

  test('alte Adressen der entfallenen Reiter führen an die neue Stelle', async ({ page }) => {
    await pflegeMitPlan(page)
    const aktiv = name => page.locator('main').getByRole('button', { name, exact: true })

    await page.goto('/pflege?tab=erfassung')
    await expect(page.locator('[data-test=pflege-umzug]')).toContainText('Zeiten', { timeout: 15000 })
    await expect(page.getByText('Testfläche Nord').first()).toBeVisible()
    await page.locator('[data-test=pflege-umzug]').getByRole('button', { name: 'Zu den Zeiten' }).click()
    await expect(page).toHaveURL(/\/time/)

    await page.goto('/pflege?tab=statistik')
    await expect(page.getByText(/Stunden je Standort/)).toBeVisible({ timeout: 15000 })

    await page.goto('/pflege?tab=jahresplan')
    await expect(page.locator('#pflege-abschnitt-kalender')).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('Vorschlag aus dem LV')).toBeVisible()

    await page.goto('/pflege?tab=angebote')
    await expect(page.locator('#pflege-abschnitt-angebote')).toContainText('Angebote & Verträge', { timeout: 15000 })
    await expect(page.getByRole('button', { name: 'Neues Pflege-Angebot' })).toBeVisible()
    await expect(aktiv('Auswertung')).toBeVisible()
  })

  test('Mitarbeitende sehen dieselben drei Reiter, aber keine Angebote', async ({ page }) => {
    await pflegeMitPlan(page)
    await page.addInitScript(() => localStorage.setItem('luma_abnahme_rolle', 'mitarbeiter'))
    await page.goto('/pflege?tab=auswertung')
    await expect(page.getByText(/Stunden je Standort/)).toBeVisible({ timeout: 15000 })
    await expect(page.locator('main').getByRole('button', { name: /^(Standorte|Planung|Auswertung)$/ })).toHaveCount(3)
    await expect(page.locator('#pflege-abschnitt-angebote')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Neues Pflege-Angebot' })).toHaveCount(0)
  })

  test('Abschluss eines Pflege-Einsatzes bucht Stunden, die unter Zeiten stehen', async ({ page }) => {
    const fehler = []
    page.on('pageerror', e => fehler.push(e.message))
    await pflegeMitPlan(page)
    // Derselbe Weg, den die Einsatzliste für Pflege-Einsätze aus dem LV nimmt.
    await page.goto('/pflege?abschluss=gang-1')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Einsatz abschließen', { timeout: 15000 })
    await expect(dialog).toContainText('Testfläche Nord · KW 2')
    await expect(dialog).toContainText('Beikraut entfernen')
    await expect(page).not.toHaveURL(/abschluss=/)
    // Stunden für zwei Personen, dann abschließen.
    const stunden = dialog.locator('input[type=number][step="0.25"]')
    await stunden.nth(0).fill('3')
    await stunden.nth(1).fill('2.5')
    await dialog.getByRole('button', { name: 'Einsatz abschließen' }).click()
    await expect(dialog).toBeHidden()

    // Der Standort zeigt den Gang als erledigt.
    await page.getByText('Testfläche Nord').first().click()
    await expect(page.locator('main')).toContainText('erledigt')

    // Die Stunden stehen unter Zeiten → Einträge (ohne Neuladen, der
    // Abnahme-Build hält die Daten im Arbeitsspeicher).
    await page.locator('[data-test=pflege-zu-zeiten]').click()
    await expect(page).toHaveURL(/\/time/)
    await page.locator('main').getByRole('button', { name: 'Einträge', exact: true }).click()
    await expect(page.locator('main')).toContainText('Beikraut entfernen, Wege reinigen')
    await expect(page.locator('main')).toContainText('5,5')
    expect(fehler).toEqual([])
  })
})
