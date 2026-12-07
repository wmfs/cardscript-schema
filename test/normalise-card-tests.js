/* eslint-env mocha */

'use strict'

const { normaliseCard, deprecations } = require('./../lib/')
const { expect } = require('chai')

const card = body => ({ type: 'AdaptiveCard', body })

describe('normaliseCard', () => {
  it('leaves a card with nothing deprecated unchanged, with no warnings', () => {
    const input = card([{ type: 'TextBlock', text: 'Hello' }])
    const { card: out, warnings } = normaliseCard(input)
    expect(out).to.eql(input)
    expect(warnings).to.eql([])
  })

  it('does not change the card passed in', () => {
    const input = card([{ type: 'Input.Gender', id: 'g' }])
    normaliseCard(input)
    expect(input.body).to.have.length(1)
  })

  it('drops removed elements and warns, including nested ones', () => {
    const { card: out, warnings } = normaliseCard(card([
      { type: 'Input.Gender', id: 'g' },
      { type: 'Container', items: [{ type: 'PhaseBanner' }, { type: 'TextBlock', text: 'kept' }] }
    ]))
    expect(out.body).to.eql([{ type: 'Container', items: [{ type: 'TextBlock', text: 'kept' }] }])
    expect(warnings.map(w => [w.path, w.type])).to.eql([
      ['$.body[0]', 'Input.Gender'],
      ['$.body[1].items[0]', 'PhaseBanner']
    ])
  })

  it('drops removed actions from actions and hooks', () => {
    const { card: out, warnings } = normaliseCard({
      type: 'AdaptiveCard',
      body: [],
      actions: [{ type: 'Action.Save', title: 'Save' }, { type: 'Action.Cancel', title: 'Cancel' }],
      hooks: { afterSubmit: [{ type: 'Action.Stop' }] }
    })
    expect(out.actions).to.eql([{ type: 'Action.Cancel', title: 'Cancel' }])
    expect(out.hooks.afterSubmit).to.eql([])
    expect(warnings).to.have.length(2)
  })

  it('removes onClick from actions and warns', () => {
    const { card: out, warnings } = normaliseCard({
      type: 'AdaptiveCard',
      body: [],
      actions: [{ type: 'Action.Submit', title: 'Go', onClick: 'data.x = 1' }]
    })
    expect(out.actions[0]).to.eql({ type: 'Action.Submit', title: 'Go' })
    expect(warnings[0].path).to.equal('$.actions[0].onClick')
  })

  it('removes per-fact showIfUndefined and warns', () => {
    const { card: out, warnings } = normaliseCard(card([
      { type: 'FactSet', facts: [{ title: 'A', value: 'a', showIfUndefined: true }] }
    ]))
    expect(out.body[0].facts[0]).to.eql({ title: 'A', value: 'a' })
    expect(warnings[0].path).to.equal('$.body[0].facts[0].showIfUndefined')
  })

  it('accepts colour and maps it to color, with no warning', () => {
    const { card: out, warnings } = normaliseCard(card([
      { type: 'Chip', text: 'A', colour: 'red' },
      { type: 'List', arrayPath: 'x', templates: { badge: [{ text: 'B', colour: 'green' }], badgeColour: 'blue' } }
    ]))
    expect(out.body[0]).to.eql({ type: 'Chip', text: 'A', color: 'red' })
    expect(out.body[1].templates).to.eql({ badge: [{ text: 'B', color: 'green' }], badgeColor: 'blue' })
    expect(warnings).to.eql([])
  })

  it('prefers colour when both spellings are given', () => {
    const { card: out } = normaliseCard(card([{ type: 'Chip', text: 'A', colour: 'red', color: 'blue' }]))
    expect(out.body[0].color).to.equal('red')
    expect(out.body[0]).to.not.have.property('colour')
  })

  it('does not touch data passed to actions', () => {
    const action = { type: 'Action.PushCard', stateMachineName: 'sm', input: { colour: 'red', onClick: 'x' } }
    const { card: out } = normaliseCard({ type: 'AdaptiveCard', body: [], actions: [action] })
    expect(out.actions[0]).to.eql(action)
  })

  it('renames merged elements and applies their transform', () => {
    const table = {
      elements: {
        'Old.Thing': { replacement: 'New.Thing', migrate: true, transform: el => ({ ...el, style: 'old' }) },
        'Alias.Thing': { replacement: 'New.Thing', warn: false }
      }
    }
    const { card: out, warnings } = normaliseCard(card([{ type: 'Old.Thing', id: 'a' }, { type: 'Alias.Thing', id: 'b' }]), { deprecations: table })
    expect(out.body).to.eql([{ type: 'New.Thing', id: 'a', style: 'old' }, { type: 'New.Thing', id: 'b' }])
    expect(warnings).to.have.length(1)
  })

  it('in migrate mode only applies migrate entries and leaves the rest', () => {
    const table = {
      ...deprecations,
      elements: {
        ...deprecations.elements,
        'Old.Thing': { replacement: 'New.Thing', migrate: true },
        'Alias.Thing': { replacement: 'New.Thing', warn: false }
      }
    }
    const input = card([{ type: 'Old.Thing' }, { type: 'Alias.Thing' }, { type: 'Input.Gender' }, { type: 'Chip', colour: 'red' }])
    const { card: out } = normaliseCard(input, { migrate: true, deprecations: table })
    expect(out.body).to.eql([{ type: 'New.Thing' }, { type: 'Alias.Thing' }, { type: 'Input.Gender' }, { type: 'Chip', colour: 'red' }])
  })
})
