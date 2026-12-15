/* eslint-env mocha */

'use strict'
const validator = require('./../lib/').validateForm
const { schema } = require('./../lib/')
const chai = require('chai')
const expect = chai.expect

const SHARED = ['showWhen', 'disableWhen', 'validation', 'tooltip', 'title', 'subtitle', 'icon', 'id',
  'onChangeResetDataPaths', 'onSelectionEndpoint']

const card = (body, actions) => ({ type: 'AdaptiveCard', version: '1.0', body, actions })
const errorsOf = result => result.errors
  .map(e => `${e.property} ${e.message}`)
  .filter(e => !/allOf|is not any of/.test(e))

describe('Shared attribute definitions', () => {
  it('defines each shared attribute once, with a type and description', () => {
    for (const a of SHARED) {
      const d = schema.definitions[`attribute.${a}`]
      expect(d, a).to.be.an('object')
      expect(d.type, a).to.not.equal(undefined)
      expect(d.description, a).to.be.a('string')
    }
  })

  it('components reference the shared definitions rather than their own', () => {
    // Fact.title and Input.Choice title/icon label a row or option, not a component
    const OWN = ['Fact.title', 'Input.Choice.title', 'Input.Choice.icon']
    for (const [name, d] of Object.entries(schema.definitions)) {
      for (const a of SHARED) {
        const p = d.properties && d.properties[a]
        if (p && !OWN.includes(`${name}.${a}`)) expect(p, `${name}.${a}`).to.eql({ $ref: `#/definitions/attribute.${a}` })
      }
    }
  })

  it('accepts valid shared attributes', () => {
    const result = validator(card([
      {
        type: 'Input.ChoiceSet',
        id: 'priority',
        title: 'Priority',
        subtitle: 'Choose one',
        icon: 'flag',
        tooltip: 'How urgent it is',
        showWhen: 'data.type === "A"',
        validation: { requiredIf: 'data.type === "A"', message: 'Choose a priority' },
        onChangeResetDataPaths: [['data.deadline', null], ['data.tags', []]],
        onSelectionEndpoint: { name: 'test_getDeadline_1_0', params: { priority: '{{ data.priority }}' } },
        choices: []
      },
      { type: 'Collapsible', title: 'History', subtitle: ['Created: today', 'Modified: today'], card: card([]) }
    ], [{ type: 'Action.Submit', title: 'Save', disableWhen: '!data.priority' }]))
    expect(errorsOf(result)).to.eql([])
  })

  it('checks shared attributes on nested elements and actions', () => {
    const result = validator(card([
      {
        type: 'Container',
        items: [{
          type: 'ColumnSet',
          columns: [{ type: 'Column', items: [{ type: 'Input.Text', id: 'a', showWhen: 5 }] }]
        }]
      },
      {
        type: 'Collapsible',
        title: 'x',
        card: card([{ type: 'Input.Number', id: 'n', validation: { required: 'data.x', minimum: '1' } }])
      }
    ], [{ type: 'Action.Submit', title: 'Save', disableWhen: true }]))
    expect(errorsOf(result)).to.have.members([
      'instance.body[0].items[0].columns[0].items[0].showWhen is not of a type(s) string',
      'instance.body[1].card.body[0].validation.required is not of a type(s) boolean',
      'instance.body[1].card.body[0].validation.minimum is not of a type(s) number',
      'instance.actions[0].disableWhen is not of a type(s) string'
    ])
  })

  it('text inputs take a width (sc-34877)', () => {
    for (const type of ['Input.Text', 'Input.Email', 'Input.Name', 'Input.TelephoneNumber', 'Input.Number']) {
      expect(schema.definitions[type].properties.width, type).to.eql({ $ref: '#/definitions/attribute.width' })
    }
    const ok = validator(card([{ type: 'Input.Text', id: 'postcode', width: 'postcode' }]))
    expect(errorsOf(ok)).to.eql([])
    expect(schema.definitions['attribute.width'].enum).to.eql(['postcode', '10', '20', 'full'])
  })

  it('rejects unknown validation rules', () => {
    const result = validator(card([{ type: 'Input.Text', id: 'a', validation: { requird: true } }]))
    expect(errorsOf(result)).to.eql(['instance.body[0].validation is not allowed to have the additional property "requird"'])
  })

  it('still accepts element types not in the schema and unresolved $tymlyRefs', () => {
    const result = validator(card([
      { type: 'Stepper', title: 'Steps', steps: [{ type: 'Step', title: 'One', items: [] }] },
      { $tymlyRef: 'cardTemplates:test_header' },
      { type: 'Container', items: 'function:test_fields' }
    ]))
    expect(errorsOf(result)).to.eql([])
  })
})
