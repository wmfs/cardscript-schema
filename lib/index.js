module.exports.validateForm = require('./validate-form')
module.exports.schema = require('./schema.json')
// The schema with registered plugin elements added (sc-34960)
module.exports.getSchema = require('./get-schema')
const plugins = require('./plugins')
module.exports.registerPlugin = plugins.registerPlugin
module.exports.unregisterPlugin = plugins.unregisterPlugin
module.exports.pluginElement = plugins.pluginElement
module.exports.pluginElements = plugins.pluginElements
module.exports.getSimpleManifest = require('./utils/get-simple-manifest')
module.exports.collections = require('./cardscript-collections.json')
// Which inputs are showing, from showWhen and showUnder (sc-35471)
module.exports.visibility = require('./visibility')
// Reading dates and times, and their min and max (sc-34894)
module.exports.dates = require('./dates')
