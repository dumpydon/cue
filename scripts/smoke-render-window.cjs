// Scroll events, lazy previews and reading-position restoration need frames.
// Keep the real window lifecycle on the disposable Windows desktop. A hidden
// win32 window can stop producing frames even with unthrottled JS timers.
const { app } = require('electron');
const hosted = process.platform === 'win32' && process.env.GITHUB_ACTIONS === 'true';
if (hosted) app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

module.exports = function prepareRenderWindow(win) {
  if (!hosted) {
    win.hide();
    win.show = win.showInactive = win.focus = () => {};
  }
  win.webContents.setBackgroundThrottling(false);
};
