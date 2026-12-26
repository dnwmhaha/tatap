const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Rust build output is large, and changes constantly while the desktop app compiles.
config.resolver.blockList = [config.resolver.blockList ?? [], /[/\\]desktop[/\\]target[/\\].*/].flat();

module.exports = config;
