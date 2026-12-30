/* eslint-env mocha */

'use strict'
const validator = require('./../lib/').validateForm
const { schema } = require('./../lib/')
const chai = require('chai')
const expect = chai.expect
const { validate } = require('jsonschema')

const SHARED = ['showWhen', 'disableWhen', 'validation', 'tooltip', 'title', 'subtitle', 'icon', 'id',
  'onChangeResetDataPaths', 'onSelectionEndpoint']

const card = (body, actions) => ({ type: 'AdaptiveCard', version: '1.0', body, actions })
const errorsOf = result => result.errors
  .map(e => `${e.property} ${e.message}`)
  .filter(e => !/allOf|is not any of/.test(e))

// Against the element's own definition: a card only checks the shared attributes
const elementErrors = element =>
  validate(element, { id: schema.id, $ref: `#/definitions/${element.type}`, definitions: schema.definitions }).errors.length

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
    // Fact.title and Input.Choice title/subtitle label a row or option, not a component
    const OWN = ['Fact.title', 'Input.Choice.title', 'Input.Choice.subtitle']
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
    for (const type of ['Input.Text', 'Input.Number']) {
      expect(schema.definitions[type].properties.width, type).to.eql({ $ref: '#/definitions/attribute.width' })
    }
    const ok = validator(card([{ type: 'Input.Text', id: 'postcode', width: 'postcode' }]))
    expect(errorsOf(ok)).to.eql([])
    expect(schema.definitions['attribute.width'].enum).to.eql(['postcode', '10', '20', 'full'])
  })

  it('Input.Text takes a style and autocomplete (sc-34883)', () => {
    expect(schema.definitions['Input.Text'].properties.style).to.eql({ $ref: '#/definitions/TextInputStyle' })
    expect(schema.definitions.TextInputStyle.enum).to.eql(['text', 'tel', 'email'])

    const ok = validator(card([
      { type: 'Input.Text', id: 'email', style: 'email', autocomplete: 'email' },
      { type: 'Input.Text', id: 'phone', style: 'tel', autocomplete: 'tel', maxLength: 20 }
    ]))
    expect(errorsOf(ok)).to.eql([])
  })

  it('Input.Email, Input.Name and Input.TelephoneNumber are gone: use Input.Text (sc-34883)', () => {
    for (const type of ['Input.Email', 'Input.Name', 'Input.TelephoneNumber']) {
      expect(schema.definitions[type], type).to.equal(undefined)
    }
  })

  it('inputs take a tag beside their label, made from the Tag attributes (sc-35359)', () => {
    for (const type of ['Input.Text', 'Input.Number',
      'Input.Time', 'Input.Date', 'Input.DateTime', 'Input.ChoiceSet']) {
      expect(schema.definitions[type].properties.tag, type).to.eql({ $ref: '#/definitions/attribute.tag' })
    }

    // Every Tag attribute except the ones that only make sense for a Tag on its own,
    // so a new Tag attribute fails here until it's added to the tag too
    const tagOnly = ['type', 'spacing']
    const tag = schema.definitions['attribute.tag']
    const expected = Object.keys(schema.definitions.Tag.properties).filter(p => !tagOnly.includes(p))
    expect(Object.keys(tag.properties)).to.eql(expected)
    for (const p of expected) {
      const own = schema.definitions.Tag.properties[p]
      expect(tag.properties[p], p).to.eql(own.$ref ? own : { $ref: `#/definitions/Tag/properties/${p}` })
    }

    const ok = validator(card([{
      type: 'Input.ChoiceSet',
      id: 'occupants',
      title: 'Occupants',
      choices: [],
      tag: { text: 'Missing risk factor', color: 'warning', icon: 'warning', showWhen: '!data.occupants' }
    }]))
    expect(errorsOf(ok)).to.eql([])

    const bad = validator(card([{ type: 'Input.Text', id: 'a', tag: { color: 'pink', spacing: 'small' } }]))
    expect(errorsOf(bad)).to.have.members([
      'instance.body[0].tag requires property "text"',
      'instance.body[0].tag.color is not one of enum values: brand,ok,warn,danger,info,grey,live,link,accent,good,warning,attention,light,standard,dark,black',
      'instance.body[0].tag is not allowed to have the additional property "spacing"'
    ])
  })

  it('every input and container can keep its answers when hidden (sc-35471)', () => {
    const inputs = Object.keys(schema.definitions).filter(type => type.startsWith('Input.') && type !== 'Input.Choice')
    for (const type of [...inputs, 'Container', 'Column', 'ColumnSet', 'Tab', 'TabSet', 'Collapsible']) {
      expect(schema.definitions[type].properties.keepWhenHidden, type).to.eql({ $ref: '#/definitions/attribute.keepWhenHidden' })
    }

    const ok = validator(card([{ type: 'Container', keepWhenHidden: true, items: [{ type: 'Input.Text', id: 'a', keepWhenHidden: true }] }]))
    expect(errorsOf(ok)).to.eql([])
    const bad = validator(card([{ type: 'Input.Text', id: 'a', keepWhenHidden: 'yes' }]))
    expect(errorsOf(bad)).to.include('instance.body[0].keepWhenHidden is not of a type(s) boolean')
  })

  it('a choice takes a hint, tooltip, colour, showWhen and divider, and true or false values (sc-34906)', () => {
    const ok = validator(card([{
      type: 'Input.ChoiceSet',
      id: 'contact',
      choices: [
        { title: 'Yes', value: true, subtitle: 'We reply in 2 days', tooltip: 'By email', color: 'ok', showWhen: 'data.a' },
        { title: 'No', value: false, divider: 'or', subtitle: ['One', 'Two'] },
        { title: 'Unknown', value: null }
      ]
    }]))
    expect(errorsOf(ok)).to.eql([])
    expect(elementErrors({ type: 'Input.ChoiceSet', id: 'a', choices: [{ title: 'No', value: false, subtitle: ['One', 'Two'] }] })).to.equal(0)
    expect(elementErrors({ type: 'Input.ChoiceSet', id: 'a', choices: [{ title: 'No', value: false, color: 'pink' }] })).to.be.above(0)
  })

  it('a ChoiceSet needs choices or choicesPath (sc-34906)', () => {
    const set = rest => elementErrors({ type: 'Input.ChoiceSet', id: 'a', ...rest })
    expect(set({ choices: [] })).to.equal(0)
    expect(set({ choicesPath: 'data.options' })).to.equal(0)
    expect(set({})).to.be.above(0)
  })

  it('noneOption is on or off, or its own text and value (sc-34906)', () => {
    const set = noneOption => elementErrors({ type: 'Input.ChoiceSet', id: 'a', isMultiSelect: true, choices: [], noneOption })
    for (const good of [true, false, {}, { title: 'N/A', value: 'NA', divider: '' }]) expect(set(good), JSON.stringify(good)).to.equal(0)
    for (const bad of ['yes', { text: 'N/A' }]) expect(set(bad), JSON.stringify(bad)).to.be.above(0)
  })

  it('every input can show under a choice (sc-34906)', () => {
    for (const [type, d] of Object.entries(schema.definitions)) {
      if (!type.startsWith('Input.') || type === 'Input.Choice') continue
      expect(d.properties.showUnder, type).to.eql({ $ref: '#/definitions/attribute.showUnder' })
    }
    const input = showUnder => validator(card([{ type: 'Input.Text', id: 'other', showUnder }]))
    expect(errorsOf(input({ id: 'a', value: 'OTHER' }))).to.eql([])
    expect(errorsOf(input({ id: 'a' }))).to.eql(['instance.body[0].showUnder requires property "value"'])
  })

  it('a TagGroup holds several tags with the input tag attributes (sc-34765)', () => {
    expect(schema.definitions.TagGroup.properties.tags.items).to.eql({ $ref: '#/definitions/attribute.tag' })

    const ok = validator(card([
      { type: 'Tag', text: 'Open', color: 'ok', icon: 'check', spacing: 'none' },
      { type: 'TagGroup', spacing: 'small', tags: [{ text: 'Open', color: 'ok' }, { text: 'Overdue', color: 'danger', icon: 'warning' }] }
    ]))
    expect(errorsOf(ok)).to.eql([])
  })

  it('an Icon takes a size and altText (sc-34765)', () => {
    const { size, altText } = schema.definitions.Icon.properties
    expect(size.enum).to.eql(['small', 'default', 'large', 'extraLarge'])
    expect(altText.type).to.equal('string')
    const ok = validator(card([{ type: 'Icon', icon: 'warning', size: 'small', altText: 'Warning' }]))
    expect(errorsOf(ok)).to.eql([])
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
