/*!
 * Browser replacement for the Node.js filesystem adapter.
 * Copyright 2025 GfSE (https://gfse.org)
 * License: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
// Browser file access is handled by PLI; direct filesystem access is unavailable.
async function unavailable(): Promise<never> {
    throw new Error('Node.js filesystem access is unavailable in the browser');
}

export const readTextFile: typeof import('./node-file-system').readTextFile = unavailable;
export const readBinaryFile: typeof import('./node-file-system').readBinaryFile = unavailable;
export const writeBinaryFile: typeof import('./node-file-system').writeBinaryFile = unavailable;
