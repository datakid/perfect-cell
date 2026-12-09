import { handle } from './engine/protocol.js';

self.onmessage = event => handle(event.data, message => self.postMessage(message));
self.postMessage({ type: 'ready' });
