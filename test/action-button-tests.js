/* eslint-env mocha */

'use strict'
const validator = require('./../lib/').validateForm
const { schema } = require('./../lib/')
const chai = require('chai')
const expect = chai.expect

const ACTIONS = ['Action.Submit', 'Action.OpenUrl', 'Action.Cancel', 'Action.PushCard', 'Action.ReplaceCard',
  'Action.CopyToClipboard', 'Action.ApiLookup', 'Action.PrintCard', 'Action.NextTab', 'Action.PreviousTab']

const STYLES = 'start,primary,secondary,quiet,warning,positive,standard'

const card = (actions, body = []) => ({ type: 'AdaptiveCard', version: '1.0', body, actions })
const errorsOf = result => result.errors
  .map(e => `${e.property} ${e.message}`)
  .filter(e => !/does not match allOf/.test(e))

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

  it('accepts a card using them, on card and nested actions', () => {
    const actions = [
      { type: 'Action.Cancel', title: 'Back', style: 'secondary' },
      { type: 'Action.PushCard', title: 'Delete audit', style: 'warning', icon: 'delete', stateMachineName: 'x' },
      { type: 'Action.PrintCard', icon: 'print', tooltip: 'Print this card', style: 'quiet' },
      { type: 'Action.Submit', title: 'Continue', style: 'start' },
      { type: 'Action.Submit', title: 'Save', style: 'positive' }
    ]
    const result = validator(card(actions, [{ type: 'ActionSet', actions }]))
    expect(result.errors).to.eql([])
  })

  it('rejects an unknown style, on card and nested actions', () => {
    const result = validator(card(
      [{ type: 'Action.Submit', title: 'Save', style: 'BOGUS' }],
      [{ type: 'ActionSet', actions: [{ type: 'Action.Cancel', title: 'Back', style: 'loud' }] }]
    ))
    expect(errorsOf(result)).to.have.members([
      `instance.actions[0].style is not one of enum values: ${STYLES}`,
      `instance.body[0].actions[0].style is not one of enum values: ${STYLES}`
    ])
  })

  it('leaves style alone on elements and on actions without a button', () => {
    const result = validator(card(
      [{ type: 'Action.RefreshTasks', style: 'anything' }],
      [{ type: 'Container', style: 'emphasis', items: [{ type: 'TextBlock', text: 'Hi', style: 'heading' }] }]
    ))
    expect(errorsOf(result)).to.eql([])
  })
})
