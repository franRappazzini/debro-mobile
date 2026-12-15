const config = require('expo/metro-config').getDefaultConfig(__dirname)
const resolve = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === 'jose')
    return context.resolveRequest({ ...context, unstable_conditionNames: ['browser'] }, name, platform)
  return (resolve ?? context.resolveRequest)(context, name, platform)
}
module.exports = config
