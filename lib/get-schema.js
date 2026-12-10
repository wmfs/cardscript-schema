'use strict'

// The cardscript schema with every registered plugin element added (see ./plugins.js).

const base = require('./schema.json')
const { registry } = require('./plugins')

let cache = { version: -1, schema: base }

module.exports = function getSchema () {
  const r = registry()
  if (cache.version === r.version) return cache.schema
  if (!r.elements.size) {
    cache = { version: r.version, schema: base }
    return base
  }
  const schema = JSON.parse(JSON.stringify(base))
  const D = schema.definitions
  const elementList = D.CardElements.allOf ? D.CardElements.allOf[0].items[0].anyOf : D.CardElements.items[0].anyOf
  for (const element of r.elements.values()) {
    const { type } = element
    D[type] = JSON.parse(JSON.stringify(element.schema))
    const list = type.startsWith('Action.') ? D.Action.anyOf : elementList
    if (!list.some(ref => ref.$ref === `#/definitions/${type}`)) list.push({ $ref: `#/definitions/${type}` })
  }
  cache = { version: r.version, schema }
  return schema
}
