const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

config.resolver.extraNodeModules = {
    ...config.resolver.extraNodeModules,
    'fs': path.resolve(__dirname, 'src/shims/fs.js'),
    'node:fs': path.resolve(__dirname, 'src/shims/fs.js'),
    'path': path.resolve(__dirname, 'src/shims/path.js'),
    'node:path': path.resolve(__dirname, 'src/shims/path.js'),
    'stream': path.resolve(__dirname, 'src/shims/stream.js'),
    'node:stream': path.resolve(__dirname, 'src/shims/stream.js'),
    'crypto': path.resolve(__dirname, 'src/shims/crypto.js'),
    'node:crypto': path.resolve(__dirname, 'src/shims/crypto.js'),
    'url': path.resolve(__dirname, 'src/shims/url.js'),
    'node:url': path.resolve(__dirname, 'src/shims/url.js'),
    'util': path.resolve(__dirname, 'src/shims/util.js'),
    'node:util': path.resolve(__dirname, 'src/shims/util.js'),
    'buffer': path.resolve(__dirname, 'src/shims/buffer.js'),
    'node:buffer': path.resolve(__dirname, 'src/shims/buffer.js'),
    'http': path.resolve(__dirname, 'src/shims/http.js'),
    'node:http': path.resolve(__dirname, 'src/shims/http.js'),
    'https': path.resolve(__dirname, 'src/shims/https.js'),
    'node:https': path.resolve(__dirname, 'src/shims/https.js'),
    'zlib': path.resolve(__dirname, 'src/shims/zlib.js'),
    'node:zlib': path.resolve(__dirname, 'src/shims/zlib.js'),
    'net': path.resolve(__dirname, 'src/shims/net.js'),
    'node:net': path.resolve(__dirname, 'src/shims/net.js'),
    'tls': path.resolve(__dirname, 'src/shims/tls.js'),
    'node:tls': path.resolve(__dirname, 'src/shims/tls.js'),
    'assert': path.resolve(__dirname, 'src/shims/assert.js'),
    'node:assert': path.resolve(__dirname, 'src/shims/assert.js'),
    'tty': path.resolve(__dirname, 'src/shims/tty.js'),
    'node:tty': path.resolve(__dirname, 'src/shims/tty.js'),
};

module.exports = config;
