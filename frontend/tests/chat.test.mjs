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

test('folder chat and separate uploads retain only their own turns', () => {
  const turn = (attachmentId, content) => [
    { role: 'user', content, attachmentId, status: 'done' },
    { role: 'assistant', content: 'Antwort', sources: [], status: 'done' },
  ]
  const history = [...turn(undefined, 'Ordner'), ...turn('a', 'PDF'), ...turn('b', 'TXT')]
  for (const [id, expected] of [[undefined, 'Ordner'], ['a', 'PDF'], ['b', 'TXT']]) {
    assert.deepEqual(conversation(history, 'Weiter?', id).map(m => m.content), [expected, 'Antwort', 'Weiter?'])
  }
})

test('upload limits accept whole values in range and reject corrupted preferences', async () => {
  const { defaultLimits, fields, validLimits } = await import('../src/lib/uploadLimits.ts')
  assert.equal(validLimits(defaultLimits), true)
  for (const [key, , min, max] of fields) {
    for (const n of [min, max]) assert.equal(validLimits({ ...defaultLimits, [key]: n }), true)
    for (const n of [min - 1, max + 1, min + 0.1, null]) {
      assert.equal(validLimits({ ...defaultLimits, [key]: n }), false)
    }
  }
})

test('PDF processing defaults to automatic and rejects unknown modes', async () => {
  const { defaultLimits, validLimits } = await import('../src/lib/uploadLimits.ts')
  assert.equal(defaultLimits.pdfMode, 'auto')
  for (const pdfMode of ['auto', 'vision', 'text']) assert(validLimits({ ...defaultLimits, pdfMode }))
  assert.equal(validLimits({ ...defaultLimits, pdfMode: 'other' }), false)
})

test('keeps progress separate from answers and identifies exhausted generation budgets', async () => {
  const status = []
  const body = new Response('{"type":"status","message":"thinking"}\n{"type":"delta","content":"Hi"}\n{"type":"done","limited":true}\n')
  const result = await readAnswer(body.body, () => {}, message => status.push(message))
  assert.deepEqual(status, ['thinking'])
  assert.equal(result.text, 'Hi')
  assert.equal(result.limited, true)
  await assert.rejects(readAnswer(new Response('{"type":"done","limited":true}').body, () => {}), /Tokenlimit/)
})

test('mail routes start independently with attachment storage only', async () => {
  const { newRoute, steps } = await import('../src/api/mail.ts')
  const first = newRoute()
  first.workflow.tags.push('Privat')
  first.workflow.index = true
  const second = newRoute()
  assert.equal(second.address, '')
  assert.deepEqual(second.workflow.tags, [])
  assert.deepEqual(Object.keys(steps).filter(key => second.workflow[key]), ['attachments'])
})

test('mail configuration and retry use the backend exclusively', async t => {
  const { mailRequest, newRoute } = await import('../src/api/mail.ts')
  const config = { enabled: true, host: '127.0.0.1', port: 1025, routes: [{ ...newRoute(), address: 'test@localhost' }] }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init.method, init.body])
    return Response.json({ config })
  })
  await mailRequest()
  await mailRequest(config)
  await mailRequest(undefined, 'delivery')
  assert.deepEqual(calls, [
    ['/api/mail', 'GET', undefined],
    ['/api/mail', 'PUT', JSON.stringify(config)],
    ['/api/mail/delivery/retry', 'POST', undefined],
  ])
})

test('external account operations keep secrets separate from reusable settings', async t => {
  const { accountPort, mailRequest, testAccount, forgetCredential } = await import('../src/api/mail.ts')
  assert.deepEqual(['imap', 'pop3'].flatMap(protocol => ['implicit', 'starttls'].map(tls => accountPort(protocol, tls))),
    [993, 143, 995, 110])
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init.method, init.body && JSON.parse(init.body)])
    return Response.json({ ok: true })
  })
  const config = { mode: 'external', handlingEnabled: true }
  await testAccount(config, 'temporary')
  await mailRequest(config, undefined, 'replacement')
  await mailRequest(config)
  await forgetCredential()
  assert.deepEqual(calls, [
    ['/api/mail/test', 'POST', { ...config, password: 'temporary' }],
    ['/api/mail', 'PUT', { ...config, password: 'replacement' }],
    ['/api/mail', 'PUT', { mode: 'external', handlingEnabled: true }],
    ['/api/mail/credential', 'DELETE', undefined],
  ])
})
