'use strict'

const { pluginElement } = require('./plugins')
const dates = require('./dates')

// Which inputs are showing (sc-35471). The one place that works it out from showWhen and showUnder, so the
// card, its error summary and the host app can't disagree.
//
// An input shows while its own showWhen, its parents' and its showUnder are all true. showUnder (sc-34906)
// puts a follow-up input under a choice, e.g. a text box under "Other":
//   { type: 'Input.Text', id: 'reasonOther', showUnder: { id: 'reason', value: 'OTHER' } }
// It stays a separate element in the card, and also only shows while the question above it does.
//
// Conditions are JavaScript expressions, as in showWhen. They're safe to put in a double-quoted attribute
// if the card's own showWhens are.

// "The question above is answered with this value". One answer or a list, so it works for radios,
// dropdowns and checkboxes. In single quotes with nothing that needs escaping in an attribute
function showUnderCondition (showUnder, dataPath = 'data') {
  if (!showUnder || !showUnder.id) return undefined
  const { id, value } = showUnder
  const literal = typeof value === 'string'
    ? `'${JSON.stringify(value).slice(1, -1).replace(/\\"/g, '\\u0022').replace(/['<>&{}]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))}'`
    : JSON.stringify(value)
  return `[].concat(${dataPath}.${id}).includes(${literal})`
}

/**
 * An element's own condition: its showWhen and the one its showUnder implies.
 * @param {object} element
 * @param {string} dataPath where its answers are: 'data', or the card list's own data
 * @returns {string|undefined} undefined when it has neither
 */
function showWhenOf ({ showWhen, showUnder }, dataPath) {
  const own = typeof showWhen === 'string' && showWhen.trim() ? showWhen.trim() : undefined
  const implied = showUnderCondition(showUnder, dataPath)
  return own && implied ? `${implied} && (${own})` : implied || own
}

/** Where the answers of the inputs in a card list are, while one of its cards is open */
const cardListDataPath = id => `internals.currentCardListData.${id}`

/**
 * The follow-ups that can be placed under a choice. One that can't (no ChoiceSet with that id before it in the
 * same list of elements, or no choice with that value) shows where it is in the card, on the same condition.
 * @param {Array} body
 * @returns {Map} ChoiceSet element to its follow-up elements, in card order. By element, not id: a card can
 * have two questions with the same id
 */
function followUps (body) {
  const byParent = new Map()

  function walk (node) {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      node.forEach((element, i) => {
        const parent = findParent(element, node.slice(0, i))
        if (parent) byParent.set(parent, [...(byParent.get(parent) || []), element])
      })
    }
    Object.values(node).forEach(walk)
  }

  walk(body)
  return byParent
}

function findParent (element, before) {
  if (!element || typeof element.type !== 'string' || !element.type.startsWith('Input.')) return undefined
  const { showUnder } = element
  if (!showUnder || !showUnder.id) return undefined
  // The nearest one: a card can have several with the same id, each with its own showWhen
  return [...before].reverse().find(e => e && e.type === 'Input.ChoiceSet' && e.id === showUnder.id && hasChoice(e, showUnder.value))
}

// Choices from data (choicesPath) aren't known yet
function hasChoice ({ choices, choicesPath }, value) {
  if (choicesPath) return true
  return Array.isArray(choices) && choices.some(c => c && c.value === value)
}

/**
 * For each input id, the conditions that must all be true for it to show: its own and every parent's.
 * Inputs that always show aren't in the result.
 * - The same id more than once: it shows while any of them does
 * - In a card list: conditions from its showUnder use the list's own data. An input with the same id outside a
 *   card list wins, as data.<id> is that one's
 * @param {Array} body
 * @returns {object} { id: [conditions] }
 */
function shownWhen (body) {
  const inCard = new Map()
  const inCardLists = new Map()

  for (const { element, conditions, cardList } of placesOf(body)) {
    if (!isInput(element)) continue
    const found = cardList === undefined ? inCard : inCardLists
    found.set(element.id, [...(found.get(element.id) || []), conditions])
  }

  const result = {}
  for (const [id, places] of new Map([...inCardLists, ...inCard])) {
    const conditions = anyOf(places)
    if (conditions.length) result[id] = conditions
  }
  return result
}

const isInput = ({ type, id }) => typeof type === 'string' && type.startsWith('Input.') && !!id

/**
 * Every element in the card, in order, with the conditions that must all be true for it to show.
 * @returns {Array} [{ element, conditions, cardList, keepFrom }]: cardList is the id of the list it's in. keepFrom
 * is how many of the conditions belong to the nearest of it and its parents with keepWhenHidden, and those above
 */
function placesOf (body) {
  const under = new Map()
  for (const [parent, elements] of followUps(body)) {
    for (const element of elements) under.set(element, parent)
  }

  const ownConditions = (element, dataPath) => [
    ...(under.has(element) ? ownConditions(under.get(element), dataPath) : []),
    showWhenOf(element, dataPath)
  ].filter(c => c)

  const places = []

  function walk (node, parents, cardList, parentKeepFrom) {
    if (Array.isArray(node)) {
      node.forEach(child => walk(child, parents, cardList, parentKeepFrom))
      return
    }
    if (!node || typeof node !== 'object') return

    const conditions = [...parents, ...ownConditions(node, cardList === undefined ? 'data' : cardListDataPath(cardList))]
    const keepFrom = node.keepWhenHidden === true ? conditions.length : parentKeepFrom
    if (typeof node.type === 'string') places.push({ element: node, conditions, cardList, keepFrom })

    const inside = node.type === 'CardList' ? node.id : cardList
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'showWhen' && value && typeof value === 'object') walk(value, conditions, inside, keepFrom)
    }
  }

  walk(body, [], undefined, undefined)
  return places
}

// Conditions for something in several places: it shows while any of them does. None if one always shows
function anyOf (places) {
  if (places.some(all => all.length === 0)) return []
  return places.length === 1
    ? places[0]
    : [places.map(all => `(${all.map(c => `(${c})`).join(' && ')})`).join(' || ')]
}

/**
 * Ids of the inputs that are hidden now. A condition that can't be worked out (it uses something only the
 * rendered card has) counts as true, so an input is never treated as hidden by mistake.
 * @param {Array} body
 * @param {object} data the card's data
 * @param {object} $q Quasar's $q, for conditions on screen size
 * @returns {string[]}
 */
function hiddenFields (body, data, $q = {}) {
  return Object.entries(shownWhen(body))
    .filter(([, conditions]) => !conditions.every(condition => isTrue(condition, data, $q)))
    .map(([id]) => id)
}

function isTrue (condition, data, $q) {
  try {
    return !!new Function('data', '$q', `return (${condition})`)(data, $q) // eslint-disable-line no-new-func
  } catch (err) {
    return true
  }
}

// Clearing hidden answers on submit
//
// A hidden answer goes back to its default when the user could have given it: it was showing at some point
// since the card opened, or it changed. One that has been hidden all along and hasn't changed is left alone, as
// the card may only have loaded it for something else to use, or this user may not be allowed to see it.
// keepWhenHidden on an input keeps its answer. On a container it keeps what was showing in it when it was hidden, so
// "Other: please specify" is still cleared if "Other" isn't ticked.
//
// So a host remembers what was hidden when the card opened (trackHidden), and uses it on submit (clearHidden).

/**
 * The answers that have been hidden, and unchanged, since the card opened.
 * @param {Array} body
 * @param {object} data the card's data
 * @param {object} [options]
 * @param {object} [options.start] the last result, or nothing when the card opens. An answer that is showing now
 * is dropped from it for good
 * @param {object} [options.before] the data before the host changed it, e.g. with a state machine's result. Hidden
 * answers it changed are added, as the user didn't give them
 * @returns {object} { id: { key: value } }. Plain data, so it can be saved with a draft
 */
function trackHidden (body, data, { start, before } = {}) {
  const result = {}
  if (start && !before && Object.keys(start).length === 0) return result

  for (const { id, keys, conditions } of answersIn(body)) {
    if (isShowing(conditions, data)) continue
    if (!start || (before && !sameAnswer(keys, before, data))) result[id] = copy(pick(keys, data))
    else if (Object.hasOwn(start, id)) result[id] = start[id]
  }
  return result
}

/**
 * The card's data to submit, with hidden answers cleared. Clearing one can hide another (a follow-up of a
 * follow-up), so it checks again until nothing more is hidden.
 * @param {Array} body
 * @param {object} data the card's data, which isn't changed
 * @param {object} [options]
 * @param {object} [options.start] from trackHidden
 * @param {object} [options.defaults] starting values by key, from cardscript-extract-defaults. Without one it's null
 * @returns {object}
 */
function clearHidden (body, data, { start = {}, defaults = {} } = {}) {
  const result = { ...data }
  let left = answersIn(body).filter(({ id, keys, isLookup }) =>
    !(Object.hasOwn(start, id) && sameAnswer(keys, start[id], data)) &&
    // A lookup without a starting state would break if it were null
    !(isLookup && !isAnswered(defaults[id]))
  )

  for (;;) {
    const hidden = left.filter(({ conditions, places }) =>
      !isShowing(conditions, result) && !places.some(place => isKept(place, result)))
    if (!hidden.length) return result

    for (const { keys } of hidden) {
      for (const key of keys) {
        if (isAnswered(result[key])) result[key] = isAnswered(defaults[key]) ? copy(defaults[key]) : null
      }
    }
    left = left.filter(answer => !hidden.includes(answer))
  }
}

// What a user can answer: inputs, selections in a List, and lookups (Action.Execute with ctxPaths), by id, with
// every data key each one writes to. Not those in a card list: they're saved in its rows
function answersIn (body) {
  const byId = new Map()

  for (const { element, conditions, cardList, keepFrom } of placesOf(body)) {
    if (cardList !== undefined || !element.id) continue
    const isLookup = element.type === 'Action.Execute' && !!element.ctxPaths
    const isSelection = element.type === 'List' && ['single', 'multi'].includes(element.selectionType)
    if (!isInput(element) && !isLookup && !isSelection) continue

    const answer = byId.get(element.id) || { id: element.id, keys: new Set(), places: [], isLookup }
    for (const key of keysOf(element)) answer.keys.add(key)
    answer.places.push({ conditions, keepFrom })
    byId.set(element.id, answer)
  }

  return [...byId.values()].map(({ keys, ...answer }) => ({
    ...answer,
    // An input can have the same id as another's extra key. Then it's that input's
    keys: [...keys].filter(key => key === answer.id || !byId.has(key)),
    conditions: anyOf(answer.places.map(({ conditions }) => conditions))
  }))
}

// An input's id, and what it keeps beside it
function keysOf (element) {
  const { type, id } = element
  const plugin = pluginElement(type)
  if (plugin) return [id, ...Object.keys((plugin.defaults && plugin.defaults(element)) || {})]
  if (type === 'Input.ChoiceSet' && element.choicesPath) return [id, `${id}SelectedChoices`]
  if (dates.kindOf(element)) return [id, dates.typedKey(id)]
  // Its answers are under their own ids, not the element's
  if (type === 'Input.DateRange') return [element.startId, element.endId]
  if (type === 'Input.Signature' && element.allowNameInput) return [id, `${id}Name`]
  return [id]
}

// Without $q: a condition on screen size counts as true, so turning a phone round doesn't clear an answer
const isShowing = (conditions, data) => conditions.every(condition => isTrue(condition, data))

// Hidden by something with keepWhenHidden, and not by anything inside that
const isKept = ({ conditions, keepFrom }, data) => keepFrom !== undefined &&
  !isShowing(conditions.slice(0, keepFrom), data) && isShowing(conditions.slice(keepFrom), data)

const isAnswered = value => value !== null && value !== undefined
const copy = value => value === undefined ? null : JSON.parse(JSON.stringify(value))
const pick = (keys, data) => Object.fromEntries(keys.map(key => [key, isAnswered(data[key]) ? data[key] : null]))
const sameAnswer = (keys, a, b) => JSON.stringify(pick(keys, a)) === JSON.stringify(pick(keys, b))

module.exports = { showWhenOf, followUps, shownWhen, hiddenFields, trackHidden, clearHidden, cardListDataPath }
