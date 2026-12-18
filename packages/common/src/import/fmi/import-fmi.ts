/*!
 * Imports an FMI model description (FMI 2.0 or FMI 3.0) and transforms it using the FMI-to-CAS stylesheet.
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * We appreciate any correction, comment or contribution as Github issue (https://github.com/GfSE/CASCaDE-Reference-Implementation/issues)
 */
/**
 * FMI Importer - Static class for importing FMI models
 *
 * Accepts either:
 *  - a packaged FMU (.fmu, a ZIP archive containing modelDescription.xml at its root), or
 *  - a raw modelDescription.xml (.xml).
 *
 * The model description is transformed with the FMI-to-CAS stylesheet into a
 * CAS package containing an 'fmi:' ontology layer and the model's instance data.
 * The package imports the CASCaRA semantic infrastructure; callers staging imports
 * must resolve that dependency before checking graph constraints.
 *
 * Authors: rakshit.mittal@uantwerpen.be
 */

import { DEF } from '../../lib/definitions';
import { PLI } from '../../lib/platform-independence';
import { IRsp, Msg, Rsp } from '../../lib/messages';
import { APackage } from '../../schema/pig/ts/pig-metaclasses';
import { XmlImporter } from '../xml/import-xml';
import { ImportOptions } from '../import-options';

/**
 * FMI Importer
 * Static class for importing and transforming FMI model descriptions to CAS format.
 */
export class FmiImporter {
    private static readonly maxSizeInput = DEF.maxSizeXML;
    private static readonly modelDescriptionName = 'modelDescription.xml';

    /**
     * Import FMI model(s) and transform them to CAS items.
     * If the source is a ZIP (.fmu) containing several modelDescription.xml-like
     * entries, each is transformed and instantiated separately (inner loop).
     *
     * @param source - File path (Node.js), URL, or File/Blob object (Browser)
     * @param options - Use deferConstraintChecks only when the caller resolves imports and validates the complete graph - made for test cases
     * @returns array of IRsp, one per imported package (first item of each is APackage, rest are graph items)
     *
     * @example
     * // Node.js
     * const results = await FmiImporter.import('./model.fmu');
     *
     * @example
     * // Browser
     * const file = fileInput.files[0];
     * const results = await FmiImporter.import(file);
     */
    static async import(source: string | File, options?: ImportOptions): Promise<IRsp<unknown>[]> {
        // Extract filename for validation and logging
        const filename = typeof source === 'string' ? source : source.name;

        // Normalize filename/URL for extension check (strip query/fragment, lower-case)
        const normalized = filename.split(/[?#]/, 1)[0].toLowerCase();
        const isFmu = normalized.endsWith('.fmu');
        const isXml = normalized.endsWith('.xml');

        if (!isFmu && !isXml) {
            return [Msg.create(660, filename, 'expected .fmu archive or .xml model description')];
        }

        // Obtain the modelDescription.xml content(s) (unzip .fmu, or read .xml directly)
        let xmlStringsToTransform: string[];
        if (isFmu) {
            const rspXml = await this.extractModelDescription(source, filename, options);
            if (!rspXml.ok) {
                return [rspXml];
            }
            xmlStringsToTransform = rspXml.response as string[];
        } else {
            const rspRead = await PLI.readFileAsText(source);
            if (!rspRead.ok) {
                return [rspRead];
            }
            xmlStringsToTransform = [rspRead.response as string];
        }

        const results: IRsp<unknown>[] = [];
        for (const xmlToTransform of xmlStringsToTransform) {
            results.push(await this.parseOne(xmlToTransform, filename, options));
        }
        return results;
    }

    /**
     * Transform, validate and instantiate a single FMI model description (already
     * extracted from a possible ZIP archive).
     *
     * @param xmlToTransform - modelDescription.xml text content
     * @param filename - original filename, used for error messages
     * @returns IRsp containing array of TPigItem (first item is APackage, rest are graph items)
     * @private
     */
    private static async parseOne(xmlToTransform: string, filename: string, options?: ImportOptions): Promise<IRsp<unknown>> {
        // Security: size limit check
        if (xmlToTransform.length > this.maxSizeInput) {
            return Msg.create(
                660,
                filename,
                `model description too large (max ${this.maxSizeInput / 1024 / 1024}MB)`
            );
        }

        // Parse and validate the FMI document structure
        const parser = PLI.createDOMParser();
        const xmlDoc = parser.parseFromString(xmlToTransform, 'text/xml');

        const sourceError = PLI.getXmlParseError(xmlDoc);
        if (sourceError) {
            return Msg.create(
                660,
                filename,
                sourceError.textContent ?? 'Unknown XML parsing error'
            );
        }

        if (!this.isValid(xmlDoc)) {
            return Msg.create(
                660,
                filename,
                'missing fmiModelDescription root element'
            );
        }

        // Get stylesheet path and transform document
        const stylesheetPath = this.getStylesheetPath('FMI-to-CAS.sef.json');

        const rspTransform = await PLI.transformXSL(xmlToTransform, stylesheetPath);
        if (!rspTransform.ok) {
            return rspTransform;
        }

        const xmlString = rspTransform.response as string;

        // Check schema of the transformed CAS XML
        const schemaResult = XmlImporter.checkXmlSchema(xmlString);
        if (!schemaResult.ok) {
            return schemaResult;
        }

        // Instantiate APackage from transformed XML
        const aPackage = new APackage().setXML(xmlString, options?.deferConstraintChecks ? { checkConstraints: [] } : undefined);

        // Write to file (platform-independent)
        // await PLI.writeFile(JSON.stringify(aPackage,null,2), "from-FMI.json");

        return { ...aPackage.status(), response: aPackage.getItems(), responseType: 'json' };
    }

    /**
     * Read a .fmu (ZIP) archive and return the text content of all modelDescription.xml entries.
     *
     * @param source - File path (Node.js), URL, or File/Blob (Browser)
     * @param filename - original filename for error messages
     * @returns IRsp whose response is an array of modelDescription.xml strings (one per matching entry)
     * @private
     */
    private static async extractModelDescription(
        source: string | File,
        filename: string,
        options?: ImportOptions
    ): Promise<IRsp<unknown>> {
        const rspBytes = await PLI.readFileAsBytes(source);
        if (!rspBytes.ok) {
            return rspBytes;
        }

        // Only the modelDescription.xml is needed from the archive.
        const rsp = PLI.extractFromZip(
            rspBytes.response as Uint8Array,
            (name) => name === this.modelDescriptionName,
            filename
        );
        if (!rsp.ok) {
            return rsp;
        }

        // Extract all other files bundled in the FMU (resources, binaries, etc.) and
        // store them in the asset-cache for later use.
        const rspOther = PLI.extractOtherFromZip(
            rspBytes.response as Uint8Array,
            (name) => name === this.modelDescriptionName,
            filename
        );
        if (rspOther.ok) {
            const assets = PLI.toAssets(rspOther.response as { name: string; data: Uint8Array }[]);
            if (options?.stageAssets) options.stageAssets(assets);
            else if (!await PLI.setAssets(assets)) return Msg.create(660, filename, 'failed to persist archive assets');
        }

        return rsp;
    }

    /**
     * Get platform-specific path to the FMI-to-CAS stylesheet.
     *
     * @returns Path/URL to FMI-to-CAS.sef.json
     * @private
     */
    private static getStylesheetPath(filename: string): string {
        if (PLI.isBrowserEnv()) {
            const baseUrl = window.location.origin;
            return `${baseUrl}/${DEF.xslPath}${filename}`;
        } else {
            return `./public/${DEF.xslPath}${filename}`;
        }
    }

    /**
     * Build a detailed error report for failed items.
     *
     * @param allItems - All items including the package
     * @returns Formatted error report string
     * @private
     * /
    private static buildErrorReport(allItems: any[]): string {
        let errorReport = '\nErroneous items:';

        for (let i = 1; i < allItems.length; i++) {
            const status = allItems[i].status();
            if (!status.ok) {
                errorReport += `\n- graph[${i}]: (${status.status}) ${status.statusText}`;
            }
        }

        return errorReport;
    } */

    /**
     * Validate that the XML document is an FMI model description.
     *
     * Checks for the fmiModelDescription root element (FMI 2.0 and FMI 3.0 both use it).
     *
     * @param xmlDoc - The XML document to validate
     * @returns True if the document is a valid FMI model description
     * @private
     */
    private static isValid(xmlDoc: Document): boolean {
        const rootElement = xmlDoc.documentElement;
        if (!rootElement) {
            return false;
        }
        return (
            rootElement.localName === 'fmiModelDescription' ||
            rootElement.tagName === 'fmiModelDescription'
        );
    }
}
