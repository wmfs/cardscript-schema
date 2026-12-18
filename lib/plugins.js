'use strict'

// Cardscript plugins (sc-34960): elements and actions that live in their own packages, like
// @wmfs/tymly-address-picker, rather than in the core cardscript packages.
//
// A plugin:
//   {
//     name: '@wmfs/tymly-address-picker',
//     elements: {
//       'Input.Address': {
//         schema,      // JSON Schema definition for the element. Can $ref core definitions, e.g. #/definitions/attribute.id
//         builder,     // (definition, options, helpers) => Quasar template string (cardscript-to-quasar)
//         defaults,    // optional: (element) => { dataKey: value } put in the card data (cardscript-extract-defaults)
//         validation,  // optional: (element) => { rules: { dataKey: { rule: value } }, messages: { dataKey: text } } (cardscript-to-vuelidate)
//         summaryFields, // optional: (element) => [{ id, title, ask }]: the inputs the element validates, in order, for the
//                        // error summary (cardscript-to-quasar). Without it the summary lists the element's id and title
//         component    // optional: name of the Vue component the builder renders, which the app must register
//       }
//     }
//   }
//
// The registry lives on globalThis under Symbol.for('wmfs.cardscript.plugins') as { elements: Map, version },
// so every cardscript package sees the same plugins, even with several copies of a package installed.
// Packages that don't depend on cardscript-schema read it from there directly.

const { definitions } = require('./schema.json')

const KEY = Symbol.for('wmfs.cardscript.plugins')
const HOOKS = ['builder', 'defaults', 'validation', 'summaryFields']
const KEYS = ['schema', ...HOOKS, 'component']

function registry () {
  if (!globalThis[KEY]) globalThis[KEY] = { elements: new Map(), version: 0 }
  return globalThis[KEY]
}

/**
 * Registers a plugin's elements with every cardscript package. Call once at start-up, before cards are processed.
 * Checks every element first, so a plugin with a mistake registers nothing.
 * @param {object} plugin { name, elements }
 * @returns {object} the plugin
 */
function registerPlugin (plugin) {
  if (!plugin || typeof plugin.name !== 'string' || !plugin.elements || typeof plugin.elements !== 'object') {
    throw new Error('A cardscript plugin needs a name and elements')
  }
  const r = registry()
  const entries = Object.entries(plugin.elements)
  for (const [type, element] of entries) checkElement(plugin.name, type, element, r)
  for (const [type, element] of entries) r.elements.set(type, { ...element, type, plugin: plugin.name })
  r.version++
  return plugin
}

function checkElement (name, type, element, r) {
  const fail = message => { throw new Error(`Cardscript plugin ${name}: ${message}`) }
  // Core types are handled by the core packages, so a plugin can't replace them
  if (Object.hasOwn(definitions, type)) fail(`${type} is a core cardscript type`)
  // cardscript-to-quasar uses End<Type> internally to close containers (EndCardList, EndAdaptiveCard...)
  if (/^End[A-Z]/.test(type)) fail(`${type}: type names starting with End are reserved`)
  if (!element || typeof element !== 'object') fail(`${type} needs a definition`)
  const unknown = Object.keys(element).filter(key => !KEYS.includes(key))
  if (unknown.length) fail(`${type} has unknown ${unknown.join(', ')} (expected ${KEYS.join(', ')})`)
  if (!element.schema || typeof element.schema !== 'object') fail(`${type} needs a schema`)
  // Without this the schema would match elements of any type
  const typeProperty = element.schema.properties && element.schema.properties.type
  const pinned = typeProperty && (typeProperty.const === type || (Array.isArray(typeProperty.enum) && typeProperty.enum.length === 1 && typeProperty.enum[0] === type))
  if (!pinned || !Array.isArray(element.schema.required) || !element.schema.required.includes('type')) {
    fail(`${type} schema must require type and limit it to "${type}" (properties.type.enum: ["${type}"])`)
  }
  if (typeof element.builder !== 'function') fail(`${type} needs a builder function`)
  for (const hook of HOOKS) {
    if (element[hook] !== undefined && typeof element[hook] !== 'function') fail(`${type}.${hook} must be a function`)
  }
  if (element.component !== undefined && typeof element.component !== 'string') fail(`${type}.component must be a string`)
  const existing = r.elements.get(type)
  if (existing && existing.plugin !== name) fail(`${type} is already registered by ${existing.plugin}`)
}

/** Removes a plugin's elements (mainly for tests). */
function unregisterPlugin (name) {
  const r = registry()
  for (const [type, element] of r.elements) if (element.plugin === name) r.elements.delete(type)
  r.version++
}

/** The registered element for a type, or undefined. */
const pluginElement = type => registry().elements.get(type)

/** Every registered element. */
const pluginElements = () => [...registry().elements.values()]

module.exports = { registerPlugin, unregisterPlugin, pluginElement, pluginElements, PLUGINS_KEY: KEY, registry }
