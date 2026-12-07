/*!
 * CASCaRA Product Information Graph - Multi-Vocabulary Facility (MVF)
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * We appreciate any correction, comment or contribution as Github issue (https://github.com/GfSE/CASCaDE-Reference-Implementation/issues)
 */
/** CASCaRA Product Information Graph - Multi-Vocabulary Facility (MVF)
 * ---------------------------------------------------------------------
 * Authors: oskar.dungern@gfse.org
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 *
 * Handles mapping between different vocabulary representations (JSON-LD, XML, RDF/Turtle, internal format)
 */

import { DEF } from './definitions';
import { LIB, JsonPrimitive, JsonValue, JsonObject } from './helpers';
import { LOG } from './messages';

// Map CASCaRA metamodel attributes to/from JSON-LD keys;
// all other keys are derived from the ontology and handled dynamically:
const FROM_JSONLD = new Map<string, string>([
    ['@context', 'context'],
    ['@graph', 'graph'],
    ['@id', 'id'],
    ['@type', 'instanceOf'],
    ['@value', 'value'],
    ['@language', 'lang'],
    ['rdfs:subClassOf', 'specializes'],
    ['rdfs:subPropertyOf', 'specializes'],
    [`${DEF.pfxNsMeta}specializes`, 'specializes'],
    [`${DEF.pfxNsMeta}itemType`, 'itemType'],
    [`${DEF.pfxNsMeta}import`, 'import'],
    [`${DEF.pfxNsMeta}revision`, 'revision'],
    // ['owl:versionInfo', 'revision'],
    [`${DEF.pfxNsMeta}priorRevision`, 'priorRevision'],
    // ['owl:priorVersion', 'priorRevision'],
    [`${DEF.pfxNsMeta}enumeratedProperty`, 'enumeratedProperty'],
    [`${DEF.pfxNsMeta}enumeratedSourceLink`, 'enumeratedSourceLink'],
    [`${DEF.pfxNsMeta}enumeratedTargetLink`, 'enumeratedTargetLink'],
    [`${DEF.pfxNsMeta}enumeratedEndpoint`, 'enumeratedEndpoint'],
    [`${DEF.pfxNsMeta}enumeratedValue`, 'enumeratedValue'],
    [`${DEF.pfxNsMeta}Icon`, 'icon'],
    [`${DEF.pfxNsMeta}icon`, 'icon'],
    [`${DEF.pfxNsMeta}color`, 'color'],
    [`${DEF.pfxNsDcmi}title`, 'title'],
    [`${DEF.pfxNsDcmi}description`, 'description'],
    [`${DEF.pfxNsDcmi}created`, 'created'],
    [`${DEF.pfxNsDcmi}modified`, 'modified'],
    [`${DEF.pfxNsDcmi}creator`, 'creator'],
    ['skos:definition', 'definition'],
//    ['xs:simpleType', 'datatype'], ... doesn't make sense as long as rejected by the schema
    ['sh:datatype', 'datatype'],
//    ['xs:minOccurs', 'minCount'],
    ['sh:minCount', 'minCount'],
//    ['xs:maxOccurs', 'maxCount'],
    ['sh:maxCount', 'maxCount'],
//    ['xs:maxLength', 'maxLength'],
    ['sh:maxLength', 'maxLength'],
//    ['xs:default', 'defaultValue'],
    ['sh:defaultValue', 'defaultValue'],
//    ['xs:pattern', 'pattern'],
    ['sh:pattern', 'pattern'],
    ['sh:minInclusive', 'minInclusive'],
    ['sh:maxInclusive', 'maxInclusive'],
    ['dash:readOnly', 'readOnly']
]);

// Create Reverse-Map once
const TO_JSONLD = new Map<string, string>(
    Array.from(FROM_JSONLD.entries()).map(([a, b]) => [b, a])
);

// XML import/export:
// Map entries with the same keys: The second prevails.
const FROM_XML = new Map<string, string>([
    //    ['@value', 'value'],
    //    ['@language', 'lang'],
    ['owl:imports', 'import'],
    [`${DEF.pfxNsMeta}import`, 'import'],
    [`${DEF.pfxNsMeta}revision`, 'revision'],
    ['owl:versionInfo', 'revision'],
    [`${DEF.pfxNsMeta}priorRevision`, 'priorRevision'],
    ['owl:priorVersion', 'priorRevision'],
    ['rdf:type', 'instanceOf'],
    [`${DEF.pfxNsMeta}instanceOf`, 'instanceOf'],
    ['rdfs:subClassOf', 'specializes'],
    ['rdfs:subPropertyOf', 'specializes'],
    [`${DEF.pfxNsMeta}specializes`, 'specializes'],
    [`${DEF.pfxNsMeta}Icon`, 'icon'],
    [`${DEF.pfxNsMeta}icon`, 'icon'],
    [`${DEF.pfxNsMeta}color`, 'color'],
    [`${DEF.pfxNsMeta}itemType`, 'itemType'],
    [`${DEF.pfxNsMeta}enumeratedProperty`, 'enumeratedProperty'],
    [`${DEF.pfxNsMeta}enumeratedSourceLink`, 'enumeratedSourceLink'],
    [`${DEF.pfxNsMeta}enumeratedTargetLink`, 'enumeratedTargetLink'],
    [`${DEF.pfxNsMeta}enumeratedEndpoint`, 'enumeratedEndpoint'],
    [`${DEF.pfxNsMeta}enumeratedValue`, 'enumeratedValue'],
    [`${DEF.pfxNsDcmi}title`, 'title'],
    [`${DEF.pfxNsDcmi}description`, 'description'],
    [`${DEF.pfxNsDcmi}created`, 'created'],
    [`${DEF.pfxNsDcmi}modified`, 'modified'],
    [`${DEF.pfxNsDcmi}creator`, 'creator'],
    ['skos:definition', 'definition'],
    ['sh:datatype', 'datatype'],
    ['xs:simpleType', 'datatype'],
    ['sh:minCount', 'minCount'],
    ['xs:minOccurs', 'minCount'],
    ['sh:maxCount', 'maxCount'],
    ['xs:maxOccurs', 'maxCount'],
    ['sh:maxLength', 'maxLength'],
    ['xs:maxLength', 'maxLength'],
    ['sh:defaultValue', 'defaultValue'],
    ['xs:default', 'defaultValue'],
    ['sh:pattern', 'pattern'],
    ['xs:pattern', 'pattern'],
    ['sh:minInclusive', 'minInclusive'],
    ['xs:minInclusive', 'minInclusive'],
    ['sh:maxInclusive', 'maxInclusive'],
    ['xs:maxInclusive', 'maxInclusive'],
    ['dash:readOnly', 'readOnly']
]);
const TO_XML = new Map<string, string>(
    Array.from(FROM_XML.entries()).map(([a, b]) => [b, a])
);

// RDF/Turtle import/export:
// Map entries with the same keys: The second prevails.
const FROM_RDF = new Map<string, string>([
    ['owl:imports', 'import'],
    ['a', 'instanceOf'],
    ['rdf:type', 'instanceOf'],
    ['rdfs:subClassOf', 'specializes'],
    ['rdfs:subPropertyOf', 'specializes'],
    [`${DEF.pfxNsDcmi}title`, 'title'],
    ['rdfs:label', 'title'],
    [`${DEF.pfxNsDcmi}description`, 'description'],
    ['rdfs:comment', 'description'],
    ['skos:definition', 'definition'],
    [`${DEF.pfxNsMeta}specializes`, 'specializes'],
    [`${DEF.pfxNsMeta}itemType`, 'itemType'],
    [`${DEF.pfxNsMeta}revision`, 'revision'],
    ['owl:versionInfo', 'revision'],
    [`${DEF.pfxNsMeta}priorRevision`, 'priorRevision'],
    ['owl:priorVersion', 'priorRevision'],
    [`${DEF.pfxNsMeta}enumeratedProperty`, 'enumeratedProperty'],
    [`${DEF.pfxNsMeta}enumeratedSourceLink`, 'enumeratedSourceLink'],
    [`${DEF.pfxNsMeta}enumeratedTargetLink`, 'enumeratedTargetLink'],
    [`${DEF.pfxNsMeta}enumeratedEndpoint`, 'enumeratedEndpoint'],
    [`${DEF.pfxNsMeta}enumeratedValue`, 'enumeratedValue'],
    [`${DEF.pfxNsMeta}Icon`, 'icon'],
    [`${DEF.pfxNsMeta}icon`, 'icon'],
    [`${DEF.pfxNsMeta}color`, 'color'],
    ['sh:datatype', 'datatype'],
    ['sh:minCount', 'minCount'],
    ['sh:maxCount', 'maxCount'],
    ['sh:maxLength', 'maxLength'],
    ['sh:defaultValue', 'defaultValue'],
    ['sh:pattern', 'pattern'],
    ['sh:minInclusive', 'minInclusive'],
    ['sh:maxInclusive', 'maxInclusive'],
    ['dash:readOnly', 'readOnly'],
    [`${DEF.pfxNsDcmi}created`, 'created'],
    [`${DEF.pfxNsDcmi}modified`, 'modified'],
    [`${DEF.pfxNsDcmi}creator`, 'creator']
]);
const TO_RDF = new Map<string, string>(
    Array.from(FROM_RDF.entries()).map(([a, b]) => [b, a])
);
/*
// Map entries with the same keys: The second prevails.
const FROM_REQIF = new Map<string, string>([
]);
const TO_REQIF = new Map<string, string>(
    Array.from(FROM_REQIF.entries()).map(([a, b]) => [b, a])
);
*/
/**
 * Multi-Vocabulary Facility object
 * Provides mapping between different vocabularies
 */
export const MVF = {
    /**
     * Mapping between internal format and JSON-LD
     */
    toJSONLD: TO_JSONLD,
    fromJSONLD: FROM_JSONLD,

    /**
     * Mapping between internal format and XML
     */
    toXML: TO_XML,
    fromXML: FROM_XML,

    /**
     * Mapping between internal format and RDF/Turtle
     */
    toRDF: TO_RDF,
    fromRDF: FROM_RDF,

    /**
     * Mapping between internal format and ReqIF
     */
    // toReqIF: TO_REQIF,
    // fromReqIF: FROM_REQIF,

    /**
     * Rename JSON object keys (tags) according to a mapping.
     * - options.mutate: if true, mutate the original object in-place; default false (returns a new object)
     * - Only object keys are renamed; array elements and primitive values are preserved (but nested objects are processed)
     * 
     * Usage examples:
     * - MVF.renameJsonTags(node, MVF.toJSONLD)        // Convert to JSON-LD
     * - MVF.renameJsonTags(node, MVF.fromJSONLD)      // Convert from JSON-LD
     * - MVF.renameJsonTags(node, MVF.toXML)           // Convert to XML format
     * - MVF.renameJsonTags(node, MVF.fromXML)         // Convert from XML format
     * - MVF.renameJsonTags(node, MVF.toRDF)           // Convert to RDF/Turtle format
     * - MVF.renameJsonTags(node, MVF.fromRDF)         // Convert from RDF/Turtle format
     * 
     * ⚠️ WARNING: Use { mutate: true } only when:
     * - Working with very large objects (performance critical)
     * - The original object is no longer needed
     * - You understand that the input will be modified
     */
    renameJsonTags(
        node: JsonValue,
        mapping: Map<string, string>,
        options?: { mutate?: boolean }
    ): JsonValue {
        const mutate = !!(options && options.mutate);

        // 1. handle leaf and null
        if (node === undefined || node === null || LIB.isLeaf(node)) {
            return node;
        }

        // 2. handle array
        if (Array.isArray(node)) {
            if (mutate) {
                for (let i = 0; i < node.length; i++) {
                    node[i] = MVF.renameJsonTags(node[i], mapping, options);
                }
                return node;
            }

            return node.map(item => MVF.renameJsonTags(item, mapping, options));
        }

        // 3. handle object
        const src = node as JsonObject;
        if (mutate) {
            for (const key of Object.keys(src)) {
                const mappedKey = mapping.get(key) ?? key; // ✅ ELEGANT!
                const newValue = MVF.renameJsonTags(src[key], mapping, options);

                if (mappedKey !== key) {
                    if (Object.prototype.hasOwnProperty.call(src, mappedKey)) {
                        LOG.warn(`renameJsonTags: overwriting key '${mappedKey}' while renaming '${key}'`);
                    }
                    src[mappedKey] = newValue;
                    delete src[key];
                } else {
                    src[key] = newValue;
                }
            }
            return src;
        }

        // Immutable version
        const out: JsonObject = {};
        for (const key of Object.keys(src)) {
            const mappedKey = mapping.get(key) ?? key; // ✅ ELEGANT!
            out[mappedKey] = MVF.renameJsonTags(src[key], mapping, options);
        }
        return out;
    },

    /**
     * Map a single term (primitive value) according to a mapping.
     * Returns the mapped value if found in mapping, otherwise returns the original term.
     * 
     * Usage examples:
     * - MVF.mapTerm('@id', MVF.fromJSONLD)           // → 'id'
     * - MVF.mapTerm('unknownTerm', MVF.toJSONLD)     // → 'unknownTerm'
     * - MVF.mapTerm('title', MVF.toJSONLD)           // → 'dcterms:title'
     * 
     * @param term - The term to map (must be a JsonPrimitive)
     * @param mapping - Mapping object or array of [key, value] pairs
     * @returns Mapped value if found, otherwise original term
     */
    mapTerm(term: JsonPrimitive, mapping: Map<string, string>): JsonPrimitive {
        if (typeof term !== 'string') {
            return term;
        }
        return mapping.get(term) ?? term;
    }
};
