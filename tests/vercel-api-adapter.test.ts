import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import handler from '../api/[...path]';

function createRawResponse() {
  const headers: Record<string, string | string[]> = {};
  let endedBody = '';
  const res: any = {
    statusCode: 200,
    headersSent: false,
    setHeader(key: string, value: string | string[]) {
      headers[key.toLowerCase()] = value;
    },
    end(chunk?: string | Buffer) {
      this.headersSent = true;
      endedBody = chunk ? chunk.toString() : '';
    },
  };
  return { res, headers, getBody: () => endedBody };
}

it('serves /api/health even with raw Node ServerResponse objects lacking .status()/.json()', async () => {
  const { res, headers, getBody } = createRawResponse();
  await handler({ url: '/api/health', method: 'GET', headers: {} } as any, res);

  expect(res.statusCode).toBe(200);
  expect(headers['content-type']).toContain('application/json');
  expect(JSON.parse(getBody())).toEqual({ status: 'ok' });
});

it('reads unparsed POST request streams and always returns valid JSON on 404 or bad bodies', async () => {
  const notFound = createRawResponse();
  await handler({ url: '/api/does-not-exist', method: 'POST', headers: {} } as any, notFound.res);
  expect(notFound.res.statusCode).toBe(404);
  expect(JSON.parse(notFound.getBody())).toEqual({ error: 'API endpoint not found' });

  const streamReq = Readable.from([Buffer.from(JSON.stringify({ passcode: '' }))]) as any;
  streamReq.url = '/api/verify-council';
  streamReq.method = 'POST';
  streamReq.headers = { 'content-type': 'application/json' };
  const councilRes = createRawResponse();
  await handler(streamReq, councilRes.res);

  expect(councilRes.res.statusCode).toBe(400);
  expect(JSON.parse(councilRes.getBody())).toEqual({ error: 'Passcode required' });
});

it('keeps native sharp and pg drivers lazy so catch-all API cold starts do not crash', () => {
  const galleryMedia = readFileSync('netlify/functions/lib/gallery-media.ts', 'utf8');
  const heartbeatInstall = readFileSync('netlify/functions/install-heartbeat.ts', 'utf8');
  const collector = readFileSync('netlify/functions/r2-garbage-collector.ts', 'utf8');

  expect(galleryMedia).not.toMatch(/^import\s+sharp\s+from\s+['"]sharp['"]/m);
  expect(heartbeatInstall).not.toMatch(/^import\s+\{\s*Client\s*\}\s+from\s+['"]pg['"]/m);
  expect(collector.split('const collector')[0]).not.toMatch(/createClient\s*\(/);
});
