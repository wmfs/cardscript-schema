/* eslint-env mocha */

'use strict'
const manifestor = require('./../lib').getSimpleManifest
const schema = require('./../lib').schema
const chai = require('chai')
const expect = chai.expect
// attributes and attribute.* are shared attribute definitions, not elements
const requiredElements = Object.keys(schema.definitions).filter(key => key !== 'attributes' && !key.startsWith('attribute.'))
const toSkip = ['Action', 'Actions', 'CardElement', 'CardElements', 'ChoiceInputStyle', 'HorizontalAlignment',
  'ImageSize', 'ImageStyle', 'SeparatorStyle', 'SpacingStyle', 'TextInputStyle']
toSkip.forEach(element => {
  requiredElements.splice(requiredElements.indexOf(element), 1)
})

describe('Run some manifestation tests', () => {
  it('should check all required elements are present', () => {
    const result = manifestor()
    const listed = [...result.elements, ...result.containers, ...result.inputs, ...result.actions].map(e => e.type)
    for (const type of listed) expect(requiredElements, type).to.include(type)
    // every element and action type a card can use is in the manifest
    const D = schema.definitions
    const usable = [...D.CardElements.allOf[0].items[0].anyOf, ...D.Action.anyOf].map(r => r.$ref.split('/').pop()).filter(t => t !== 'Action')
    for (const type of usable) expect(listed, type).to.include(type)
  })
})
