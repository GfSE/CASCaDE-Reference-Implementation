/*!
 * Node.js filesystem adapter for platform-independence.ts.
 * Copyright 2025 GfSE (https://gfse.org)
 * License: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
import { readFile, writeFile } from 'fs/promises';

export function readTextFile(path: string): Promise<string> {
    return readFile(path, { encoding: 'utf8' });
}

export function readBinaryFile(path: string): Promise<Uint8Array> {
    return readFile(path);
}

export function writeBinaryFile(path: string, data: Uint8Array): Promise<void> {
    return writeFile(path, data);
}
