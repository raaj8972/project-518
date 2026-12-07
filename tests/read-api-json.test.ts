import { expect, it } from 'vitest';
import { readApiJson } from '../src/utils/readApiJson';

it('reports plain-text server errors without throwing a raw JSON SyntaxError', async () => {
  const response = new Response('A server error has occurred\n\nFUNCTION_INVOCATION_FAILED', {
    status: 500,
    headers: { 'Content-Type': 'text/plain' },
  });

  await expect(readApiJson(response, 'Unable to access password.')).rejects.toThrow(
    'Unable to access password. (Server error 500)'
  );
});

it('rejects 200 responses containing invalid JSON cleanly', async () => {
  const response = new Response('<html>bad proxy</html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });

  await expect(readApiJson(response, 'Request failed.')).rejects.toThrow(
    'Server returned an unexpected response format.'
  );
});

it('extracts JSON error messages and still supports mocked json()-only responses', async () => {
  await expect(
    readApiJson({ ok: false, status: 403, text: async () => JSON.stringify({ error: 'Owners only' }) }, 'Fallback')
  ).rejects.toThrow('Owners only');

  await expect(
    readApiJson({ ok: true, json: async () => ({ rows: ['2026'] }) })
  ).resolves.toEqual({ rows: ['2026'] });
});
