import { afterEach, it, vi, expect } from 'vitest';
import { makeMapLayer } from '../../src/client/community/mapLayer';
afterEach(() => vi.unstubAllGlobals());
it.each(['missing', 'throws', 'context unavailable', 'supported'])(
  'selects a drawable map layer when OffscreenCanvas is %s',
  (mode) => {
    const fallback = { getContext: () => ({}), width: 0, height: 0 };
    vi.stubGlobal('document', { createElement: () => fallback });
    vi.stubGlobal(
      'OffscreenCanvas',
      mode === 'missing'
        ? undefined
        : class {
            constructor() {
              if (mode === 'throws') throw Error();
            }
            getContext() {
              return mode === 'context unavailable' ? null : {};
            }
          }
    );
    const layer = makeMapLayer(512);
    expect(layer?.ctx).toBeTruthy();
    expect(layer?.canvas === (fallback as unknown)).toBe(mode !== 'supported');
    if (mode !== 'supported') expect(fallback.width).toBe(512);
  }
);
