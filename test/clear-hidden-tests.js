/* eslint-env mocha */

const expect = require('chai').expect
const { visibility, registerPlugin, unregisterPlugin } = require('../lib')
const { trackHidden, clearHidden } = visibility

const text = (id, rest) => ({ type: 'Input.Text', id, ...rest })
const choice = (id, values, rest) => ({ type: 'Input.ChoiceSet', id, choices: values.map(value => ({ title: String(value), value })), ...rest })
const container = (items, rest) => ({ type: 'Container', items, ...rest })

// Opens the card, makes each change in turn as a host does, then submits
function submit (body, opened, changes = [], defaults) {
  let data = { ...opened }
  let start = trackHidden(body, data)
  for (const change of changes) {
    data = { ...data, ...change }
    start = trackHidden(body, data, { start })
  }
  return clearHidden(body, data, { start, defaults })
}

describe('Clearing hidden answers (sc-35471)', () => {
  const body = [
    choice('endangersLife', [true, false]),
    text('details', { showWhen: 'data.endangersLife === true' })
  ]

  describe('clears an answer', () => {
    it('given, then hidden', () => {
      expect(submit(body, {}, [{ endangersLife: true }, { details: 'Blocked exit' }, { endangersLife: false }]))
        .to.eql({ endangersLife: false, details: null })
    })

    it('showing when the card opened, then hidden', () => {
      expect(submit(body, { endangersLife: true, details: 'Blocked exit' }, [{ endangersLife: false }]).details).to.equal(null)
    })

    it('shown and hidden again without changing it', () => {
      expect(submit(body, { endangersLife: false, details: 'Old' }, [{ endangersLife: true }, { endangersLife: false }]).details).to.equal(null)
    })

    it('that changed without being seen to show', () => {
      expect(clearHidden(body, { endangersLife: false, details: 'New' }, { start: { details: { details: 'Old' } } }).details).to.equal(null)
    })

    it('under a choice that is no longer selected', () => {
      const other = [choice('reason', ['A', 'OTHER'], { isMultiSelect: true }), text('reasonOther', { showUnder: { id: 'reason', value: 'OTHER' } })]
      expect(submit(other, { reason: ['OTHER'], reasonOther: 'Text' }, [{ reason: ['A'] }])).to.eql({ reason: ['A'], reasonOther: null })
    })

    it('in a container that is hidden', () => {
      const inside = [container([container([text('a')])], { showWhen: 'data.show' })]
      expect(submit(inside, { show: true, a: 'x' }, [{ show: false }]).a).to.equal(null)
    })

    it('back to its default, as a copy', () => {
      const defaults = { details: ['none'] }
      const result = submit(body, { endangersLife: true, details: ['x'] }, [{ endangersLife: false }], defaults)
      expect(result.details).to.eql(['none'])
      expect(result.details).to.not.equal(defaults.details)
    })
  })

  describe('leaves alone', () => {
    it('one that is showing', () => {
      expect(submit(body, { endangersLife: true }, [{ details: 'x' }]).details).to.equal('x')
    })

    it('one hidden since the card opened, e.g. loaded for something else to use', () => {
      expect(submit(body, { endangersLife: false, details: 'Old' }, [{ other: 1 }]).details).to.equal('Old')
    })

    it('one whose condition can\'t be worked out', () => {
      const odd = [text('a', { showWhen: 'data.place.length > 0' })]
      expect(submit(odd, { place: 'x', a: 1 }, [{ place: null }]).a).to.equal(1)
    })

    it('one that depends on screen size', () => {
      expect(submit([text('a', { showWhen: '$q.screen.gt.sm' })], { a: 1 }).a).to.equal(1)
    })

    it('one that is empty, or not in the data', () => {
      expect(submit(body, { endangersLife: true }, [{ endangersLife: false }], { details: 'x' })).to.eql({ endangersLife: false })
    })

    it('answers in a card list, which are saved in its rows', () => {
      const list = [{ type: 'CardList', id: 'list', showWhen: 'data.show', card: { body: [text('a')] } }]
      const data = { show: true, list: [{ a: 1 }], a: 'the card\'s own' }
      expect(submit(list, data, [{ show: false }])).to.eql({ ...data, show: false })
    })

    it('the data it is given', () => {
      const data = { endangersLife: false, details: 'x' }
      clearHidden(body, data)
      expect(data.details).to.equal('x')
    })
  })

  it('clears follow-ups of follow-ups, whichever order they are in', () => {
    const chain = [
      text('c', { showWhen: "data.b === 'yes'" }),
      text('b', { showWhen: "data.a === 'yes'" }),
      text('a')
    ]
    expect(submit(chain, { a: 'yes', b: 'yes', c: 'x' }, [{ a: 'no' }])).to.eql({ a: 'no', b: null, c: null })
  })

  it('the same id twice: clears once neither shows', () => {
    const twice = [text('a', { showWhen: 'data.x' }), text('a', { showWhen: 'data.y' })]
    expect(submit(twice, { x: true, a: 1 }, [{ x: false, y: true }]).a).to.equal(1)
    expect(submit(twice, { x: true, a: 1 }, [{ x: false }]).a).to.equal(null)
  })

  describe('keepWhenHidden', () => {
    const data = { show: true, a: 1, b: 2 }

    it('keeps an input\'s answer', () => {
      const items = [text('a', { showWhen: 'data.show', keepWhenHidden: true }), text('b', { showWhen: 'data.show' })]
      expect(submit(items, data, [{ show: false }])).to.eql({ show: false, a: 1, b: null })
    })

    it('on a container keeps every answer in it', () => {
      const items = [container([container([text('a')]), text('b')], { showWhen: 'data.show', keepWhenHidden: true })]
      expect(submit(items, data, [{ show: false }])).to.eql({ show: false, a: 1, b: 2 })
    })

    it('on a container doesn\'t keep an answer hidden by something inside it', () => {
      const items = [container([
        choice('a', ['X', 'OTHER']),
        text('b', { showUnder: { id: 'a', value: 'OTHER' } })
      ], { showWhen: 'data.show', keepWhenHidden: true })]
      const opened = { show: true, a: 'OTHER', b: 'x' }
      expect(submit(items, opened, [{ show: false }])).to.eql({ show: false, a: 'OTHER', b: 'x' })
      expect(submit(items, opened, [{ a: 'X' }])).to.eql({ show: true, a: 'X', b: null })
      expect(submit(items, opened, [{ a: 'X' }, { show: false }])).to.eql({ show: false, a: 'X', b: null })
    })

    it('doesn\'t keep a follow-up of the input', () => {
      const items = [
        choice('a', ['OTHER'], { showWhen: 'data.show', keepWhenHidden: true }),
        text('b', { showUnder: { id: 'a', value: 'OTHER' } })
      ]
      expect(submit(items, { show: true, a: 'OTHER', b: 'x' }, [{ show: false }])).to.eql({ show: false, a: 'OTHER', b: null })
    })
  })

  describe('trackHidden', () => {
    it('is plain data, so it can be saved with a draft', () => {
      const start = trackHidden(body, { endangersLife: false, details: 'Old' })
      expect(start).to.eql({ details: { details: 'Old' } })
      expect(JSON.parse(JSON.stringify(start))).to.eql(start)
    })

    it('adds hidden answers the host set, not ones it left as they were', () => {
      const items = [...body, text('uprn', { showWhen: 'false' })]
      const before = { endangersLife: false, details: 'Typed, then hidden' }
      const data = { ...before, uprn: '123' }
      const start = trackHidden(items, data, { start: {}, before })
      expect(start).to.eql({ uprn: { uprn: '123' } })
      expect(clearHidden(items, data, { start })).to.eql({ endangersLife: false, details: null, uprn: '123' })
    })
  })

  describe('everything an input writes is cleared together', () => {
    const hide = [{ show: false }]
    const showWhen = 'data.show'

    it('chosen titles, an unfinished date, and a signature\'s name', () => {
      const items = [
        { type: 'Input.ChoiceSet', id: 'a', choicesPath: 'data.list', showWhen },
        { type: 'Input.Date', id: 'b', showWhen },
        { type: 'Input.Signature', id: 'c', allowNameInput: true, showWhen },
        { type: 'Input.Signature', id: 'd', showWhen }
      ]
      const result = submit(items,
        { show: true, a: 1, aSelectedChoices: [{}], b: null, b_$TYPED: '31/2', c: 'img', cName: 'Sam', d: 'img', dName: 'not the signature\'s' },
        hide, { aSelectedChoices: [] })
      expect(result).to.eql({ show: false, a: null, aSelectedChoices: [], b: null, b_$TYPED: null, c: null, cName: null, d: null, dName: 'not the signature\'s' })
    })

    it('selections in a list', () => {
      const items = [{ type: 'List', id: 'a', selectionType: 'multi', showWhen }, { type: 'List', id: 'b', showWhen }]
      expect(submit(items, { show: true, a: [1], b: [1] }, hide, { a: [] })).to.eql({ show: false, a: [], b: [1] })
    })

    it('a plugin\'s keys, except one that is another input\'s id', () => {
      registerPlugin({
        name: 'test-place',
        elements: {
          'Input.Place': {
            schema: { type: 'object', properties: { type: { enum: ['Input.Place'] } }, required: ['type'] },
            builder: () => '',
            defaults: ({ id }) => ({ [id]: null, label: null, town: null })
          }
        }
      })
      try {
        const items = [{ type: 'Input.Place', id: 'place', showWhen }, text('town')]
        expect(submit(items, { show: true, place: 1, label: 'x', town: 'y' }, hide)).to.eql({ show: false, place: null, label: null, town: 'y' })
      } finally {
        unregisterPlugin('test-place')
      }
    })
  })

  it('puts a hidden lookup back to its starting state, if it has one', () => {
    const lookup = { type: 'Action.Execute', id: 'find', stateMachineName: 'x', ctxPaths: { results: 'r' } }
    const items = [container([{ type: 'ActionSet', actions: [lookup, { type: 'Action.Execute', id: 'run' }] }], { showWhen: 'data.show' })]
    const data = { show: true, find: { results: [1] }, run: 1 }
    const find = { results: [] }
    expect(submit(items, data, [{ show: false }], { find })).to.eql({ show: false, find, run: 1 })
    expect(submit(items, data, [{ show: false }]).find).to.eql({ results: [1] })
  })
})

describe('Clearing a hidden date range (sc-34894)', () => {
  it('clears both of its answers', () => {
    const body = [
      choice('wants', [true, false]),
      { type: 'Input.DateRange', id: 'dates', startId: 'from', endId: 'to', showWhen: 'data.wants === true' }
    ]
    expect(submit(body, {}, [{ wants: true }, { from: '2026-12-01', to: '2026-12-02' }, { wants: false }]))
      .to.eql({ wants: false, from: null, to: null })
  })
})
