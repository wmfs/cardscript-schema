/* eslint-env mocha */

const { expect } = require('chai')
const { dates, schema } = require('../lib')
const { parseDate, parseTime, split, read, toSaved, limitOf, check, isDayAllowed, isTimeAllowed } = dates

// The tests set the time zone: limits and typed dates are in local time, and the clocks change in it
const zone = process.env.TZ
const at = (y, mo, d, h = 0, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s)
const rule = (...args) => (check(...args) || {}).rule

describe('Dates (sc-34894)', () => {
  before(() => { process.env.TZ = 'Europe/London' })
  after(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  describe('saved dates', () => {
    const formats = {
      'from the database, with milliseconds': ['2027-01-15T10:30:00.000Z', [2027, 1, 15, 10, 30]],
      'in summer time, from the database': ['2026-07-15T09:30:00.000Z', [2026, 7, 15, 10, 30]],
      'from the picker': ['2026-07-15T10:30:00+01:00', [2026, 7, 15, 10, 30]],
      'midnight in summer time, from the picker': ['2026-07-15T00:00:00+01:00', [2026, 7, 15]],
      'from the day, month and year boxes': ['1980-07-01 00:00:00', [1980, 7, 1]],
      'a date': ['2026-07-15', [2026, 7, 15]],
      'a date with slashes': ['2026/07/15', [2026, 7, 15]],
      'an offset with no colon': ['2026-07-15T10:30:00-0500', [2026, 7, 15, 16, 30]]
    }
    for (const [name, [value, expected]] of Object.entries(formats)) {
      it(name, () => expect(parseDate(value)).to.eql(at(...expected)))
    }

    it('a Date', () => expect(parseDate(at(2026, 1, 2))).to.eql(at(2026, 1, 2)))

    it('null for anything else', () => {
      for (const value of [null, undefined, '', 'abc', '2026-02-30', '2026-13-01', '2026-01-01T25:00', '15/12/2026', {}, true]) {
        expect(parseDate(value), String(value)).to.equal(null)
      }
    })

    it('are written with the offset for that day, and read back the same', () => {
      expect(toSaved(at(2026, 12, 15, 14, 30))).to.equal('2026-12-15T14:30:00+00:00')
      expect(toSaved(at(2026, 7, 15, 14, 30))).to.equal('2026-07-15T14:30:00+01:00')
      expect(parseDate(toSaved(at(2026, 7, 15, 14, 30)))).to.eql(at(2026, 7, 15, 14, 30))
    })
  })

  describe('typed dates', () => {
    it('day first, with any separator, or a month name', () => {
      for (const text of ['15/12/2026', '15-12-2026', '15.12.2026', '15 12 2026', ' 15 / 12 / 2026 ', '15122026',
        '15 December 2026', '15 dec 2026', '15-Dec-2026']) {
        expect(read(text, 'date'), text).to.eql({ date: at(2026, 12, 15) })
      }
      expect(read('1/9/2026', 'date')).to.eql({ date: at(2026, 9, 1) })
      expect(read('1 Sept 2026', 'date')).to.eql({ date: at(2026, 9, 1) })
    })

    it('with a time', () => {
      for (const text of ['15/12/2026 14:30', '15/12/2026 1430', '15/12/2026, 14.30', '15 December 2026 at 2:30pm',
        '15.12.2026 2.30 PM', '15122026 14:30', '15 12 2026 1430']) {
        expect(read(text, 'datetime'), text).to.eql({ date: at(2026, 12, 15, 14, 30) })
      }
      expect(read('15/12/2026 14:30:15', 'datetime')).to.eql({ date: at(2026, 12, 15, 14, 30, 15) })
    })

    it('empty', () => {
      for (const value of [null, undefined, '', ' ', '//', '// ']) expect(read(value, 'date'), String(value)).to.equal(null)
    })

    it('never guesses a missing part', () => {
      const missing = (text, kind = 'date') => read(text, kind).missing
      expect(missing('15')).to.eql(['month', 'year'])
      expect(missing('15/12')).to.eql(['year'])
      expect(missing('31//2026')).to.eql(['month'])
      expect(missing('//2026')).to.eql(['day', 'month'])
      expect(missing('15/12/2026', 'datetime')).to.eql(['time'])
      expect(missing('// 14:30', 'datetime')).to.eql(['day', 'month', 'year'])
    })

    it('says what is wrong', () => {
      const problem = (text, kind = 'date') => read(text, kind).problem
      expect(problem('15/12/26')).to.equal('year')
      for (const text of ['31/2/2026', '29/2/2027', '0/1/2026', '12/13/2026', 'abc', '1/ju/2026', '1/2/2026 14:30', 'x//2026']) {
        expect(problem(text), text).to.equal('real')
      }
      expect(read('29/2/2028', 'date')).to.eql({ date: at(2028, 2, 29) })
      for (const text of ['15/12/2026 25:00', '15/12/2026 9', '15/12/2026 soon', '15/12/2026 13pm']) {
        expect(problem(text, 'datetime'), text).to.equal('time')
      }
    })

    it('not an hour the clocks skip', () => {
      expect(read('28/3/2027 01:30', 'datetime')).to.eql({ problem: 'time' })
      expect(read('28/3/2027 02:30', 'datetime')).to.eql({ date: at(2027, 3, 28, 2, 30) })
    })

    it('splits into boxes, and keeps what was typed', () => {
      expect(split('31//2026')).to.eql({ day: '31', month: '', year: '2026', time: '' })
      expect(split('31/2/2026 14:30')).to.eql({ day: '31', month: '2', year: '2026', time: '14:30' })
      expect(split(null)).to.eql({ day: '', month: '', year: '', time: '' })
    })
  })

  describe('times', () => {
    it('saved or typed', () => {
      expect(parseTime('14:30:00')).to.eql({ hour: 14, minute: 30, second: 0 })
      expect(parseTime('9:05')).to.eql({ hour: 9, minute: 5, second: 0 })
      expect(parseTime('930')).to.eql({ hour: 9, minute: 30, second: 0 })
      expect(parseTime('12am')).to.eql({ hour: 0, minute: 0, second: 0 })
      expect(parseTime('12:15 p.m.')).to.eql({ hour: 12, minute: 15, second: 0 })
      for (const text of ['24:00', '9', '12:60', '0am', 'noon', null]) expect(parseTime(text), String(text)).to.equal(null)
    })

    it('from a date and time', () => {
      expect(read('2026-07-15T09:30:00.000Z', 'time')).to.eql({ hour: 10, minute: 30, second: 0 })
    })
  })

  describe('min and max', () => {
    const now = at(2026, 12, 30, 14, 30, 20)
    const date = limits => ({ type: 'Input.Date', id: 'a', ...limits })
    const dateTime = limits => ({ type: 'Input.DateTime', id: 'a', ...limits })
    const time = limits => ({ type: 'Input.Time', id: 'a', ...limits })

    it('$TODAY is the whole of today', () => {
      for (const element of [date({ min: '$TODAY', max: '$TODAY' }), dateTime({ min: '$TODAY', max: '$TODAY' })]) {
        expect(rule(element, '2026-12-30T00:00:00+00:00', {}, now)).to.equal(undefined)
        expect(rule(element, '2026-12-30T23:59:59+00:00', {}, now)).to.equal(undefined)
        expect(rule(element, '2026-12-29T23:59:59+00:00', {}, now)).to.equal('minimumDate')
        expect(rule(element, '2026-12-31T00:00:00+00:00', {}, now)).to.equal('maximumDate')
      }
    })

    it('$NOW is this minute for a date and time, and today for a date', () => {
      const element = dateTime({ max: '$NOW' })
      expect(rule(element, '2026-12-30T14:30:59+00:00', {}, now)).to.equal(undefined)
      expect(rule(element, '2026-12-30T14:31:00+00:00', {}, now)).to.equal('maximumDate')
      expect(rule(dateTime({ min: '$NOW' }), '2026-12-30T14:30:00+00:00', {}, now)).to.equal(undefined)
      expect(rule(dateTime({ min: '$NOW' }), '2026-12-30T14:29:00+00:00', {}, now)).to.equal('minimumDate')
      expect(rule(date({ max: '$NOW' }), '2026-12-30T23:00:00+00:00', {}, now)).to.equal(undefined)
    })

    it('is worked out when checking, so it moves on after midnight', () => {
      const element = date({ max: '$TODAY' })
      expect(rule(element, '2026-12-31', {}, at(2026, 12, 30, 23, 59))).to.equal('maximumDate')
      expect(rule(element, '2026-12-31', {}, at(2026, 12, 31, 0, 0))).to.equal(undefined)
    })

    it('a fixed date allows any time that day. A date and time is to the minute', () => {
      expect(rule(dateTime({ max: '2026-12-15' }), '2026-12-15T18:00:00+00:00', {}, now)).to.equal(undefined)
      expect(rule(dateTime({ max: '2026-12-15T17:00:00' }), '2026-12-15T17:00:30+00:00', {}, now)).to.equal(undefined)
      expect(rule(dateTime({ max: '2026-12-15T17:00:00' }), '2026-12-15T17:01:00+00:00', {}, now)).to.equal('maximumDate')
      expect(rule(date({ min: '2027/02/10' }), '10/2/2027', {}, now)).to.equal(undefined)
      expect(rule(date({ min: '2027/02/10' }), '9/2/2027', {}, now)).to.equal('minimumDate')
    })

    it('another answer: compares the time too for a date and time, and only the day for a date', () => {
      const data = { from: '2026-12-15T14:00:00+00:00', nested: { from: '2026-12-15T14:00:00.000+00:00' } }
      expect(rule(dateTime({ min: '$.from' }), '2026-12-15T10:00:00+00:00', data, now)).to.equal('minimumDate')
      expect(rule(dateTime({ min: '$.from' }), '2026-12-15T14:00:00+00:00', data, now)).to.equal(undefined)
      expect(rule(date({ min: '$.nested.from' }), '2026-12-15T00:00:00+00:00', data, now)).to.equal(undefined)
      expect(rule(date({ min: '$.nested.from' }), '2026-12-14T23:00:00+00:00', data, now)).to.equal('minimumDate')
    })

    it('no limit while the other answer is empty or can\'t be read', () => {
      for (const from of [undefined, null, '', '31/2/2026']) {
        expect(limitOf(date({ min: '$.from' }), 'min', { from }, now)).to.equal(null)
      }
      expect(limitOf(date({ min: '$.a.b' }), 'min', undefined, now)).to.equal(null)
    })

    it('says which limit, for the message', () => {
      expect(check(date({ min: '2027-02-10' }), '2027-02-09', {}, now))
        .to.eql({ rule: 'minimumDate', limit: { date: at(2027, 2, 10), unit: 'day', from: '2027-02-10' } })
      expect(check(date({}), '31//2026', {}, now)).to.eql({ rule: 'realDate', problem: 'missing', missing: ['month'] })
    })

    it('nothing wrong with an empty answer', () => {
      expect(check(date({ min: '$TODAY' }), null, {}, now)).to.equal(null)
    })

    it('Input.Time: a time, this minute, or another answer', () => {
      const office = time({ min: '09:00', max: '17:00' })
      expect(rule(office, '08:59:00', {}, now)).to.equal('minimumDate')
      expect(rule(office, '09:00:00', {}, now)).to.equal(undefined)
      expect(rule(office, '17:00:59', {}, now)).to.equal(undefined)
      expect(rule(office, '17:01', {}, now)).to.equal('maximumDate')
      expect(rule(time({ max: '$NOW' }), '14:30', {}, now)).to.equal(undefined)
      expect(rule(time({ max: '$NOW' }), '14:31', {}, now)).to.equal('maximumDate')
      expect(rule(time({ min: '$.from' }), '10:00', { from: '10:30:00' }, now)).to.equal('minimumDate')
      expect(rule(office, 'soon', {}, now)).to.equal('realDate')
      expect(rule(time({ max: '$TODAY' }), '23:59', {}, now)).to.equal(undefined)
    })

    it('days in the calendar: any with a time that is allowed', () => {
      const element = dateTime({ min: '2026-12-15T17:00:00', max: '$NOW' })
      const allowed = day => isDayAllowed(element, day, {}, now)
      expect(['2026/12/14', '2026/12/15', '2026/12/30', '2026/12/31'].map(allowed)).to.eql([false, true, true, false])
    })

    it('hours and minutes in the clock: only limited on the first and last day', () => {
      const element = dateTime({ min: '2026-12-15T17:15:00', max: '$NOW' })
      const allowed = (day, hour, minute) => isTimeAllowed(element, day, hour, minute, {}, now)
      expect([16, 17, 18].map(hour => allowed('2026-12-15', hour, null))).to.eql([false, true, true])
      expect([14, 15].map(minute => allowed('2026-12-15', 17, minute))).to.eql([false, true])
      expect([0, 23].map(hour => allowed('2026-12-16', hour, null))).to.eql([true, true])
      expect([14, 15].map(hour => allowed('2026-12-30', hour, null))).to.eql([true, false])
      expect([30, 31].map(minute => allowed('2026-12-30', 14, minute))).to.eql([true, false])
      expect(allowed(null, 23, 59)).to.equal(true)
      expect(isTimeAllowed(time({ min: '09:30' }), null, 9, null, {}, now)).to.equal(true)
      expect(isTimeAllowed(time({ min: '09:30' }), null, 9, 29, {}, now)).to.equal(false)
    })
  })

  it('style on a date is picker or boxes', () => {
    for (const type of ['Input.Date', 'Input.DateTime']) {
      expect(schema.definitions[type].properties.style).to.eql({ $ref: '#/definitions/DateInputStyle' })
    }
    expect(schema.definitions.DateInputStyle.enum).to.eql(['picker', 'boxes'])
  })
})

describe('Date range (sc-34894)', () => {
  const now = new Date(2026, 11, 30, 14, 30)
  const range = { type: 'Input.DateRange', id: 'dates', startId: 'from', endId: 'to' }
  const check = (from, to, rest, data) => dates.checkRange({ ...range, ...rest }, { from, to, ...data }, now)

  it('either end can be open', () => {
    for (const [from, to] of [[null, null], ['2026-12-01', null], [null, '2026-12-01'], ['2026-12-01', '2026-12-01']]) {
      expect(check(from, to, { maxDays: 1, max: '$TODAY' })).to.equal(null)
    }
  })

  it('the end is not before the start, by day', () => {
    expect(check('2026-12-10', '2026-12-09')).to.eql({ rule: 'rangeOrder', end: 'end' })
    expect(check('2026-12-10T15:00:00+00:00', '2026-12-10T09:00:00+00:00')).to.equal(null)
  })

  it('min and max are for both ends, and it says which is wrong', () => {
    expect(check('31/12/2026', null, { max: '$TODAY' })).to.include({ rule: 'maximumDate', end: 'start' })
    expect(check('2026-12-30', '31/12/2026', { max: '$TODAY' })).to.include({ rule: 'maximumDate', end: 'end' })
    expect(check(null, '2026-12-01', { min: '$.opened' }, { opened: '2026-12-02' })).to.include({ rule: 'minimumDate', end: 'end' })
    expect(check('31/2/2026', null)).to.include({ rule: 'realDate', problem: 'real', end: 'start' })
  })

  it('maxDays counts both ends, and clock changes make no difference', () => {
    expect(check('2026-03-28', '2026-03-30', { maxDays: 3 })).to.equal(null)
    expect(check('2026-10-24', '2026-10-26', { maxDays: 3 })).to.equal(null)
    expect(check('2026-10-24', '2026-10-27', { maxDays: 3 })).to.eql({ rule: 'rangeLength', end: 'end', maxDays: 3 })
  })
})
