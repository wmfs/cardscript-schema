'use strict'

const defaultDeprecations = require('./deprecations')

// Subtrees that hold user data, not cardscript: leave them alone
const DATA_KEYS = ['input', 'data', 'value', 'meta', 'templateMeta']

/**
 * Apply the deprecations table to a card.
 * Returns a new card; the original is not changed.
 *
 * @param {object} card cardscript
 * @param {object} [options]
 * @param {boolean} [options.migrate] only apply element entries with `migrate: true`, keep removed
 *   elements and attributes, and skip aliases (for rewriting card files)
 * @param {object} [options.deprecations] table to use (defaults to ./deprecations)
 * @returns {{ card: object, warnings: Array<{ path: string, type: string, message: string }> }}
 */
module.exports = function normaliseCard (card, options = {}) {
  const { migrate = false, deprecations = defaultDeprecations } = options
  const warnings = []
  const elements = deprecations.elements || {}
  const attributes = deprecations.attributes || []
  const aliases = deprecations.aliases || {}

  function warn (path, type, message) {
    warnings.push({ path, type, message })
  }

  function appliesTo (rule, type) {
    return rule.appliesTo.some(t => t.endsWith('*') ? type.startsWith(t.slice(0, -1)) : t === type)
  }

  function applyAliases (node) {
    for (const [from, to] of Object.entries(aliases)) {
      if (Object.prototype.hasOwnProperty.call(node, from)) {
        node[to] = node[from]
        delete node[from]
      }
    }
  }

  function applyAttributes (node, path) {
    for (const rule of attributes) {
      if (!appliesTo(rule, node.type)) continue
      const [arrayAttr, itemAttr] = rule.path.split('[].')
      if (itemAttr) {
        const items = node[arrayAttr]
        if (!Array.isArray(items)) continue
        items.forEach((item, idx) => {
          if (item && typeof item === 'object' && itemAttr in item) {
            warn(`${path}.${arrayAttr}[${idx}].${itemAttr}`, node.type, rule.message)
            if (rule.removed) delete item[itemAttr]
          }
        })
      } else if (rule.path in node) {
        warn(`${path}.${rule.path}`, node.type, rule.message)
        if (rule.removed) delete node[rule.path]
      }
    }
  }

  // Returns the normalised node, or undefined to drop it
  function visit (node, path) {
    if (Array.isArray(node)) {
      const out = []
      node.forEach((child, idx) => {
        const res = visit(child, `${path}[${idx}]`)
        if (res !== undefined) out.push(res)
      })
      return out
    }

    if (!node || typeof node !== 'object') return node

    let result = { ...node }
    const type = typeof result.type === 'string' ? result.type : null
    const entry = type ? elements[type] : null

    if (entry) {
      if (entry.removed) {
        if (!migrate) {
          warn(path, type, entry.message)
          return undefined
        }
      } else if (entry.replacement && (!migrate || entry.migrate)) {
        if (entry.warn !== false) warn(path, type, `${entry.message || `Renamed to ${entry.replacement}.`}`)
        result.type = entry.replacement
        if (entry.transform) result = entry.transform(result)
      }
    }

    if (!migrate) {
      applyAliases(result)
      if (typeof result.type === 'string') applyAttributes(result, path)
    }

    for (const [key, value] of Object.entries(result)) {
      if (DATA_KEYS.includes(key)) continue
      if (value && typeof value === 'object') result[key] = visit(value, `${path}.${key}`)
    }

    return result
  }

  return { card: visit(card, '$'), warnings }
}
