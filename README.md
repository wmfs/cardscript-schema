# cardscript-schema

[![Tymly Cardscript](https://img.shields.io/badge/tymly-cardscript-blue.svg)](https://tymly.io/)
[![CircleCI](https://circleci.com/gh/wmfs/cardscript-schema.svg?style=svg)](https://circleci.com/gh/wmfs/cardscript-schema)
[![npm (scoped)](https://img.shields.io/npm/v/@wmfs/cardscript-schema.svg)](https://www.npmjs.com/package/@wmfs/cardscript-schema) 
[![codecov](https://codecov.io/gh/wmfs/cardscript-schema/branch/master/graph/badge.svg)](https://codecov.io/gh/wmfs/cardscript-schema) 
[![CodeFactor](https://www.codefactor.io/repository/github/wmfs/cardscript-schema/badge)](https://www.codefactor.io/repository/github/wmfs/cardscript-schema) 
[![Dependabot badge](https://img.shields.io/badge/Dependabot-active-brightgreen.svg)](https://dependabot.com/) 
[![Commitizen friendly](https://img.shields.io/badge/commitizen-friendly-brightgreen.svg)](http://commitizen.github.io/cz-cli/) 
[![JavaScript Style Guide](https://img.shields.io/badge/code_style-standard-brightgreen.svg)](https://standardjs.com) 
[![license](https://img.shields.io/github/license/mashape/apistatus.svg)](https://github.com/wmfs/tymly/blob/master/packages/concrete-paths/LICENSE)

> Contains a JSON Schema for Cardscript, along with a validation utility.

## <a name="install"></a>Install
```bash
$ npm install cardscript-schema --save
```

## <a name="usage"></a>Usage

```javascript
const cardscriptSchema = require('@wmfs/cardscript-schema')

const result = cardscriptSchema.validateForm(
  {
    "type": "AdaptiveCard",
    "body": [
      {
        "type": "TextBlock",
        "text": "Change me!",
        "color": "attention",
        "horizontalAlignment": "center"
      }
    ],
    "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
    "version": "1.0"
  }
)

if (result.elementsValid) {
  // All is well!!
} else {
  // Do something with result.errors array.
}

```

## <a name="shared-attributes"></a>Shared attributes

These attributes are defined once and used by every component that supports them, so they have the same name, type, description and behaviour everywhere:

- `id`, `title`, `subtitle`, `icon`, `tooltip`
- `showWhen`, `disableWhen` (expressions)
- `showUnder` (inputs: the choice of an earlier `Input.ChoiceSet` to show under)
- `validation`, `onChangeResetDataPaths`, `onSelectionEndpoint`

- Each one is `definitions["attribute.<name>"]`; components reference it with `{ "$ref": "#/definitions/attribute.<name>" }`
- `definitions.attributes` checks them on every element and action, nested ones included, whatever the element type
- To add one: add `attribute.<name>`, add it to `definitions.attributes.properties`, and reference it from each component that supports it

## <a name="visibility"></a>Which inputs are showing

`visibility` is the one place that works out whether an input is showing, from `showWhen` (its own and its parents') and `showUnder`. cardscript-to-quasar uses it for the card and its error summary. A host app can use it so a hidden input doesn't block a submit.

```javascript
const { visibility } = require('@wmfs/cardscript-schema')

visibility.hiddenFields(card.body, data) // ['reasonOther']
```

- `hiddenFields(body, data, $q)`: ids of the inputs hidden now. A condition that can't be worked out counts as showing. `$q` is only needed if a `showWhen` uses it
- `shownWhen(body)`: `{ id: [conditions] }`, all of which must be true. Inputs that always show are left out
- The same id more than once: it shows while any of them does
- Inputs in a card list use the list's own data for `showUnder`
- `followUps(body)`, `showWhenOf(element, dataPath)` and `cardListDataPath(id)`: for building the card

### Clearing hidden answers

An answer the user hides, e.g. "Other: please specify" after "Other" is unticked, shouldn't be submitted. A host app clears them like this:

```javascript
let start = visibility.trackHidden(body, data)                         // when the card opens
start = visibility.trackHidden(body, data, { start })                  // each time the data changes
start = visibility.trackHidden(body, data, { start, before })          // after the host changes the data itself
const output = visibility.clearHidden(body, data, { start, defaults }) // on submit, once the card is valid
```

- A hidden answer goes back to its default (from cardscript-extract-defaults, otherwise `null`) if it has been showing since the card opened, or has changed
- One that has been hidden all along and hasn't changed is left alone: the card may have loaded it for something else to use
- Clearing one answer can hide another, so it carries on until nothing more is hidden
- It covers inputs, with what they keep beside their answer (e.g. an address picker's fields), selections in a `List`, and lookups. It doesn't cover inputs in a card list, or the position from an `Input.Map`
- A condition that fails counts as showing, so its answer is kept. Allow for a cleared answer being `null`: `(data.reasons || []).includes('OTHER')`
- `$q` isn't used, so an answer isn't cleared because the screen size changed
- `start` is plain data. Save it with a draft, so reopening the draft doesn't lose track
- `clearHidden` returns a copy of the data

To keep an answer when it's hidden, set `keepWhenHidden` on the input. On a container, it keeps the answers that were showing in it when the container is hidden:

```json
{ "type": "Input.Text", "id": "reason", "showWhen": "data.status === 'OPEN'", "keepWhenHidden": true }
```

## <a name="dates"></a>Dates and times

`dates` is the one place that reads dates and times and works out their `min` and `max`. The host app's date inputs, cardscript-to-vuelidate and the error messages all use it, so they can't disagree.

```javascript
const { dates } = require('@wmfs/cardscript-schema')

const element = { type: 'Input.DateTime', id: 'visitedAt', max: '$NOW' }
dates.check(element, '2026-12-15T14:30:00+00:00', data) // null: nothing wrong
dates.check(element, '31/2/2026 14:30', data)           // { rule: 'realDate', problem: 'real' }
```

| `min` or `max` | `Input.Date` | `Input.DateTime` | `Input.Time` |
|---|---|---|---|
| `$TODAY` | Today | Any time today | Ignored |
| `$NOW` | Today | This minute | This minute |
| `$.path` (another answer, or card data) | Compares the day | Compares the date and time | Compares the time |
| A fixed value | `2026-01-31` | `2026-01-31` (any time that day) or `2026-01-31T09:00:00` | `09:00` |

- Limits are worked out when checking, in local time, so a card left open overnight is right. A `$.` path with no date in it is no limit
- While what the user typed isn't a real date, the answer is `null` and what they typed (`31/2/2026`, or `31//2026` when the month is missing) is in `data.<id>_$TYPED` (`typedKey(id)`). The answer fails `realDate`, so it can't be submitted
- `check(element, value, data, now)`: what's wrong, as `{ rule, ... }`, or `null`. `rule` is `realDate`, `minimumDate` or `maximumDate`
- `Input.DateRange` saves two dates, under `startId` and `endId`. `checkRange(element, data, now)` checks each end, then that the end isn't before the start (`rangeOrder`), then `maxDays` (`rangeLength`). Either end can be empty, unless `validation.required` is set. The end date means the whole of that day
- `read(value, kind)`: a saved or typed answer. `isDayAllowed` and `isTimeAllowed`: for a calendar and a clock. `toSaved(date)`: the format to save

## <a name="action-buttons"></a>Action buttons

Every action that shows a button (`Action.Submit`, `Action.Cancel`, `Action.PushCard` and the rest) takes the same `style`, `icon` and `tooltip` (`definitions.ButtonStyle`).

| `style` | Looks | Use for |
|---|---|---|
| `start` | Green | Beginning a form or task |
| `primary` | Blue | The main action |
| `secondary` | Outlined | Other actions, e.g. Back or Cancel |
| `quiet` | Text only | Minor actions |
| `warning` | Red | Destructive actions. Say what it does, e.g. "Delete audit" |

- Left out: Submit is `start`; Cancel, NextTab and PreviousTab are `secondary`; the rest are `primary`
- `positive` and `standard` (Adaptive Cards) still work, as `start` and `secondary`
- Any other `style` on these actions is an error, nested actions included (`definitions.attributes` checks it)
- `color` changes the colour but keeps the style
- `icon` shows before the title. With no title it's a round icon button, named by its `tooltip`

## <a name="plugins"></a>Plugins

Elements that aren't part of core cardscript, such as Tymly's `Input.Address` (`@wmfs/tymly-address-picker`), live in plugin packages. A plugin owns its element's schema, builder, validation and default values.

```js
module.exports = {
  name: '@wmfs/tymly-address-picker',
  elements: {
    'Input.Address': {
      schema,      // JSON Schema for the element; can $ref core definitions such as #/definitions/attribute.id
      builder,     // (definition, options, helpers) => Quasar template (cardscript-to-quasar)
      defaults,    // optional: element => ({ dataKey: value }) (cardscript-extract-defaults)
      validation,  // optional: element => ({ rules: { dataKey: { rule: value } }, messages: { dataKey: text } }) (cardscript-to-vuelidate)
      summaryFields, // optional: element => [{ id, title, ask }], the inputs it validates, in order, for the error summary (cardscript-to-quasar)
      component    // optional: name of the Vue component the builder renders; the app registers it
    }
  }
}
```

- Register each plugin once at start-up: `registerPlugin(plugin)`
- `getSchema()` returns the schema with plugin elements added; `validateForm` uses it
- `helpers` passed to a builder: `ComponentBuilder` (use this one: its data paths work in card lists and API lookups), `applyElementLayout`, `applyComponentId`, `applySpacing`, `applySeparator`, `inspect`
- The registry is shared through `globalThis[Symbol.for('wmfs.cardscript.plugins')]`, so packages that don't depend on cardscript-schema (cardscript-to-quasar, cardscript-extract-defaults) see the same plugins
- The component gallery and `cardscript-check --plugin ./lib/plugin` (`@wmfs/cardscript-attributes`) pick plugin elements up
- A plugin element can't contain other cardscript elements (it can use any Vue components it likes). This is deliberate: lookups use independent inputs and `Action.Execute` (see Lookups), not a container (`Input.ApiLookup` was removed in sc-35263)

## <a name="host"></a>Host

Cards never call a backend themselves. When a card needs to open something, fetch data or upload a file, the template calls `host(request)` and the host app answers it.

- The host app passes its handler to the card component: `host(request, vm)`. `vm` is the rendered card
- No handler: requests do nothing
- Requests carry the card's attributes as written (`stateMachineName`, `endpoint`, `onSelectionEndpoint`, `onUploadEndpoint`, launches). The host decides what they mean
- `from` says which element, action or attribute asked
- Builders make requests with `hostRequest` from cardscript-to-quasar (`lib/utils/host-request.js`)

| `type` | `from` | Other fields | Host should |
|---|---|---|---|
| `launch` | `Action.PushCard`, `Action.ReplaceCard` | `mode` (`push` or `replace`), `launch` (`{ stateMachineName, input, title }`; `input` can use `$.` paths) | Open it |
| `launch` | `launchesPath` | `mode`, `launch` (an item from the launches array) | Open it, as `Action.PushCard` |
| `launch` | `showLaunches` | `launch` (a launch from the data; its `type` can be `Action.ReplaceCard` or `Action.OpenUrl`) | Open it |
| `launch` | `clickToLaunch` (also a Map's `markerActionLabel`) | `mode`, `launch` (the item's first launch, or `null`) | Open it, without ending the current card |
| `fetch` | `Action.Execute`, `Pagination` | `endpoint` (`{ stateMachineName, input }`), `key?`, `validateInputs?` | Check only the `validateInputs` fields (`vm.v$.data[id]`), then run it and merge the result into the card data. While it runs, set `internals.executing[key]` (after a short delay) to show the button's spinner |
| `fetch` | `Action.Execute`, `Pagination` (a lookup: `id` and `ctxPaths`) | `lookup` (`{ id, stateMachineName, input, ctxPaths, resultsPerPage?, sendLocation?, validateInputs? }`) | Run it and put the results in `data[id]` (see Lookups). `Action.Execute` starts at page 1; `Pagination` fetches `data[id].pagination.page` |
| `fetch` | `Input.ChoiceSet`, `Input.Date`, `Input.DateTime` | `endpoint` (`onSelectionEndpoint`: `{ name, params }`; `params` use `{{ }}` templates) | As above. Sent after the new value is in the card data. For a date, only once it's a real date |
| `fetch` | `List` | `endpoint` (`onSelectionEndpoint`) | As above, with the whole card data as input |
| `reset` | `Action.Execute` (showClear) | `lookup` (id), `fields` (search field ids) | Put the fields back to the card's starting values (and their `SelectedChoices`, `_$TYPED` and `Selected` values), and `data[lookup]` back to its starting state |
| `upload` | `Input.FileUpload` | `id`, `endpoint` (`onUploadEndpoint` or `null`), `fields` (extra fields, `[{ name, value }]`) | Return the form fields to send with the upload |

To add a request: use `hostRequest` in the builder, add a row here, and handle it in each host app.

### Lookups

A search is made of independent elements: inputs for the search fields, an `Action.Execute` with an `id` and `ctxPaths`, and a `List` or `Table` and `Pagination` with `lookup: '<id>'`. Put them in a `Container` with `bordered: true` to group them, with the action in an `ActionSet` with `actionStyle: "buttons"` and `horizontalAlignment: "right"` (an Action.Execute lookup is always a button, so it can show its spinner).

The lookup's state is in `data.<id>`: `results`, `summary.totalHits`, `pagination` (`page`, `offset`, `limit`, `totalPages`), `loading` and `searched`. The search fields are ordinary card data. For a lookup request the host should:

- Check only the `validateInputs` fields before a new search (`vm.v$.data[id]`), and focus the first that is wrong
- Resolve `input` (`$.` paths) from the card data. With `resultsPerPage`, add `page`, `offset` and `limit`. With `sendLocation`, add `$GEOLOCATION`
- Set `loading` while it runs (after a short delay, so quick searches don't flash), then put `ctxPaths.results` in `results` and `ctxPaths.totalHits` (or the number of results) in `summary.totalHits`, work out `totalPages`, and set `searched`
- After a search or a page change, scroll to and focus `#lookupResults<id>` (the List or Table) if it is there
- For other pages, ask again with the input of the last search, not what the fields say now
- Check `validateInputs` only for fields that are shown
- With `searchAsYouType`, when every field is empty (or unticked), clear the results instead of searching; a change made by Clear doesn't search
- With `searchAsYouType`, run the lookup `debounce` ms after the search fields stop changing, without moving focus or checking `validateInputs`
- While a lookup runs, keep one more request: a new search wins over a page click, and a page click keeps the page it asked for
- After a new search, focus the results; after a page click, scroll to them and leave focus on the pages
- A lookup can't be in a CardList (its state is card data)

```json
[
  { "type": "Input.Text", "id": "name", "title": "Name" },
  {
    "type": "ActionSet", "actionStyle": "buttons", "horizontalAlignment": "right",
    "actions": [{
      "type": "Action.Execute", "id": "people", "title": "Search", "showClear": true,
      "stateMachineName": "test_searchPeople_1_0", "input": { "name": "$.name" },
      "ctxPaths": { "results": "rows", "totalHits": "count" }, "resultsPerPage": 10
    }]
  },
  { "type": "List", "id": "peopleList", "lookup": "people", "templates": { "label": "{{ item.name }}" } },
  { "type": "Pagination", "lookup": "people" }
]
```

## <a name="test"></a>Testing

```bash
$ npm test
```

## <a name="license"></a>License
[MIT](https://github.com/wmfs/cardscript/blob/master/LICENSE)
