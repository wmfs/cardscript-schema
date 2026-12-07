'use strict'

/**
 * Cardscript deprecations (sc-34967)
 *
 * One table used by:
 * - normaliseCard() at runtime (backend boot + frontend SDK), which applies it and returns warnings
 * - the card migration script, which rewrites card files (entries with `migrate: true` only)
 *
 * elements: keyed by element type
 *   removed      true = element is no longer supported; it is dropped from the card
 *   replacement  new type name (merge stories add these once the target supports it)
 *   transform    (element) => element, applied after renaming, to map attributes
 *   migrate      true = the migration script rewrites cards to the replacement
 *   warn         false = permanent alias, no warning (e.g. Action.ReplaceCard)
 *   message      shown in the warning
 *
 * attributes: removed or renamed attributes
 *   appliesTo    element types, or a prefix ending in '*' (e.g. 'Action.*')
 *   path         attribute name, or 'facts[].showIfUndefined' for items of an array attribute
 *   removed      true = attribute is dropped
 *   message      shown in the warning
 *
 * aliases: attribute spellings that are always accepted, never warned about
 *   key = spelling in cards, value = internal name the builders read
 */

module.exports = {
  elements: {
    'Action.Save': { removed: true, message: 'Not supported. Remove it from the card.' },
    'Action.ShowCard': { removed: true, message: 'Not supported. Use a Collapsible or Action.PushCard.' },
    'Action.Stop': { removed: true, message: 'Not supported. Use Action.Cancel.' },
    'Action.ClearArraySelection': { removed: true, message: 'Not supported. Selectable List and Tree have a built-in clear.' },
    AddressBlock: { removed: true, message: 'Not supported. Use AddressSummary (sc-34728) or a TextBlock.' },
    'Input.Gender': { removed: true, message: 'Not supported. Use Input.ChoiceSet.' },
    'Input.Currency': { removed: true, message: 'Not supported. Use Input.Number.' },
    PhaseBanner: { removed: true, message: 'Not supported.' }
  },

  attributes: [
    { appliesTo: ['Action.*'], path: 'onClick', removed: true, message: 'Raw onClick expressions are not supported on actions.' },
    { appliesTo: ['FactSet'], path: 'facts[].showIfUndefined', removed: true, message: 'Use showAllIfUndefined on the FactSet.' }
  ],

  aliases: {
    colour: 'color',
    badgeColour: 'badgeColor'
  }
}
