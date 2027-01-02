// Übergabe einer Fläche aus BIOME™ an Florales™, den Pflanzplaner.
//
// Bis 2027-01 führte „In Florales planen“ über den Zustand `fromMapFeature`
// in die alte Flächenplanung (/planning/karte). Das Detailfeld reicht jetzt
// `neuerPflanzplan`; die Seite Florales™ (PflanzplanPage) öffnet damit sofort
// einen neuen Pflanzplan im Planer, benannt nach der Fläche.
//
// Übergeben wird nur der Name. Der Planer arbeitet auf einem Lageplan mit
// eigenem Maßstab; Umriss, Quadratmeter und Lichtklasse der Kartenfläche kann
// er noch nicht übernehmen. `projekt.hinweis` bleibt leer, weil der Planer
// dieses Feld auf das Deckblatt der Baustellenmappe druckt.

export const FLORALES_PFAD = '/planning'

/** Zustand für navigate(FLORALES_PFAD, { state }). */
export function floralesUebergabe(feature) {
  const name = feature.label || (feature.feature_type === 'area' ? 'Projektfläche' : 'Beet')
  return {
    neuerPflanzplan: {
      feature_id: feature.id,
      // Form einer Projektdatei des Planers; alles Übrige ergänzt er selbst.
      projekt: { projekt: { kuerzel: 'NEU', name } },
    },
  }
}
