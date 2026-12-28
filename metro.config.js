const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Metro's web import condition selects a tslib wrapper that reads an
// undefined CommonJS default export. Resolve its runtime entry directly.
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && name === 'tslib') {
    return { type: 'sourceFile', filePath: require.resolve('tslib') };
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
