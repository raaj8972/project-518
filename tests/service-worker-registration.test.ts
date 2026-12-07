// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('ServiceWorker registration & update hardening', () => {
  let online = true;
  let visibilityState: DocumentVisibilityState = 'visible';
  let readyState: DocumentReadyState = 'complete';
  let registerMock: ReturnType<typeof vi.fn>;
  let addSwListenerMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    online = true;
    visibilityState = 'visible';
    readyState = 'complete';
    addSwListenerMock = vi.fn();
    registerMock = vi.fn();

    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => online,
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    });
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => readyState,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: registerMock,
        addEventListener: addSwListenerMock,
        controller: null,
      },
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers /service-worker.js with updateViaCache: "none" on load', async () => {
    readyState = 'loading';
    const updateMock = vi.fn().mockResolvedValue(undefined);
    registerMock.mockResolvedValue({
      scope: 'https://project-518-zhwu.vercel.app/',
      update: updateMock,
      addEventListener: vi.fn(),
    });

    const { registerServiceWorker } = await import('../src/utils/serviceWorkerRegistration');
    registerServiceWorker();
    expect(registerMock).not.toHaveBeenCalled();

    readyState = 'complete';
    window.dispatchEvent(new Event('load'));
    await Promise.resolve();
    await Promise.resolve();

    expect(registerMock).toHaveBeenCalledWith('/service-worker.js', {
      updateViaCache: 'none',
    });
  });

  it('defers registration while offline and registers once back online', async () => {
    online = false;
    registerMock.mockResolvedValue({
      scope: 'https://project-518-zhwu.vercel.app/',
      update: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
    });

    const { registerServiceWorker } = await import('../src/utils/serviceWorkerRegistration');
    registerServiceWorker();
    expect(registerMock).not.toHaveBeenCalled();

    online = true;
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();

    expect(registerMock).toHaveBeenCalledWith('/service-worker.js', {
      updateViaCache: 'none',
    });
  });

  it('skips update checks when offline or hidden and swallows transient update errors', async () => {
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const { safeUpdateServiceWorker } = await import('../src/utils/serviceWorkerRegistration');
    const updateMock = vi.fn();

    online = false;
    await expect(safeUpdateServiceWorker({ update: updateMock })).resolves.toBe(false);
    expect(updateMock).not.toHaveBeenCalled();

    online = true;
    visibilityState = 'hidden';
    await expect(safeUpdateServiceWorker({ update: updateMock })).resolves.toBe(false);
    expect(updateMock).not.toHaveBeenCalled();

    visibilityState = 'visible';
    updateMock.mockRejectedValueOnce(
      new TypeError(
        "Failed to update a ServiceWorker for scope ('https://project-518-zhwu.vercel.app/') with script ('https://project-518-zhwu.vercel.app/service-worker.js'): An unknown error occurred when fetching the script."
      )
    );
    await expect(safeUpdateServiceWorker({ update: updateMock })).resolves.toBe(false);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalled();

    updateMock.mockResolvedValueOnce(undefined);
    await expect(safeUpdateServiceWorker({ update: updateMock })).resolves.toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(2);
  });

  it('defers periodic update check briefly after a wake time jump', async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    registerMock.mockResolvedValue({
      scope: 'https://project-518-zhwu.vercel.app/',
      update: updateMock,
      addEventListener: vi.fn(),
    });

    const nowSpy = vi.spyOn(Date, 'now');
    let fakeNow = 1_000_000;
    nowSpy.mockImplementation(() => fakeNow);

    const { registerServiceWorker } = await import('../src/utils/serviceWorkerRegistration');
    registerServiceWorker();
    await Promise.resolve();
    await Promise.resolve();

    // Simulate OS sleep time jump (10 minutes elapsed at the interval boundary)
    fakeNow += 10 * 60 * 1000;
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(updateMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5 * 1000);
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('swallows self.registration.update() rejections on CHECK_UPDATE message', async () => {
    const source = fs.readFileSync(path.join(ROOT, 'public/service-worker.js'), 'utf8');
    const listeners: Record<string, (event: unknown) => void> = {};
    const updateMock = vi.fn().mockRejectedValue(
      new TypeError('An unknown error occurred when fetching the script.')
    );

    const selfMock = {
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        listeners[type] = fn;
      },
      skipWaiting: vi.fn(),
      clients: { claim: vi.fn() },
      registration: {
        update: updateMock,
        showNotification: vi.fn(),
      },
      location: { origin: 'https://project-518-zhwu.vercel.app' },
    };

    vm.runInNewContext(source, {
      self: selfMock,
      caches: { open: vi.fn(), keys: vi.fn(), match: vi.fn(), delete: vi.fn() },
      fetch: vi.fn(),
      indexedDB: {},
      URL,
      Response,
      Headers,
      Request,
      Promise,
      console: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    expect(() => listeners.message?.({ data: { type: 'CHECK_UPDATE' } })).not.toThrow();
    await Promise.resolve();
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('configures explicit JS headers and Service-Worker-Allowed on Vercel', () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')
    ) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    const swHeaderBlock = vercelConfig.headers.find((entry) => entry.source === '/service-worker.js');
    expect(swHeaderBlock).toBeDefined();

    const headerMap = new Map(swHeaderBlock?.headers.map((h) => [h.key, h.value]));
    expect(headerMap.get('Content-Type')).toBe('application/javascript; charset=utf-8');
    expect(headerMap.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(headerMap.get('Service-Worker-Allowed')).toBe('/');
  });
});
