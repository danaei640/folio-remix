/**
 * LAYER 1 — ARCHITECTURE BARREL
 *
 * Exposes infrastructure ports, concrete browser/HTTP/offline adapters,
 * and data-access repositories. Contains zero React or UI dependencies.
 */

export * from './ports';
export * from './browserAdapter';
export * from './httpClient';
export * from './repositories';
