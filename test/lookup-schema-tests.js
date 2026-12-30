/* eslint-env mocha */

// Action.Execute rules in the schema (sc-35263)
const expect = require('chai').expect
const { Validator } = require('jsonschema')
const schema = require('../lib/schema.json')

describe('Action.Execute schema', () => {
  const actionSchema = { id: schema.id, definitions: schema.definitions, $ref: '#/definitions/Action.Execute' }
  const valid = action => new Validator().validate(action, actionSchema).valid

  it('needs stateMachineName', () => {
    expect(valid({ type: 'Action.Execute', title: 'Go' })).to.equal(false)
    expect(valid({ type: 'Action.Execute', title: 'Go', stateMachineName: 'a_1_0' })).to.equal(true)
  })

  it('a lookup (ctxPaths) needs an id; paging and search options need ctxPaths', () => {
    expect(valid({ type: 'Action.Execute', stateMachineName: 'a_1_0', ctxPaths: { results: 'rows' } })).to.equal(false)
    expect(valid({ type: 'Action.Execute', id: 'l', stateMachineName: 'a_1_0', ctxPaths: { results: 'rows' }, resultsPerPage: 10 })).to.equal(true)
    expect(valid({ type: 'Action.Execute', stateMachineName: 'a_1_0', resultsPerPage: 10 })).to.equal(false)
  })
})

describe('List and Table with lookup', () => {
  const validAs = type => element => new Validator().validate(element, { id: schema.id, definitions: schema.definitions, $ref: `#/definitions/${type}` }).valid

  it('need arrayPath or lookup', () => {
    expect(validAs('List')({ type: 'List', id: 'a', lookup: 'people' })).to.equal(true)
    expect(validAs('List')({ type: 'List', id: 'a', arrayPath: 'data.rows' })).to.equal(true)
    expect(validAs('List')({ type: 'List', id: 'a' })).to.equal(false)
    expect(validAs('Table')({ type: 'Table', id: 't', lookup: 'people', columns: [] })).to.equal(true)
  })
})
