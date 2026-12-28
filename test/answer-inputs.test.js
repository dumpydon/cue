const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createChatStore } = require('../src/chat-store');
const { createAnswerInputStore } = require('../src/answer-input-store');
const { buildFeatureInput, MODES } = require('../src/prompts');
const { formatSelectedTranscript } = require('../src/response-context');
const { formatTimestamp } = require('../renderer/answer-inputs');

const jpegUrl = bytes => `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
const original = jpegUrl([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
const thumb = Buffer.from([0xff, 0xd8, 4, 0xff, 0xd9]);
const transcript = { omitted: true, turns: [
  { channel: 'you', text: 'We have a pretrained model.', partial: false },
  { channel: 'them', text: 'How would you fine-tune it?', partial: true },
] };

function setup(t, makeThumbnail = () => thumb) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-answer-inputs-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const inputDirectory = path.join(directory, 'answer-inputs');
  const open = () => {
    const answerInputs = createAnswerInputStore({ directory: inputDirectory, makeThumbnail, maxImageDataUrlBytes: 3 * 1024 * 1024 });
    return { answerInputs, chats: createChatStore({ directory, answerInputs }) };
  };
  return { directory, inputDirectory, open, ...open() };
}

test('the answer archive uses the same bounded transcript as the current prompt', () => {
  const past = Array.from({ length: 30 }, (_, index) => ({ channel: 'them', text: `Older turn ${index}.` }));
  const current = [...past, ...transcript.turns];
  for (const mode of ['say', 'assist', 'ask', 'recap', 'answerThis']) {
    const ctx = { transcript: current, userText: 'How would you fine-tune it?' };
    const input = buildFeatureInput(mode, ctx);
    assert.equal(input.text, MODES[mode].build(ctx));
    assert.ok(input.text.includes(formatSelectedTranscript(input.transcript)));
    assert.deepEqual(input.transcript.turns.slice(-2), transcript.turns);
    assert.equal(input.transcript.omitted, mode !== 'recap');
  }
  const selected = buildFeatureInput('answerThis', { transcript: [...current, { channel: 'them', text: 'Later topic.' }], userText: 'How would you fine-tune it?' });
  assert.doesNotMatch(formatSelectedTranscript(selected.transcript), /Later topic/);
  assert.equal(buildFeatureInput('leetcode', { transcript: current }).transcript, null);
  assert.equal(buildFeatureInput('say', { transcript: [] }).transcript, null);
});

test('saved inputs are exact, paged separately from chat text, and available after restart and restore', async t => {
  const { chats, answerInputs, directory, inputDirectory, open } = setup(t);
  const chat = chats.create();
  const legacy = chats.begin({ user: 'An older question', mode: 'ask' });
  chats.finish(legacy, { answer: 'Old answer' });
  const ref = chats.begin({ user: 'Smart assist', mode: 'assist' });
  const save = answerInputs.save(ref, { imageDataUrl: original, transcript });
  assert.equal(chats.page().exchanges.at(-1).inputs, undefined, 'uncommitted staging stays hidden');
  await save;
  chats.finish(ref, { answer: 'Saved answer' });
  for (let i = 0; i < 30; i++) {
    const next = chats.begin({ user: `Later question ${i}`, mode: 'ask' });
    chats.finish(next, { answer: 'Later answer' });
  }
  assert.doesNotMatch(fs.readFileSync(path.join(directory, `${chat.id}.json`), 'utf8'), /fine-tune|base64|thumbnail/);
  const reopened = open().chats;
  assert.equal(reopened.page().offset, 2);
  assert.deepEqual(reopened.page(chat.id, 2).exchanges.map(exchange => exchange.inputs), [undefined, { screenshot: true, transcript: true }]);
  assert.equal(reopened.context().exchanges[1].inputs, undefined);
  assert.deepEqual(await reopened.readInput(chat.id, ref.exchangeId, 'transcript'), transcript);
  assert.equal(await reopened.readInput(chat.id, ref.exchangeId, 'thumbnail'), jpegUrl(thumb));
  assert.equal(await reopened.readInput(chat.id, ref.exchangeId, 'screenshot'), original);
  assert.equal(await reopened.readInput(chat.id, legacy.exchangeId, 'screenshot'), null);
  assert.equal(await reopened.readInput(chat.id, ref.exchangeId, '../screen.jpg'), null);
  const other = reopened.create();
  assert.throws(() => reopened.readInput(other.id, ref.exchangeId, 'screenshot'), /Message not found/);
  const attachment = path.join(inputDirectory, chat.id, ref.exchangeId, 'screen.jpg');
  if (process.platform !== 'win32') assert.equal(fs.statSync(attachment).mode & 0o777, 0o600);
  reopened.trash(chat.id);
  assert.throws(() => reopened.readInput(chat.id, ref.exchangeId, 'screenshot'), /Trash/);
  reopened.restore(chat.id);
  assert.equal(await reopened.readInput(chat.id, ref.exchangeId, 'screenshot'), original);
});

test('missing or corrupt sidecars degrade independently and a failed write publishes nothing', async t => {
  const { chats, answerInputs, inputDirectory, open } = setup(t, () => { throw Error('Thumbnail unavailable'); });
  chats.create();
  const ref = chats.begin({ user: 'Smart assist', mode: 'assist' });
  await answerInputs.save(ref, { imageDataUrl: original, transcript });
  assert.equal(await answerInputs.read(ref, 'thumbnail'), null);
  assert.equal(await answerInputs.read(ref, 'screenshot'), original);
  fs.writeFileSync(path.join(inputDirectory, ref.chatId, ref.exchangeId, 'transcript.json'), '{broken');
  assert.equal(await answerInputs.read(ref, 'transcript'), null);
  chats.finish(ref, { answer: 'Readable with a broken transcript' });
  const next = chats.begin({ user: 'What should I say?', mode: 'say' });
  const stage = path.join(inputDirectory, '.staging');
  fs.rmdirSync(stage); fs.writeFileSync(stage, 'Synthetic write failure');
  await assert.rejects(answerInputs.save(next, { transcript }));
  assert.equal(answerInputs.describe(next), null);
  assert.equal(await answerInputs.read({ chatId: '..', exchangeId: next.exchangeId }, 'transcript'), null);
  chats.finish(next, { answer: 'Still saved' });
  assert.equal(open().chats.page().exchanges.at(-1).assistant, 'Still saved');
});

test('chat timestamps use local AM/PM before a day-first date', () => {
  assert.equal(formatTimestamp(new Date(2026, 10, 8, 23, 6).getTime()), '11:06 PM · 8 NOV 2026');
  assert.equal(formatTimestamp(new Date(2026, 10, 9, 0, 5).getTime()), '12:05 AM · 9 NOV 2026');
  assert.equal(formatTimestamp(new Date(2026, 10, 9, 12, 5).getTime()), '12:05 PM · 9 NOV 2026');
  assert.equal(formatTimestamp(undefined), 'Date unavailable');
});
