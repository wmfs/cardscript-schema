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
const HOOKS = ['builder', 'defaults', 'validation']

function registry () {
  if (!globalThis[KEY]) globalThis[KEY] = { elements: new Map(), version: 0 }
  return globalThis[KEY]
}

/**
 * Registers a plugin's elements with every cardscript package. Call once at start-up, before cards are processed.
 * @param {object} plugin { name, elements }
 * @returns {object} the plugin
 */
function registerPlugin (plugin) {
  if (!plugin || typeof plugin.name !== 'string' || !plugin.elements || typeof plugin.elements !== 'object') {
    throw new Error('A cardscript plugin needs a name and elements')
  }
  const r = registry()
  for (const [type, element] of Object.entries(plugin.elements)) {
    // Core types are handled by the core packages, so a plugin can't replace them
    if (Object.hasOwn(definitions, type)) throw new Error(`Cardscript plugin ${plugin.name}: ${type} is a core cardscript type`)
    if (!element.schema || typeof element.schema !== 'object') throw new Error(`Cardscript plugin ${plugin.name}: ${type} needs a schema`)
    if (typeof element.builder !== 'function') throw new Error(`Cardscript plugin ${plugin.name}: ${type} needs a builder function`)
    for (const hook of HOOKS) {
      if (element[hook] !== undefined && typeof element[hook] !== 'function') throw new Error(`Cardscript plugin ${plugin.name}: ${type}.${hook} must be a function`)
    }
    const existing = r.elements.get(type)
    if (existing && existing.plugin !== plugin.name) throw new Error(`Cardscript plugin ${plugin.name}: ${type} is already registered by ${existing.plugin}`)
    r.elements.set(type, { ...element, type, plugin: plugin.name })
  }
  r.version++
  return plugin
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
