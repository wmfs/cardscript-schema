'use strict'

const dottie = require('dottie')

// Dates and times in a card (sc-34894). The one place that reads them and works out min and max, so what the
// user types, the picker, the check on submit and the error message can't disagree.
//
// An answer is a saved date or time, in any of the formats we store. While what the user typed isn't a real one
// ("31/2/2026", or "31//2026" from separate boxes), the answer is null, so nothing else on the card treats it as
// a date. What they typed is kept beside it (typedKey), so it isn't lost and the card can't be submitted.
//
// min and max are:
// - $TODAY: the whole of today
// - $NOW: this minute
// - $.path: another answer, or a date in the card's data. No limit while it's empty
// - a date, a date and time, or for Input.Time a time ("09:00")
// They're worked out when checking, not when the card opens, so a card left open overnight is right.
// All in local time.

// Input.DateRange isn't here: it has two answers. See checkRange
const KINDS = { 'Input.Date': 'date', 'Input.DateTime': 'datetime', 'Input.Time': 'time' }
const kindOf = ({ type }) => KINDS[type]

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** Where what the user typed is kept, beside the answer, while it isn't a real date or time */
const typedKey = id => `${id}_$TYPED`

const pad = (n, length = 2) => String(n).padStart(length, '0')
const isEmpty = value => value === null || value === undefined || value === ''

// Saved formats: 2026-12-15, 2026/12/15, with a time after a T or a space, with or without seconds,
// milliseconds and an offset
const SAVED = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?)?$/

/**
 * A saved date, in any format we store.
 * @param {string|number|Date} value
 * @returns {Date|null} null if it isn't one
 */
function parseDate (value) {
  if (isEmpty(value)) return null
  if (value instanceof Date || typeof value === 'number') {
    const date = new Date(value)
    return isNaN(date) ? null : date
  }
  const match = typeof value === 'string' && value.trim().match(SAVED)
  if (!match) return null

  const [year, month, day, hour = 0, minute = 0, second = 0] = [match[1], match[3], match[4], match[5], match[6], match[7]].map(n => n && Number(n))
  if (!isRealDay(year, month, day) || hour > 23 || minute > 59 || second > 59) return null

  const offset = match[8]
  if (!offset) return new Date(year, month - 1, day, hour, minute, second)
  const [, sign, hours, minutes = 0] = offset === 'Z' ? [null, '+', 0, 0] : offset.match(/([+-])(\d{2}):?(\d{2})?/)
  const offsetMinutes = (Number(hours) * 60 + Number(minutes)) * (sign === '-' ? -1 : 1)
  return new Date(Date.UTC(year, month - 1, day, hour, minute - offsetMinutes, second))
}

function isRealDay (year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/**
 * A time, as saved or typed: 14:30, 14:30:15, 14.30, 1430, 2:30pm, 2pm
 * @returns {object|null} { hour, minute, second }
 */
function parseTime (value) {
  const match = typeof value === 'string' &&
    value.trim().match(/^(\d{1,2})(?:[:.]?(\d{2}))?(?:[:.](\d{2}))?(?:\.\d+)?\s*(am|pm|a\.m\.|p\.m\.)?$/i)
  if (!match) return null
  const half = match[4] && match[4][0].toLowerCase()
  // "9" could be morning or evening
  if (match[2] === undefined && !half) return null

  let hour = Number(match[1])
  const minute = Number(match[2] || 0)
  const second = Number(match[3] || 0)
  if (half) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (half === 'p' ? 12 : 0)
  }
  return hour > 23 || minute > 59 || second > 59 ? null : { hour, minute, second }
}

/**
 * The day, month, year and time in what the user typed, as text. Any of them can be ''.
 * Day first: 15/12/2026, 15-12-2026, 15.12.2026, 15 December 2026, 15122026, then a time.
 */
function split (text) {
  const typed = String(isEmpty(text) ? '' : text).trim()
  const eight = typed.match(/^(\d{2})(\d{2})(\d{4})(?!\d)(.*)$/)
  // A year is never a time: "// 14:30" is a time with no date
  const parts = eight ||
    typed.match(/^([^\s/.-]*)\s*[\s/.-]\s*([^\s/.-]*)\s*[\s/.-]\s*(?!\d{1,2}[:.]\d{2})([^\s/.,-]*)(.*)$/) ||
    typed.match(/^([^\s/.-]*)\s*[\s/.-]\s*([^\s/.-]*)()()$/) ||
    [null, typed, '', '', '']
  return { day: parts[1], month: parts[2], year: parts[3], time: parts[4].replace(/^[\s,]*(at\s+)?/i, '').trim() }
}

function monthNumber (text) {
  if (/^\d{1,2}$/.test(text)) return Number(text)
  const name = text.toLowerCase()
  // sept is the only usual short form that isn't the first three letters
  const index = name.length < 3 ? -1 : MONTHS.findIndex(month => month.startsWith(name))
  return index + 1
}

/**
 * An answer, saved or typed.
 * @param {string|Date} value
 * @param {string} kind 'date', 'datetime' or 'time'
 * @returns {object|null} null when it's empty, otherwise one of
 * - { date } for a date, { hour, minute, second } for a time
 * - { problem, missing }: what's wrong with it. problem is 'missing' (missing is a list of day, month, year and
 *   time), 'year' (not 4 numbers), 'time' (not a real time) or 'real' (not a real date)
 */
function read (value, kind) {
  if (isEmpty(value) || (typeof value === 'string' && !value.trim())) return null

  if (kind === 'time') {
    // A time saved as a date and time still has a time in it
    const date = parseDate(value)
    if (date) return { hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds() }
    return parseTime(value) || { problem: 'time' }
  }

  const saved = parseDate(value)
  if (saved) return { date: saved }

  const { day, month, year, time } = split(value)
  if (!day && !month && !year && !time) return null

  const missing = Object.entries({ day, month, year, ...(kind === 'datetime' ? { time } : {}) })
    .filter(([, part]) => !part)
    .map(([name]) => name)

  // Wrong comes before missing where both are true: "abc" isn't a date with no month
  if ([day, year].some(part => part && !/^\d+$/.test(part)) || (month && !monthNumber(month))) return { problem: 'real' }
  if (kind === 'date' && time) return { problem: 'real' }
  if (missing.length) return { problem: 'missing', missing }
  if (year.length !== 4) return { problem: 'year' }

  const [y, m, d] = [Number(year), monthNumber(month), Number(day)]
  if (!isRealDay(y, m, d)) return { problem: 'real' }

  if (kind === 'date') return { date: new Date(y, m - 1, d) }

  const at = parseTime(time)
  if (!at) return { problem: 'time' }
  const date = new Date(y, m - 1, d, at.hour, at.minute, at.second)
  // An hour that the clocks skipped
  return date.getHours() === at.hour ? { date } : { problem: 'time' }
}

/** A date in the format the pickers save, 2026-12-15T14:30:00+00:00, with the offset for that day */
function toSaved (date) {
  const offset = -date.getTimezoneOffset()
  const [hours, minutes] = [Math.floor(Math.abs(offset) / 60), Math.abs(offset) % 60]
  return `${toDay(date, '-')}T${toTime(date)}${offset < 0 ? '-' : '+'}${pad(hours)}:${pad(minutes)}`
}

const toDay = (date, separator) => [pad(date.getFullYear(), 4), pad(date.getMonth() + 1), pad(date.getDate())].join(separator)
const toTime = date => [date.getHours(), date.getMinutes(), date.getSeconds()].map(n => pad(n)).join(':')

/**
 * What min or max means now.
 * @param {object} element
 * @param {string} name 'min' or 'max'
 * @param {object} data the card's data, for $. paths
 * @param {Date} now
 * @returns {object|null} null for no limit. { date, unit, from } or, for a time, { minutes, unit, from }: unit is
 * 'day' when any time on that day will do, otherwise 'minute'. from is what the card says, e.g. $TODAY
 */
function limitOf (element, name, data, now = new Date()) {
  const from = element[name]
  if (isEmpty(from)) return null
  const kind = kindOf(element)
  const value = typeof from === 'string' && from.startsWith('$.') ? dottie.get(data || {}, from.slice(2)) : from

  if (kind === 'time') {
    if (value === '$TODAY') return null
    const time = value === '$NOW' ? { hour: now.getHours(), minute: now.getMinutes() } : read(value, 'time')
    return time && !time.problem ? { minutes: time.hour * 60 + time.minute, unit: 'minute', from } : null
  }

  if (value === '$TODAY') return { date: now, unit: 'day', from }
  if (value === '$NOW') return { date: now, unit: kind === 'date' ? 'day' : 'minute', from }

  const date = parseDate(value)
  if (!date) return null
  const isDay = kind === 'date' || (typeof value === 'string' && !value.includes(':'))
  return { date, unit: isDay ? 'day' : 'minute', from }
}

// To compare two dates by day or by minute
const inUnits = (date, unit) => unit === 'day' ? Number(toDay(date, '')) : Math.floor(date.getTime() / 60000)

/**
 * What's wrong with an answer now, if anything. An empty answer is fine: that's what required is for.
 * @param {object} element an Input.Date, Input.DateTime or Input.Time, with its min and max
 * @param {string|Date} value
 * @param {object} data the card's data, for $. paths
 * @param {Date} now
 * @returns {object|null} { rule: 'realDate', problem, missing } (see read), or
 * { rule: 'minimumDate' or 'maximumDate', limit } (see limitOf)
 */
function check (element, value, data, now = new Date()) {
  const answer = read(value, kindOf(element))
  if (!answer) return null
  if (answer.problem) return { rule: 'realDate', ...answer }

  for (const [name, rule, sign] of [['min', 'minimumDate', 1], ['max', 'maximumDate', -1]]) {
    const limit = limitOf(element, name, data, now)
    if (!limit) continue
    const difference = answer.date
      ? inUnits(answer.date, limit.unit) - inUnits(limit.date, limit.unit)
      : answer.hour * 60 + answer.minute - limit.minutes
    if (difference * sign < 0) return { rule, limit }
  }
  return null
}

/**
 * What's wrong with a range of dates now, if anything: the first thing to put right. Either end can be empty.
 * Both ends must be within min and max, and the days include both ends.
 * @param {object} element an Input.DateRange, with startId, endId, min, max and maxDays
 * @param {object} data the card's data, with the answers in data[startId] and data[endId]
 * @param {Date} now
 * @returns {object|null} what check returns, with end: 'start' or 'end', or
 * { rule: 'rangeOrder', end: 'end' } or { rule: 'rangeLength', end: 'end', maxDays }
 */
function checkRange (element, data, now = new Date()) {
  const { startId, endId, min, max, maxDays } = element
  const day = { type: 'Input.Date', min, max }
  const [start, finish] = [startId, endId].map(id => dottie.get(data || {}, id))

  for (const [end, value] of [['start', start], ['end', finish]]) {
    const wrong = check(day, value, data, now)
    if (wrong) return { ...wrong, end }
  }

  const [first, last] = [start, finish].map(value => read(value, 'date'))
  if (!first || !last) return null
  const days = dayNumber(last.date) - dayNumber(first.date) + 1
  if (days < 1) return { rule: 'rangeOrder', end: 'end' }
  if (maxDays && days > maxDays) return { rule: 'rangeLength', end: 'end', maxDays }
  return null
}

// Counts days, whatever the clocks do
const dayNumber = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000

/**
 * Whether a day can be chosen in a calendar: some time on it is allowed.
 * @param {string|Date} day
 */
function isDayAllowed (element, day, data, now) {
  return !check({ ...element, type: 'Input.Date' }, day, data, now)
}

/**
 * Whether a time can be chosen in a clock.
 * @param {string|Date} day the day it's on. Not used for Input.Time
 * @param {number} hour
 * @param {number|null} minute null for whether any minute in the hour is allowed
 */
function isTimeAllowed (element, day, hour, minute, data, now) {
  const allowed = m => {
    const time = `${pad(hour)}:${pad(m)}`
    if (kindOf(element) === 'time') return !check(element, time, data, now)
    const date = parseDate(day)
    return !date || !check(element, new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, m), data, now)
  }
  // The limits are a range, so the ends of the hour and the limits themselves are enough, but it's only 60
  return isEmpty(minute) ? Array.from({ length: 60 }, (_, m) => m).some(allowed) : allowed(minute)
}

module.exports = { kindOf, typedKey, parseDate, parseTime, split, read, toSaved, toTime, limitOf, check, checkRange, isDayAllowed, isTimeAllowed }
