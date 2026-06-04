// Derived views over the canonical species vocabulary
// (backend/shared/species_names.json — keys are the 46 ML model classes).
// ONE table feeds backend translation, this dropdown, and the report appendix.
import speciesData from '@shared/species_names.json'

// "Vombatus_ursinus" -> "Vombatus ursinus"
export function sciDisplay(scientific) {
  return scientific.replace(/_/g, ' ')
}

const entries = Object.entries(speciesData.species)

// Options for the SpeciesSelect dropdown, sorted by common name. The `common`
// name is the value we send (it matches what the backend stores after the
// scientific->common translation at the AWS boundary).
export const SPECIES_OPTIONS = entries
  .map(([scientific, info]) => ({
    common: info.common,
    scientific,
    scientificDisplay: sciDisplay(scientific),
    disambiguate: !!info.disambiguate,
    label: `${info.common} (${sciDisplay(scientific)})`,
  }))
  .sort((a, b) => a.common.localeCompare(b.common))

// common name -> scientific (display form). 1:1 by design, so reversible — used
// for the "scientific underneath" subtitle on cards/chips without storing the
// scientific name in the DB.
export const commonToSci = Object.fromEntries(
  SPECIES_OPTIONS.map((o) => [o.common, o.scientificDisplay])
)

export const ALL_COMMON_NAMES = SPECIES_OPTIONS.map((o) => o.common)
