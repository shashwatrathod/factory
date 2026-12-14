import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('creates and lists a todo', async (t) => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const created = await fetch(`${base}/todos`, { method: 'POST', body: JSON.stringify({ title: 'a' }) });
  assert.equal(created.status, 201);
  assert.equal((await (await fetch(`${base}/todos`)).json()).length, 1);
});
