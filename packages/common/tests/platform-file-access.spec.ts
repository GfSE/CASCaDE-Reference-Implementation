import { mkdtemp, readFile, rm, rmdir, writeFile } from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { PLI } from '../src/lib/platform-independence';
import * as browserFileSystem from '../src/lib/node-file-system.browser';

describe('platform file access in Node.js', () => {
    let directory: string;

    beforeEach(async () => {
        directory = await mkdtemp(path.join(os.tmpdir(), 'cascara-file-test-'));
    });

    afterEach(async () => {
        await rm(path.join(directory, 'input.txt'), { force: true });
        await rm(path.join(directory, 'output.txt'), { force: true });
        await rmdir(directory);
    });

    it('reads text and binary files and reports missing files', async () => {
        const filename = path.join(directory, 'input.txt');
        await writeFile(filename, 'Hello, world!');
        const text = await PLI.readFileAsText(filename);
        const bytes = await PLI.readFileAsBytes(filename);
        expect(text.ok).toBe(true);
        expect(text.response).toBe('Hello, world!');
        expect(bytes.ok).toBe(true);
        expect(bytes.response).toEqual(new Uint8Array(Buffer.from('Hello, world!')));
        expect((await PLI.readFileAsText(path.join(directory, 'missing'))).ok).toBe(false);
        expect((await PLI.readFileAsBytes(path.join(directory, 'missing'))).ok).toBe(false);
    });

    it('writes files and reports filesystem errors', async () => {
        const filename = path.join(directory, 'output.txt');
        expect((await PLI.writeFile('Hello, world!', filename)).ok).toBe(true);
        expect(await readFile(filename, 'utf8')).toBe('Hello, world!');
        expect((await PLI.writeFile('content', path.join(directory, 'missing', 'output.txt'))).ok).toBe(false);
    });
});

test('the browser adapter explicitly rejects filesystem access', async () => {
    const message = 'Node.js filesystem access is unavailable in the browser';
    await expect(browserFileSystem.readTextFile('input')).rejects.toThrow(message);
    await expect(browserFileSystem.readBinaryFile('input')).rejects.toThrow(message);
    await expect(browserFileSystem.writeBinaryFile('output', new Uint8Array())).rejects.toThrow(message);
});
