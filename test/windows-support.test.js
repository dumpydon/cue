const assert = require('node:assert/strict');
const test = require('node:test');

const builder = require('../electron-builder.cjs');
const pkg = require('../package.json');

test('defines an explicit Windows x64 package target', () => {
  assert.equal(pkg.scripts['pack:win'], 'electron-builder --win --dir');
  assert.equal(pkg.scripts['dist:win'], 'electron-builder --win --x64 --publish never');
  assert.deepEqual(builder.win.target, [{ target: 'nsis', arch: ['x64'] }, { target: 'zip', arch: ['x64'] }]);
  assert.equal(builder.nsis.perMachine, false);
  assert.equal(builder.nsis.artifactName, 'cue-${version}-windows-${arch}-setup.${ext}');
  assert.equal(builder.win.artifactName, 'cue-${version}-windows-${arch}.${ext}');
  assert.equal(pkg.scripts.postinstall, undefined, 'a clean install leaves the Electron executable untouched');
});

test('ships every runtime directory in packaged builds', () => {
  assert.ok(builder.files.includes('main.js'));
  assert.ok(builder.files.includes('preload.js'));
  assert.ok(builder.files.includes('src/**/*'));
  assert.ok(builder.files.includes('renderer/**/*'));
});
