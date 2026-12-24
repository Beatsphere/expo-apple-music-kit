const Module = require('node:module');
const path = require('node:path');

const dist = path.join(__dirname, '..', 'dist');

// Like Expo Modules, reject calls with more arguments than the native function declares.
function fakeNative(functions) {
  const calls = [];
  const native = {};
  for (const [name, { args, result }] of Object.entries(functions)) {
    native[name] = async (...received) => {
      if (received.length > args) {
        throw new Error(`Received ${received.length} arguments, but ${args} was expected`);
      }
      calls.push([name, ...received]);
      return typeof result === 'function' ? result(...received) : result;
    };
  }
  return { native, calls };
}

/** Load a fresh copy of the built package with `expo` and `react-native` replaced. */
function loadPackage({ os = 'ios', native = null } = {}) {
  for (const id of Object.keys(require.cache)) {
    if (id.startsWith(dist + path.sep)) delete require.cache[id];
  }
  const stubs = {
    expo: {
      requireOptionalNativeModule: (name) => (name === 'ExpoAppleMusicKit' ? native : null),
    },
    'react-native': { Platform: { OS: os } },
  };
  const load = Module._load;
  Module._load = function (request, ...rest) {
    return Object.hasOwn(stubs, request) ? stubs[request] : load.call(this, request, ...rest);
  };
  try {
    return require(dist);
  } finally {
    Module._load = load;
  }
}

module.exports = { fakeNative, loadPackage };
