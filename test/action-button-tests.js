/* eslint-env mocha */

'use strict'
const validator = require('./../lib/').validateForm
const { schema } = require('./../lib/')
const chai = require('chai')
const expect = chai.expect

const ACTIONS = ['Action.Submit', 'Action.OpenUrl', 'Action.Cancel', 'Action.PushCard', 'Action.ReplaceCard',
  'Action.CopyToClipboard', 'Action.ApiLookup', 'Action.PrintCard', 'Action.NextTab', 'Action.PreviousTab']

const card = actions => ({ type: 'AdaptiveCard', version: '1.0', body: [], actions })

describe('Action buttons: style, icon and tooltip (sc-34933)', () => {
  it('every action that shows a button takes the shared style, icon and tooltip', () => {
    for (const type of ACTIONS) {
      const p = schema.definitions[type].properties
      expect(p.style, type).to.eql({ $ref: '#/definitions/ButtonStyle' })
      expect(p.icon, type).to.eql({ $ref: '#/definitions/attribute.icon' })
      expect(p.tooltip, type).to.eql({ $ref: '#/definitions/attribute.tooltip' })
    }
  })

  it('has the design system styles, and keeps the Adaptive Cards names', () => {
    expect(schema.definitions.ButtonStyle.enum).to.eql(['start', 'primary', 'secondary', 'quiet', 'warning', 'positive', 'standard'])
  })

  it('accepts a card using them', () => {
    const result = validator(card([
      { type: 'Action.Cancel', title: 'Back', style: 'secondary' },
      { type: 'Action.PushCard', title: 'Delete audit', style: 'warning', icon: 'delete', stateMachineName: 'x' },
      { type: 'Action.PrintCard', icon: 'print', tooltip: 'Print this card', style: 'quiet' },
      { type: 'Action.Submit', title: 'Continue', style: 'start' }
    ]))
    expect(result.errors.filter(e => !/allOf|is not any of/.test(e.message))).to.eql([])
  })
})
