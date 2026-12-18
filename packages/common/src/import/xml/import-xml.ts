/*!
 * Cross-environment XML importer with optional XSLT transformation.
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
/**
 * Cross-environment XML importer with optional XSLT transformation.
 * - Accepts a Node file path, an http(s) URL string or a browser File/Blob.
 * - Transforms an input XML document with a user-supplied XSL stylesheet before parsing.
 * - Parses XML document, converts XML structure to internal keys
 *   and instantiates matching PIG class instances where possible.
 *
 * Authors: oskar.dungern@gfse.org
 * 
 * Design Decisions:
 * - Static class design for consistency with ReqIFImporter
 * - Validation through APackage.setXML() method
 * 
 * Usage:
 * - Node:   await XmlImporter.import('C:/path/to/file.xml')
 * - URL:    await XmlImporter.import('https://example/.../doc.xml')
 * - Browser: await XmlImporter.import(fileInput.files[0])
 *
 * @todo
 * - extract multiple XML files from zip archive and call import() recursively for each XML file
 * - refuse to import if a filetype cannot be discovered (e.g. blob without name.ext and no type)
 */

import { DEF } from '../../lib/definitions';
import { IRsp, Msg,/* Rsp,*/ rspOK } from '../../lib/messages';
// import { LOG } from '../../lib/helpers';
import { PLI } from '../../lib/platform-independence';
import { APackage,/* TPigItem,*/ PigItem, PigItemType, PigItemTypeValue } from '../../schema/pig/ts/pig-metaclasses';
import { ImportOptions } from '../import-options';

/**
 * XML Importer
 * Static class for importing and parsing PIG XML documents
 */
export class XmlImporter {
    private static readonly maxSizeInput = DEF.maxSizeXML;

    /**
     * Import XML document(s) and instantiate PIG items.
     * If the source is a ZIP archive containing several .xml files, each is
     * transformed/parsed/instantiated separately (inner loop over ZIP entries).
     *
     * @param source - File path (Node.js), URL, or File/Blob object (Browser)
     * @param options - Optional parameters
     *     - sef: SEF stylesheet for transformation (*.sef.json)
     * @returns array of IRsp, one per imported package (first item of each is APackage, rest are graph items)
     * 
     * @example
     * // Node.js
     * const results = await XmlImporter.import('./package.xml');
     * 
     * @example
     * // Browser
     * const file = fileInput.files[0];
     * const results = await XmlImporter.import(file);
     * 
     * @example
     * // URL
     * const results = await XmlImporter.import('https://example.org/data.xml');
     */
    static async import(source: string | File | Blob, options?: ImportOptions & { sef?: string | File | null }): Promise<IRsp[]> {
        // LOG.debug(`XmlImporter: Source: ${typeof source === 'string' ? source : JSON.stringify(source)}`);
        // LOG.debug(`XmlImporter: Options: ${JSON.stringify(options)}`);

        // Extract filename for zip detection (Blob without a name is treated as non-zipped)
        const filename = typeof source === 'string' ? source : (source as File).name ?? '';

        // Normalize filename/URL for extension check:
        // - Strip query/fragment (for URLs) and make case-insensitive
        const normalized = filename.split(/[?#]/, 1)[0].toLowerCase();
        const isZipped = normalized.endsWith('.zip');

        // Read file content, unpacking the archive first if the file is zipped
        let xmlStrings: string[];
        if (isZipped) {
            const rspBytes = await PLI.readFileAsBytes(source);
            if (!rspBytes.ok) {
                return [rspBytes];
            }
            const rspXml = PLI.extractFromZip(
                rspBytes.response as Uint8Array,
                (name) => name.toLowerCase().endsWith(options?.sef ? '.xml' : '.cas.xml'),
                filename
            );
            if (!rspXml.ok) {
                return [rspXml];
            }
            xmlStrings = rspXml.response as string[];

            // Extract any other (non-.xml) files bundled in the archive (e.g. images) and
            // store them in the asset-cache for later use.
            const rspOther = PLI.extractOtherFromZip(
                rspBytes.response as Uint8Array,
                (name) => name.toLowerCase().endsWith('.xml'),
                filename
            );
            if (rspOther.ok) {
                const assets = PLI.toAssets(rspOther.response as { name: string; data: Uint8Array }[]);
                if (options?.stageAssets) options.stageAssets(assets);
                else if (!await PLI.setAssets(assets)) return [Msg.create(660, filename, 'failed to persist archive assets')];
            }
        } else {
            const rsp = await PLI.readFileAsText(source);
            if (!rsp.ok) {
                return [rsp];
            }
            xmlStrings = [rsp.response as string];
        }

        const results: IRsp[] = [];
        for (const xmlToTransform of xmlStrings) {
            results.push(await this.parseOne(xmlToTransform, source, options));
        }
        return results;
    }

    /**
     * Parse a single XML document (already extracted from a possible ZIP archive),
     * optionally transform it via XSLT, validate it and instantiate the contained PIG items.
     *
     * @param xmlString - XML text content
     * @param source - original source, used for size-limit error messages
     * @param options - Optional parameters
     *     - sef: SEF stylesheet for transformation (*.sef.json)
     * @returns IRsp containing array of TPigItem (first item is APackage, rest are graph items)
     * @private
     */
    private static async parseOne(xmlString: string, source: string | File | Blob, options?: any): Promise<IRsp> {
        // Security: Size limit check
        if (xmlString.length > this.maxSizeInput) {
            return Msg.create(
                660,
                typeof(source) === 'string'? source : 'unknown',
                `file too large (max ${this.maxSizeInput / 1024 / 1024}MB)`
            );
        }

        // optionally transform the source with a user-supplied XSL stylesheet before parsing:
        if (options?.sef) {
            const transformed = await PLI.transformXSL(xmlString, options.sef);
            if (!transformed.ok)
                return transformed;

            xmlString = transformed.response as string;
        }

        // check schema
        const schemaResult = this.checkXmlSchema(xmlString);
        if (!schemaResult.ok)
            return schemaResult;

        // Instantiate APackage directly from XML string
        // APackage.setXML() handles:
        // - XML to JSON conversion
        // - Schema validation
        // - Constraint checking
        // - Graph item instantiation
        const aPackage = new APackage().setXML(xmlString, options?.deferConstraintChecks ? { checkConstraints: [] } : undefined);

        return { ...aPackage.status(), response: aPackage.getItems(), responseType: 'json' };
    }

    /**
     * Check schema
     * @param xmlString - XML-String
     * @returns IRsp
     */
    static checkXmlSchema(xmlString: string): IRsp {
        const parser = PLI.createDOMParser();
        const doc = parser.parseFromString(xmlString, 'text/xml');
        const parserError = PLI.getXmlParseError(doc);
        if (parserError) {
            return Msg.create(690, 'XML', parserError.textContent || 'Unknown XML parsing error');
        }

        // LOG.debug('import-xml', doc);
        const invalidTags: string[] = [];
        const invalidIds: string[] = [];
        const missingProperty: string[] = [];

        // Check root element
        const root = doc.documentElement;
        if (!root) {
            return Msg.create(682, '(no Root)');
        }
        if (root.tagName !== PigItemType.aPackage) {
            return Msg.create(682, root.tagName);
        }

        // Check package id
        // At this stage we expect only a string like in JSON-LD schema ... the id is normalized later
        const pkgId = root.getAttribute('id');
        //    if (!pkgId || !PigItem.isValidIdString(pkgId)) {
        if (typeof pkgId !== 'string' || pkgId.length<DEF.minLengthId) {
            invalidIds.push(`${pkgId ?? '(missing)'}`);
        }

        // Find graph element among child nodes (only element nodes)
        let graph: Element | undefined;
        for (let i = 0; i < root.childNodes.length; i++) {
            const node = root.childNodes[i];
            if (node.nodeType === 1 && (node as Element).tagName === 'graph') {
                graph = node as Element;
                break;
            }
        }

        if (graph) {
            for (let i = 0; i < graph.childNodes.length; i++) {
                const node = graph.childNodes[i];
                if (node.nodeType === 1) {
                    const elem = node as Element;
                    const tag = elem.tagName as PigItemTypeValue;
                    // Check if tag is instantiable (identifiable)
                    if (!PigItem.isIdentifiable(tag)) {
                        invalidTags.push(tag);
                    }
                    else {
                        // Check id of graph element
                        // At this stage we expect only a string like in JSON-LD schema ... the id is normalized later
                        const elId = elem.getAttribute('id');
                        // if (!elId || !PigItem.isValidIdString(elId)) {
                        if (typeof elId !== 'string' || elId.length < DEF.minLengthId) {
                            invalidIds.push(`${elId ?? '(missing)'}`);
                        }
                        else {
                            // LOG.debug('import-xml', `Checking element <${tag}> with id="${elId}"`);
                            // Check for class requirements
                            if (PigItem.isClass(tag)) {
                                // Must have either 'cas:specializes' or 'cas:instanceOf' as attribute or child
                                // XML import is more tolerant than JSON-LD, as it allows both pig and RDF/OWL terms for specialization and classification
                                // The MVF must however map both to the same internal keys
                                // LOG.debug('import-xml 1', elem.getAttribute('pig:specializes'), elem.getAttribute('owl:subClassOf'), elem.getAttribute('cas:instanceOf'), elem.getAttribute('rdf:type') );
                                const specializesAttr = elem.getAttribute(`${DEF.pfxNsMeta}specializes`) || elem.getAttribute('owl:subClassOf');  // don't use '??'
                                const instanceOfAttr = elem.getAttribute(`${DEF.pfxNsMeta}instanceOf`) || elem.getAttribute('rdf:type');  // don't use '??'
                                let specializesChild = false;
                                let instanceOfChild = false;
                                for (let j = 0; j < elem.childNodes.length; j++) {
                                    const child = elem.childNodes[j];
                                    if (child.nodeType === 1) {
                                        const childTag = (child as Element).tagName;
                                        if ([`${DEF.pfxNsMeta}specializes`, 'owl:subClassOf'].includes(childTag)) specializesChild = true;
                                        if ([`${DEF.pfxNsMeta}instanceOf`, 'rdf:type'].includes(childTag)) instanceOfChild = true;
                                    }
                                }
                                // LOG.debug('import-xml 2', specializesAttr, instanceOfAttr, specializesChild, instanceOfChild);
                                if (!(specializesAttr || instanceOfAttr || specializesChild || instanceOfChild)) {
                                    missingProperty.push(`${tag} with id ${elId ?? '(missing id)'} requires either '${DEF.pfxNsMeta}specializes' or '${DEF.pfxNsMeta}instanceOf'`);
                                }
                            }
                            // Check for instance requirements
                            else if (PigItem.isInstance(tag)) {
                                // Must have 'cas:instanceOf' as attribute or child and a child 'dcterms:modified'
                                const instanceOfAttr = elem.getAttribute(`${DEF.pfxNsMeta}instanceOf`) || elem.getAttribute('rdf:type');  // don't use '??'
                                let instanceOfChild = false;
                                let modifiedChild = false;
                                for (let j = 0; j < elem.childNodes.length; j++) {
                                    const child = elem.childNodes[j];
                                    if (child.nodeType === 1) {
                                        const childTag = (child as Element).tagName;
                                        if ([`${DEF.pfxNsMeta}instanceOf`, 'rdf:type'].includes(childTag)) instanceOfChild = true;
                                        if (childTag === `${DEF.pfxNsDcmi}modified`) modifiedChild = true;
                                    }
                                }
                                if (!(instanceOfAttr || instanceOfChild)) {
                                    missingProperty.push(`${tag} with id ${elId ?? '(missing id)'} requires '${DEF.pfxNsMeta}instanceOf'`);
                                }
                                if (!modifiedChild) {
                                    missingProperty.push(`${tag} with id ${elId ?? '(missing id)'} requires '${DEF.pfxNsDcmi}modified'`);
                                }
                            }
                            else
                                throw new Error(`import-xml: After checking the itemType, the element must be either class or instance`);
                        }
                    }

                }
            }
        } else {
            return Msg.create(682, '(no graph)');
        }

        if (invalidTags.length > 0) {
            return Msg.create(682, invalidTags.join(', '));
        }
        if (invalidIds.length > 0) {
            return Msg.create(632, 'id', invalidIds.join(', '));
        }
        if (missingProperty.length > 0) {
            return Msg.create(681, PigItemType.aPackage, pkgId??'unknown', 'Missing Property: '+missingProperty.join('; '));
        }

        return rspOK;
    }

    /**
     * Build detailed error report for failed items
     * 
     * @param allItems - All items including package
     * @returns Formatted error report string
     * @private
     * /
    private static buildErrorReport(allItems: TPigItem[]): string {
        let errorReport = '\nErroneous items:';

        for (let i = 1; i < allItems.length; i++) {
            const status = allItems[i].status();
            if (!status.ok) {
                errorReport += `\n- graph[${i}]: (${status.status}) ${status.statusText}`;
            }
        }

        return errorReport;
    } */
}

// Export convenience function for backward compatibility
// export const importXML = XmlImporter.import.bind(XmlImporter);
