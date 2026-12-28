const { contextBridge, ipcRenderer, webUtils } = require('electron');
const platform = process.platform;
const passivePicker = platform === 'darwin'
  ? require('./src/file-picker-preload').createPicker({ window, ipcRenderer })
  : null;

async function pick(kind) {
  if (!passivePicker || !(await ipcRenderer.invoke('presence:get'))) return { native: true };
  return passivePicker(kind);
}

async function importFile(kind, channel, cancelled, ...args) {
  const selected = await pick(kind);
  return selected ? ipcRenderer.invoke(channel, ...args, selected.token) : cancelled;
}

contextBridge.exposeInMainWorld('cue', {
  platform,
  settingsGet: () => ipcRenderer.invoke('settings:get'),
  settingsSet: (patch) => ipcRenderer.invoke('settings:set', patch),
  modelChoices: provider => ipcRenderer.invoke('models:choices', provider),
  modelRemember: (provider, id) => ipcRenderer.invoke('models:remember', provider, id),
  modelForget: (provider, id) => ipcRenderer.invoke('models:forget', provider, id),
  modelCatalog: (provider, force = false) => ipcRenderer.invoke('models:catalog', provider, force),
  meetingModesState: () => ipcRenderer.invoke('modes:state'),
  meetingModesMutate: (action, payload) => ipcRenderer.invoke('modes:mutate', action, payload),
  meetingModePickFiles: id => importFile('modes', 'modes:pick-files', { canceled: true }, id),
  meetingModeDropFiles: (id, files) => ipcRenderer.invoke('modes:attach-paths', id, Array.from(files).map(file => webUtils.getPathForFile(file))),
  whisperModels: () => ipcRenderer.invoke('whisper:models'),
  whisperModelDownload: (modelId) => ipcRenderer.invoke('whisper:model-download', modelId),
  whisperModelCancel: (modelId) => ipcRenderer.invoke('whisper:model-cancel', modelId),
  whisperModelDelete: (modelId) => ipcRenderer.invoke('whisper:model-delete', modelId),
  whisperModelImport: modelId => importFile('model', 'whisper:model-import', { cancelled: true }, modelId),
  platformInfo: () => ipcRenderer.invoke('platform:info'),
  protectionGet: () => ipcRenderer.invoke('protection:get'),
  protectionSet: (enabled) => ipcRenderer.invoke('protection:set', enabled),
  workspaceGet: () => ipcRenderer.invoke('workspace:get'),
  workspaceSet: followAll => ipcRenderer.invoke('workspace:set', followAll),
  presenceGet: () => ipcRenderer.invoke('presence:get'),
  presenceSet: enabled => ipcRenderer.invoke('presence:set', enabled),
  convertImageAttachment: (bytes, quality) => ipcRenderer.invoke('attachment:convert-image', bytes, quality),
  attachmentTextTokens: text => ipcRenderer.invoke('attachment:text-tokens', text),
  encodeAttachment: (bytes, quality) => ipcRenderer.invoke('attachment:encode', bytes, quality),
  attachmentIsDiskFile: file => !!webUtils.getPathForFile(file),
  pickAttachment: async () => {
    const selected = await pick('attachment');
    if (!selected) return;
    const input = document.getElementById('attachment-file');
    if (selected.native) { input.click(); return; }
    const transfer = new DataTransfer();
    transfer.items.add(new File([selected.bytes], selected.name));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  },
  ask: payload => ipcRenderer.invoke('answer:ask', payload),
  answerState: () => ipcRenderer.invoke('answer:state'),
  cancelAnswer: requestId => ipcRenderer.invoke('answer:cancel', requestId),
  captureToggle: () => ipcRenderer.invoke('capture:toggle').catch((err) => {
    console.error('[cue] captureToggle error', err);
    return false;
  }),
  captureState: () => ipcRenderer.invoke('capture:state'),
  micPcm: (arrayBuffer) => ipcRenderer.send('mic:pcm', arrayBuffer),
  systemPcm: (arrayBuffer) => ipcRenderer.send('system:pcm', arrayBuffer),
  setIgnoreMouse: (v) => ipcRenderer.send('mouse:ignore', v),
  setKeyboardFocus: enabled => ipcRenderer.invoke('window:keyboard-focus', enabled),
  windowInteractionStart: (gesture) => ipcRenderer.send('window:interaction-start', gesture),
  windowInteractionEnd: () => ipcRenderer.send('window:interaction-end'),
  windowEnsureVisible: () => ipcRenderer.send('window:ensure-visible'),
  windowShortcutContext: context => ipcRenderer.send('window:shortcut-context', context),
  discoveryRefresh: () => ipcRenderer.invoke('discovery:refresh'),
  windowZoomGet: () => ipcRenderer.invoke('window:zoom-get'),
  sessionsList: options => ipcRenderer.invoke('sessions:list', options),
  sessionGet: id => ipcRenderer.invoke('sessions:get', id),
  sessionMutate: (action, id, title) => ipcRenderer.invoke('sessions:mutate', action, id, title),
  chatsState: () => ipcRenderer.invoke('chats:state'),
  chatSummary: () => ipcRenderer.invoke('chats:summary'),
  chatsList: options => ipcRenderer.invoke('chats:list', options),
  chatGet: (id, before) => ipcRenderer.invoke('chats:get', id, before),
  chatInput: (chatId, exchangeId, kind) => ipcRenderer.invoke('chats:input', chatId, exchangeId, kind),
  copyChatScreenshot: (chatId, exchangeId, index) => ipcRenderer.invoke('chats:copy-screenshot', chatId, exchangeId, index),
  chatMutate: (action, id, payload) => ipcRenderer.invoke('chats:mutate', action, id, payload),
  clearTranscript: () => ipcRenderer.invoke('transcript:clear'),
  copyAnswerText: text => ipcRenderer.invoke('answer:copy-text', text),
  resetAnswerThread: () => ipcRenderer.invoke('answer-thread:reset'),
  slidesList: () => ipcRenderer.invoke('slides:list'),
  slidesState: () => ipcRenderer.invoke('slides:state'),
  slidesClear: () => ipcRenderer.invoke('slides:clear'),
  openPane: (url) => ipcRenderer.send('open-pane', url),
  publikState: () => ipcRenderer.invoke('publik:state'),
  publikAcceptDisclosure: () => ipcRenderer.invoke('publik:accept-disclosure'),
  publikReconnect: () => ipcRenderer.invoke('publik:reconnect'),
  publikRefresh: () => ipcRenderer.invoke('publik:refresh'),
  publikDisconnect: () => ipcRenderer.invoke('publik:disconnect'),
  publikCardSeen: () => ipcRenderer.invoke('publik:card-seen'),
  publikOpen: (url) => ipcRenderer.send('publik:open', url),
  appLinkState: () => ipcRenderer.invoke('applink:state'),
  appLinkRevoke: (callerId) => ipcRenderer.invoke('applink:revoke', callerId),
  appLinkConsentRespond: (id, allowed) => ipcRenderer.send('applink:consent-response', { id, allowed }),
  pickProfileDocument: () => importFile('profile', 'profile:pickDocument', { canceled: true }),
  quit: () => ipcRenderer.send('app:quit'),
  permissionsCheck: () => ipcRenderer.invoke('permissions:check'),
  permissionsShow: () => ipcRenderer.send('permissions:show'),
  permissionsRequest: () => ipcRenderer.invoke('permissions:request'),
  permissionsDetails: () => ipcRenderer.invoke('permissions:details'),
  permissionsRepairScreen: () => ipcRenderer.invoke('permissions:repair-screen'),
  permissionsContinue: () => ipcRenderer.send('permissions:continue'),
  restart: () => ipcRenderer.send('app:restart'),
  log: (msg) => ipcRenderer.send('log', msg),
  on: (channel, cb) => {
    const allowed = ['window:hit-test', 'capture:state', 'llm:start', 'llm:inputs', 'llm:token', 'llm:done', 'llm:error', 'status', 'transcript', 'transcript:restore', 'stt:interim', 'stt:final', 'stt:status', 'vad:state', 'applink:consent-request', 'hide:toggle', 'whisper:download-progress', 'whisper:models-changed', 'publik:state', 'slides:update'];
    if (!['permissions:changed', 'protection:changed', 'workspace:changed', 'window:zoom-changed', 'ui:reveal', 'ui:open-settings', 'ui:open-sessions', 'models:changed', 'modes:changed', 'answer-thread:cleared', 'chats:active', 'chats:meta', 'chats:changed', 'transcript:removed', 'answer:state', 'shortcut:assist', 'service:notice'].includes(channel) && !allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => cb(data));
  }
});
