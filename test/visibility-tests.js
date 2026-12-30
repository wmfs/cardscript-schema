/* eslint-env mocha */

const expect = require('chai').expect
const { visibility } = require('../lib')
const { shownWhen, hiddenFields, followUps, showWhenOf } = visibility

const text = (id, rest) => ({ type: 'Input.Text', id, ...rest })
const choice = (id, values, rest) => ({ type: 'Input.ChoiceSet', id, choices: values.map(value => ({ title: String(value), value })), ...rest })

describe('Which inputs are showing (sc-35471)', () => {
  describe('showWhen', () => {
    const body = [
      text('always'),
      text('mobile', { showWhen: ' data.sendSms === true ' }),
      { type: 'Container', showWhen: "data.type === 'property'", items: [text('filter', { showWhen: 'data.more' })] },
      { type: 'Collapsible', card: { body: [text('inCollapsible', { showWhen: 'data.more' })] } },
      text('wide', { showWhen: '$q.screen.gt.sm' }),
      text('odd', { showWhen: 'somethingOnlyTheCardHas()' }),
      text('blank', { showWhen: ' ' })
    ]

    it('lists an input\'s own conditions and its parents\'', () => {
      expect(shownWhen(body)).to.eql({
        mobile: ['data.sendSms === true'],
        filter: ["data.type === 'property'", 'data.more'],
        inCollapsible: ['data.more'],
        wide: ['$q.screen.gt.sm'],
        odd: ['somethingOnlyTheCardHas()']
      })
    })

    it('hides the ones whose conditions are false now', () => {
      const screen = sm => ({ screen: { gt: { sm } } })
      expect(hiddenFields(body, { sendSms: false, type: 'property', more: false }, screen(false))).to.eql(['mobile', 'filter', 'inCollapsible', 'wide'])
      expect(hiddenFields(body, { sendSms: true, type: 'house', more: true }, screen(true))).to.eql(['filter'])
      expect(hiddenFields(body, { sendSms: true, type: 'property', more: true }, screen(true))).to.eql([])
    })

    it('counts a condition that can\'t be worked out as showing', () => {
      expect(hiddenFields(body, {})).to.eql(['mobile', 'filter', 'inCollapsible'])
    })

    it('hides on anything falsy, as the card does', () => {
      for (const more of [undefined, null, 0, '', false]) {
        expect(hiddenFields([text('a', { showWhen: 'data.more' })], { more })).to.eql(['a'])
      }
      expect(hiddenFields([text('a', { showWhen: 'Array.isArray(data.list) && data.list.length' })], { list: [] })).to.eql(['a'])
    })

    it('copes with no body, no data and gaps', () => {
      expect(shownWhen(undefined)).to.eql({})
      expect(shownWhen([null, 'text', text('a', { showWhen: true })])).to.eql({})
      expect(hiddenFields([text('a', { showWhen: 'data.b' })], undefined)).to.eql([])
    })
  })

  describe('follow-ups (showUnder)', () => {
    const pets = choice('pets', ['CAT', 'DOG', 'OTHER'])
    const other = text('petsOther', { showUnder: { id: 'pets', value: 'OTHER' } })

    it('show while their choice is selected, for one answer or several', () => {
      for (const yes of ['OTHER', ['CAT', 'OTHER']]) expect(hiddenFields([pets, other], { pets: yes })).to.eql([])
      for (const no of ['CAT', ['CAT'], [], null, undefined, '']) expect(hiddenFields([pets, other], { pets: no })).to.eql(['petsOther'])
    })

    it('need their showWhen as well', () => {
      const body = [pets, { ...other, showWhen: 'data.a || data.b' }]
      expect(hiddenFields(body, { pets: 'OTHER', a: true })).to.eql([])
      expect(hiddenFields(body, { pets: 'CAT', b: true })).to.eql(['petsOther'])
      expect(hiddenFields(body, { pets: 'OTHER' })).to.eql(['petsOther'])
    })

    it('are hidden with the question above, even if it keeps an answer', () => {
      const breed = choice('breed', ['OTHER'], { showUnder: { id: 'pets', value: 'DOG' } })
      const breedOther = text('breedOther', { showUnder: { id: 'breed', value: 'OTHER' } })
      const body = [pets, breed, breedOther]
      expect(hiddenFields(body, { pets: 'CAT', breed: 'OTHER' })).to.eql(['breed', 'breedOther'])
      expect(hiddenFields(body, { pets: 'DOG', breed: 'OTHER' })).to.eql([])
    })

    it('take true, false, null, numbers and any text', () => {
      for (const value of [true, false, null, 3, 'it\'s "odd" \\ \\" <b> & {{ x }}']) {
        const body = [choice('pets', [value]), text('petsOther', { showUnder: { id: 'pets', value } })]
        expect(shownWhen(body).petsOther[0]).to.not.match(/["<>&]|\{\{/)
        expect(hiddenFields(body, { pets: value })).to.eql([])
        expect(hiddenFields(body, { pets: 'no' })).to.eql(['petsOther'])
      }
    })

    it('are placed under the nearest question before them with that choice', () => {
      const second = { ...pets, showWhen: '!data.a' }
      expect(followUps([{ ...pets, showWhen: 'data.a' }, second, other]).get(second)).to.eql([other])
      expect(shownWhen([{ ...pets, showWhen: 'data.a' }, second, other]).petsOther).to.eql(['!data.a', "[].concat(data.pets).includes('OTHER')"])
      expect(followUps([other, pets]).size).to.equal(0)
      expect(followUps([{ type: 'Container', items: [pets] }, other]).size).to.equal(0)
      expect(followUps([pets, { ...other, showUnder: { id: 'pets', value: 'NOPE' } }]).size).to.equal(0)
      expect(followUps([{ ...pets, choices: undefined, choicesPath: 'data.list' }, other]).size).to.equal(1)
    })

    it('showWhenOf uses the data path it is given', () => {
      expect(showWhenOf(other, 'data.row')).to.equal("[].concat(data.row.pets).includes('OTHER')")
      expect(showWhenOf(text('a'))).to.equal(undefined)
    })
  })

  describe('the same id more than once', () => {
    it('shows while any of them does', () => {
      const body = [text('notes', { showWhen: 'data.a' }), text('notes', { showWhen: 'data.b' })]
      expect(hiddenFields(body, { a: true })).to.eql([])
      expect(hiddenFields(body, { b: true })).to.eql([])
      expect(hiddenFields(body, {})).to.eql(['notes'])
    })

    it('always shows if one of them does', () => {
      expect(shownWhen([text('notes', { showWhen: 'data.a' }), text('notes')])).to.eql({})
    })
  })

  describe('card lists', () => {
    const list = (body, rest) => ({ type: 'CardList', id: 'list', card: { body }, ...rest })
    const pets = choice('pets', ['OTHER'])
    const other = text('petsOther', { showUnder: { id: 'pets', value: 'OTHER' } })

    it('look for a follow-up\'s answer in the list\'s own data, not the card\'s', () => {
      expect(shownWhen([list([pets, other])]).petsOther).to.eql(["[].concat(internals.currentCardListData.list.pets).includes('OTHER')"])
      expect(hiddenFields([list([pets, other])], { pets: 'CAT' })).to.eql([])
    })

    it('hide their inputs when the list is hidden', () => {
      expect(hiddenFields([list([pets, other], { showWhen: 'data.a' })], { a: false })).to.eql(['pets', 'petsOther'])
    })

    it('don\'t change an input outside with the same id', () => {
      const inList = list([text('notes', { showWhen: 'data.a' })])
      expect(shownWhen([inList, text('notes', { showWhen: 'data.b' })])).to.eql({ notes: ['data.b'] })
      expect(shownWhen([text('notes'), inList])).to.eql({})
    })
  })
})
