/* eslint-env mocha */

'use strict'
const { validateForm, getSchema, schema, registerPlugin, unregisterPlugin, pluginElement, pluginElements, getSimpleManifest } = require('./../lib')
const chai = require('chai')
const expect = chai.expect

const widget = {
  name: 'test-widget-plugin',
  elements: {
    'Test.Widget': {
      schema: {
        type: 'object',
        description: 'A test widget.',
        properties: {
          type: { type: 'string', enum: ['Test.Widget'] },
          id: { $ref: '#/definitions/attribute.id' },
          size: { type: 'number', description: 'How big.' }
        },
        required: ['type', 'id']
      },
      builder: definition => `<test-widget id="${definition.id}"/>`
    }
  }
}

const card = body => ({ type: 'AdaptiveCard', version: '1.0', body })
const errorsOf = result => result.errors.map(e => `${e.property} ${e.message}`).filter(e => !/allOf|is not any of/.test(e))

describe('Cardscript plugins', () => {
  afterEach(() => unregisterPlugin(widget.name))

  it('registers plugin elements and finds them', () => {
    registerPlugin(widget)
    expect(pluginElement('Test.Widget').plugin).to.equal('test-widget-plugin')
    expect(pluginElements().map(e => e.type)).to.include('Test.Widget')
  })

  it('adds plugin elements to the schema without changing the core schema', () => {
    expect(getSchema().definitions).to.not.have.property('Test.Widget')
    registerPlugin(widget)
    const s = getSchema()
    expect(s.definitions['Test.Widget'].description).to.equal('A test widget.')
    expect(s.definitions.CardElements.allOf[0].items[0].anyOf).to.deep.include({ $ref: '#/definitions/Test.Widget' })
    expect(schema.definitions).to.not.have.property('Test.Widget')
    expect(getSchema()).to.equal(s) // cached until the plugins change
  })

  it('validates shared attributes on plugin elements', () => {
    registerPlugin(widget)
    const result = validateForm(card([{ type: 'Test.Widget', id: 'w', showWhen: 3 }]))
    expect(errorsOf(result)).to.eql(['instance.body[0].showWhen is not of a type(s) string'])
  })

  it('stops validating a plugin element once it is unregistered', () => {
    registerPlugin(widget)
    unregisterPlugin(widget.name)
    expect(pluginElement('Test.Widget')).to.equal(undefined)
    expect(getSchema().definitions).to.not.have.property('Test.Widget')
  })

  it('rejects plugins that are missing parts or clash', () => {
    expect(() => registerPlugin({})).to.throw('needs a name and elements')
    expect(() => registerPlugin({ name: 'x', elements: { 'X.Y': { builder: () => '' } } })).to.throw('needs a schema')
    const xy = { type: 'object', properties: { type: { enum: ['X.Y'] } }, required: ['type'] }
    expect(() => registerPlugin({ name: 'x', elements: { 'X.Y': { schema: xy } } })).to.throw('needs a builder function')
    expect(() => registerPlugin({ name: 'x', elements: { 'X.Y': { schema: xy, builder: () => '', defaults: {} } } })).to.throw('defaults must be a function')
    expect(() => registerPlugin({ name: 'x', elements: { 'X.Y': { schema: xy, builder: () => '', summaryFields: [] } } })).to.throw('summaryFields must be a function')
    expect(() => registerPlugin({ name: 'x', elements: { 'Input.Text': { schema: {}, builder: () => '' } } })).to.throw('Input.Text is a core cardscript type')
    expect(() => registerPlugin({ name: 'x', elements: { 'Action.Submit': { schema: {}, builder: () => '' } } })).to.throw('Action.Submit is a core cardscript type')
    registerPlugin(widget)
    expect(() => registerPlugin({ ...widget, name: 'other' })).to.throw('already registered by test-widget-plugin')
  })

  it('rejects reserved names, unknown keys and schemas that do not pin the type', () => {
    const element = widget.elements['Test.Widget']
    expect(() => registerPlugin({ name: 'x', elements: { EndCardList: element } })).to.throw('starting with End are reserved')
    expect(() => registerPlugin({ name: 'x', elements: { 'Test.Widget': { ...element, validate: () => ({}) } } })).to.throw('unknown validate')
    expect(() => registerPlugin({ name: 'x', elements: { 'Test.Widget': { ...element, component: true } } })).to.throw('component must be a string')
    const loose = { ...element, schema: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'] } }
    expect(() => registerPlugin({ name: 'x', elements: { 'Test.Widget': loose } })).to.throw('limit it to "Test.Widget"')
    const notRequired = { ...element, schema: { ...element.schema, required: ['id'] } }
    expect(() => registerPlugin({ name: 'x', elements: { 'Test.Widget': notRequired } })).to.throw('must require type')
    const withConst = { ...element, schema: { ...element.schema, properties: { ...element.schema.properties, type: { const: 'Test.Widget' } } } }
    registerPlugin({ name: 'x', elements: { 'Test.Widget': withConst } })
    unregisterPlugin('x')
  })

  it('registers nothing when one element is wrong', () => {
    const element = widget.elements['Test.Widget']
    expect(() => registerPlugin({ name: 'x', elements: { 'Test.Widget': element, 'Test.Broken': { schema: {} } } })).to.throw()
    expect(pluginElement('Test.Widget')).to.equal(undefined)
  })

  it('lists plugin elements in the simple manifest', () => {
    registerPlugin(widget)
    const { inputs, elements, containers, actions } = getSimpleManifest()
    expect([...inputs, ...elements, ...containers, ...actions].map(e => e.type)).to.include('Test.Widget')
  })

  it('shares one registry between copies of the package', () => {
    registerPlugin(widget)
    expect(globalThis[Symbol.for('wmfs.cardscript.plugins')].elements.has('Test.Widget')).to.equal(true)
  })
})
