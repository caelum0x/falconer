// What just happened, for the live stream.
import { EventEmitter } from 'node:events';

export type Kind = 'price' | 'decision' | 'flight' | 'refusal' | 'trip';
export const bus = new EventEmitter();
bus.setMaxListeners(200);
export const publish = (kind: Kind, data: unknown): void => void bus.emit('event', kind, data);
