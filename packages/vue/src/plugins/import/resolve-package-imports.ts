/*!
 * Resolve package dependencies for transactional imports.
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
import { IRsp } from '@cascara/common/lib/messages';
import { JsonldImporter } from '@cascara/common/import/jsonld/import-jsonld';
import { XmlImporter } from '@cascara/common/import/xml/import-xml';
import { APackage, PigItemType, TPigItem } from '@cascara/common/schema/pig/ts/pig-metaclasses';
import { IAsset } from '@/stores/asset-cache';

const MAX_IMPORTS = 100;
const MAX_DEPTH = 32;

/** Download each dependency once and stage its packages and assets without committing them. */
export async function resolvePackageImports(results: IRsp<unknown>[], assets: IAsset[]): Promise<IRsp<unknown>[]> {
    const resolved = [...results];
    const completed = new Set<string>();
    const active = new Set<string>();
    const packagesSeen = new Set<APackage>();

    async function visitPackage(pkg: APackage, depth: number): Promise<void> {
        if (packagesSeen.has(pkg)) return;
        packagesSeen.add(pkg);
        for (const uri of pkg.import ?? []) await visitUri(uri, pkg.id, depth);
        for (const child of pkg.graph) {
            if (child.itemType === PigItemType.aPackage) await visitPackage(child as APackage, depth);
        }
    }

    async function visitUri(uri: string, parent: string, depth: number): Promise<void> {
        let url: URL;
        try {
            url = new URL(uri);
        } catch {
            throw new Error(`Package '${parent}' has an invalid import URI '${uri}'.`);
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            throw new Error(`Package '${parent}' import '${uri}' must use HTTP or HTTPS.`);
        }
        const key = url.href;
        if (active.has(key)) throw new Error(`Cyclic package import '${uri}' in package '${parent}'.`);
        if (completed.has(key)) return;
        if (depth >= MAX_DEPTH) throw new Error(`Package import depth exceeds ${MAX_DEPTH} at '${uri}'.`);
        if (completed.size + active.size >= MAX_IMPORTS) throw new Error(`Package imports exceed the limit of ${MAX_IMPORTS} URLs.`);

        const pathname = url.pathname.toLowerCase();
        const isJson = pathname.endsWith('.cas.jsonld') || pathname.endsWith('.cas.jsonld.zip');
        const isXml = pathname.endsWith('.cas.xml') || pathname.endsWith('.cas.xml.zip');
        if (!isJson && !isXml) throw new Error(`Package '${parent}' import '${uri}' has an unsupported format; expected .cas.jsonld, .cas.xml, .cas.jsonld.zip or .cas.xml.zip.`);

        active.add(key);
        try {
            const options = { deferConstraints: true, stageAssets: (batch: IAsset[]) => assets.push(...batch) };
            const dependencies = isJson ? await JsonldImporter.import(key, options) : await XmlImporter.import(key, options);
            if (!dependencies.length) throw new Error('No packages found.');
            for (const result of dependencies) {
                if (!result.ok) throw new Error(`${result.statusText} (${result.status})`);
                if (!Array.isArray(result.response) || !(result.response[0] instanceof APackage)) {
                    throw new Error('Import did not return a package.');
                }
                resolved.push(result);
                for (const item of result.response as TPigItem[]) {
                    if (item.itemType === PigItemType.aPackage) await visitPackage(item as APackage, depth + 1);
                }
            }
            completed.add(key);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`Could not resolve import '${uri}' of package '${parent}': ${message}`);
        } finally {
            active.delete(key);
        }
    }

    for (const result of results) {
        if (!Array.isArray(result.response) || !(result.response[0] instanceof APackage)) throw new Error('Import did not return a package.');
        for (const item of result.response as TPigItem[]) {
            if (item.itemType === PigItemType.aPackage) await visitPackage(item as APackage, 0);
        }
    }
    return resolved;
}
