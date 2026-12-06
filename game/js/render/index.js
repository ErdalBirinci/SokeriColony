import { Renderer } from './renderer.js';
import { Renderer3D, supportsWebGL2 } from './gl.js';

/**
 * Pick the renderer. WebGL2 goes first; ?gl=0 or a missing context keeps the
 * Canvas2D renderer so the game always boots.
 */
export function createRenderer(canvas) {
  const params = new URLSearchParams(location.search);
  if (params.get('gl') !== '0' && supportsWebGL2()) {
    try {
      return new Renderer3D(canvas);
    } catch (err) {
      console.warn('SokeriColony: 3D renderer unavailable, using 2D.', err);
    }
  }
  return new Renderer(canvas);
}
