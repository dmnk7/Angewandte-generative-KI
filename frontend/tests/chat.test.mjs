import test from 'node:test'
import assert from 'node:assert/strict'
import { conversation, readAnswer } from '../src/api/backend.ts'

test('only completed turns and current question go to Ollama', () => {
  const turn = (role, content, status = 'done') => ({ role, content, status, sources: [] })
  assert.deepEqual(
    conversation(
      [
        turn('system', 'notice'),
        turn('user', 'one'),
        turn('assistant', 'two'),
        turn('user', 'failed'),
        turn('system', 'error'),
        turn('user', 'partial'),
        turn('assistant', 'pending', 'streaming'),
      ],
      'three',
    ),
    [
      { role: 'user', content: 'one' },
      { role: 'assistant', content: 'two' },
      { role: 'user', content: 'three' },
    ],
  )
})

test('passes only the cited document and page to resolve follow-ups', () => {
  const history = [
    { role: 'user', content: 'Was wurde gekauft?', status: 'done', sources: [] },
    { role: 'assistant', content: 'Rasenmäher [2]', status: 'done',
      sources: [{ docId: 'rechnung', page: 3, marker: 2, snippet: 'Auszug', score: 0.8 }] },
  ]
  assert.deepEqual(conversation(history, 'Wie teuer war das?'), [
    { role: 'user', content: 'Was wurde gekauft?' },
    { role: 'assistant', content: 'Rasenmäher [2]', sources: [{ docId: 'rechnung', page: 3 }] },
    { role: 'user', content: 'Wie teuer war das?' },
  ])
})

test('receives partial Unicode answers before completion, even across byte boundaries', async () => {
  const updates = []
  const stream = new TransformStream()
  const writer = stream.writable.getWriter()
  const result = readAnswer(stream.readable, (text) => updates.push(text))
  for (const byte of new TextEncoder().encode('{"type":"delta","content":"Grü"}\n')) {
    await writer.write(Uint8Array.of(byte))
  }
  assert.deepEqual(updates, ['Grü'])
  await writer.write(new TextEncoder().encode('{"type":"delta","content":"ße"}\n{"type":"done","sources":[]}\n'))
  assert.equal((await result).text, 'Grüße')
  assert.deepEqual(updates, ['Grü', 'Grüße'])
})

test('rejects interrupted and failed responses', async () => {
  for (const line of ['{"type":"delta","content":"partial"}', '{"type":"error","message":"offline"}', 'bad json']) {
    await assert.rejects(readAnswer(new Response(line).body, () => {}))
  }
})
