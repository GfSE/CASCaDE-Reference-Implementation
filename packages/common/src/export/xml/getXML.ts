/*!
 * CASCaDE Reference Implementation – native to CASCaRA XML Transformation
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * We appreciate any correction, comment or contribution as Github issue (https://github.com/GfSE/CASCaDE-Reference-Implementation/issues)
 */
/**
 * CASCaDE Reference Implementation – native to CASCaRA XML Transformation
 * -------------------------------------------------------------------
 * Authors: oskar.dungern@gfse.org
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 *
 * This module provides central CASCaRA XML helpers for the PIG metamodel classes.
 * For each supported type (APackage, AnEntity, ARelationship, and metamodel classes),
 * the static class `GetXML` offers methods that generate CASCaRA XML representations
 * of the respective instances.
 *
 * - Always returns valid XML strings.
 * - Error and status information is included in the output where appropriate.
 * - The logic is decoupled from the metamodel classes.
 *
 * Usage:
 *   import { getXML } from './getXML';
 *   const xml = getXML(item, options);
 *
 * Design Decisions:
 * - Combine all XML export logic in a single module for better maintainability.
 * - Use a class with static methods for better organization and extensibility.
 * - Follow the same pattern as getTTL and getJSONLD for consistency.
 * - For creating a CASCaRA XML representation call getXML(item, options) instead of item.getXML().
 *
 */

import { INamespace } from '../../lib/definitions';
import { LIB, ILanguageText } from '../../lib/helpers';
import { LOG } from '../../lib/messages';
import {
    TPigItem, PigItemType, PigItemTypeValue,
    AnEntity, APackage, ARelationship,
    Entity, Relationship, Property, Link, Enumeration,
    AProperty, ATargetLink, ASourceLink,
    PigItem
} from '../../schema/pig/ts/pig-metaclasses';

/** Namespaces that must always be declared in the generated XML, even if not listed in the package context */
const MANDATORY_NAMESPACES_XML: INamespace[] = [
    { tag: 'xs:', uri: 'http://www.w3.org/2001/XMLSchema' },
    { tag: 'rdf:', uri: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#' }
];

export interface IOptionsXML {
    /** Indentation string (default: '\t' for tab) */
    indent?: string;
    /** Filter which item types to include in package graph (default: all, empty array means none which is obviously useless) */
    filterItemType?: PigItemTypeValue[];
}

/**
 * Generic CASCaRA XML export function that dispatches to the appropriate method based on itemType
 * @param item - Any PIG item (APackage, AnEntity, ARelationship, or metamodel classes)
 * @param options - XML export options
 * @returns CASCaRA XML representation as string
 *
 * @example
 * import { getXML } from './getXML';
 * const xml = getXML(item, { addItemTypes: true });
 */
export function getXML(item: TPigItem, options?: IOptionsXML): string {
    let result: string;
    // LOG.debug(`getXML called for itemType: ${item.itemType}, id: ${item.id}, options: ${JSON.stringify(options)}`);

    switch (item.itemType) {
        // Instances/Individuals
        case PigItemType.aPackage:
            result = GetXML.aPackage(item as APackage, options);
            break;
        case PigItemType.anEntity:
            result = GetXML.anEntity(item as AnEntity, options);
            break;
        case PigItemType.aRelationship:
            result = GetXML.aRelationship(item as ARelationship, options);
            break;

        // Metamodel Classes
        case PigItemType.Enumeration:
            result = GetXML.enumeration(item as Enumeration, options);
            break;
        case PigItemType.Property:
            result = GetXML.property(item as Property, options);
            break;
        case PigItemType.Link:
            result = GetXML.link(item as Link, options);
            break;
        case PigItemType.Entity:
            result = GetXML.entity(item as Entity, options);
            break;
        case PigItemType.Relationship:
            result = GetXML.relationship(item as Relationship, options);
            break;

        default:
            result = `<!-- Error: No XML representation implemented for itemType: ${item.itemType} -->\n`;
    }

    return result;
}

const attrNameType = "rdf:type";  // or cas:instanceOf
/**
 * Static class containing CASCaRA XML export methods for all PIG types
 */
class GetXML {

    /**
     * Export APackage to CASCaRA XML format
     * @param pkg - APackage instance
     * @param options - Export options
     * @returns XML representation with XML declaration, namespace declarations and graph items
     *
     * @example
     * <?xml version="1.0" encoding="UTF-8"?>
     * <cas:aPackage
     *     xmlns:cas="https://product-information-graph.org/ontology/2026-05-08/metamodel#"
     *     xmlns:dcterms="http://purl.org/dc/terms/"
     *     id="d:ACP-Very-Simple-Model-FMC-with-Requirements"
     *     rdf:type="cas:Package">
     *
     *     <dcterms:title>Very Simple Model (FMC) with Requirements</dcterms:title>
     *     <dcterms:modified>2026-01-17T22:38:19.595Z</dcterms:modified>
     *     <dcterms:contributor cas:itemType="cas:aProperty">
     *         <value>mailto:oskar.dungern@gfse.org</value>
     *     </dcterms:contributor>
     *
     *     <graph>
     *         ...
     *     </graph>
     * </cas:aPackage>
     */
    static aPackage(pkg: APackage, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);

        let xml = '';
        xml += `<?xml version="1.0" encoding="UTF-8"?>\n`;
        xml += `<cas:aPackage\n`;

        // Namespace declarations (xmlns:...)
        xml += this.xNamespaces(pkg, i1);

        // Item ID and itemType as attributes
        xml += `${i1}id="${pkg.id}"\n`;
        xml += `${i1}${attrNameType}="cas:Package">\n\n`;

        // title (multi-language)
        if (LIB.isArrayWithContent(pkg.title)) {
            for (const t of pkg.title) {
                xml += this.xLanguageText(i1, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(pkg.description)) {
            for (const t of pkg.description) {
                xml += this.xLanguageText(i1, 'dcterms:description', t, true);
            }
        }

        // modified (ISO date string)
        if (pkg.modified) {
            xml += `${i1}<dcterms:modified>${pkg.modified}</dcterms:modified>\n`;
        }

        if (pkg.import) {
            for (const uri of pkg.import) {
                xml += `${i1}<cas:import>${this.escapeXmlText(uri)}</cas:import>\n`;
            }
        }

        // hasProperty - configurable properties (e.g. dcterms:contributor, dcterms:license)
        if (LIB.isArrayWithContent(pkg.hasProperty)) {
            xml += this.xProperties(pkg.hasProperty, i1);
        }

        // hasTargetLink - configurable target links
        if (LIB.isArrayWithContent(pkg.hasTargetLink)) {
            xml += this.xLinks(pkg.hasTargetLink, i1);
        }

        xml += '\n';

        // Graph items (metamodel classes and instances)
        xml += this.xGraph(pkg, options?.filterItemType, i1, options);

        xml += `</cas:aPackage>\n`;
        return xml;
    }

    /**
     * Export AnEntity to CASCaRA XML format
     * @param itm - AnEntity instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:anEntity id="d:Folder-SystemModel" rdf:type="cas:Outline">
     *     <dcterms:modified>2020-03-06T08:32:00+01:00</dcterms:modified>
     *     <dcterms:title>System Model</dcterms:title>
     *     <cas:aTargetLink rdf:type="cas:lists">
     *         <idRef>d:Diagram-aec0df7900010000017001eaf53e8876</idRef>
     *     </cas:aTargetLink>
     * </cas:anEntity>
     */
    static anEntity(itm: AnEntity, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);

        const tag = "cas:anEntity";
        const cl = itm.instanceOf;
        let xml = `${i1}<${tag} id="${itm.id}" ${attrNameType}="${cl}">\n`;

        // title (multi-language)
        if (LIB.isArrayWithContent(itm.title)) {
            for (const t of itm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(itm.description)) {
            for (const t of itm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // modified (ISO date string)
        if (itm.modified) {
            xml += `${i2}<dcterms:modified>${itm.modified}</dcterms:modified>\n`;
        }

        // hasProperty - configurable properties
        if (LIB.isArrayWithContent(itm.hasProperty)) {
            xml += this.xProperties(itm.hasProperty, i2);
        }

        // hasTargetLink - configurable target links
        if (LIB.isArrayWithContent(itm.hasTargetLink)) {
            xml += this.xLinks(itm.hasTargetLink, i2);
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Export ARelationship to CASCaRA XML format
     * @param itm - ARelationship instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:aRelationship id="d:SWri-50fbfe8f0029b1a8016ea86245a9d83a-50feddc00029b1a8016e2872e78ecadc" rdf:type="SpecIF:writes">
     *     <dcterms:modified>2020-03-06T09:05:00+01:00</dcterms:modified>
     *     <dcterms:description>'FiCo-Application' writes 'FiCo-Data'</dcterms:description>
     *     <cas:aSourceLink rdf:type="SpecIF:writes-toSource">
     *         <idRef>d:MEl-50fbfe8f0029b1a8016ea86245a9d83a</idRef>
     *     </cas:aSourceLink>
     *     <cas:aTargetLink rdf:type="SpecIF:writes-toTarget">
     *         <idRef>d:MEl-50feddc00029b1a8016e2872e78ecadc</idRef>
     *     </cas:aTargetLink>
     * </cas:aRelationship>
     */
    static aRelationship(itm: ARelationship, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);

        const tag = "cas:aRelationship";
        const cl = itm.instanceOf;
        let xml = `${i1}<${tag} id="${itm.id}" ${attrNameType}="${cl}">\n`;

        // title (multi-language)
        if (LIB.isArrayWithContent(itm.title)) {
            for (const t of itm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(itm.description)) {
            for (const t of itm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // modified (ISO date string)
        if (itm.modified) {
            xml += `${i2}<dcterms:modified>${itm.modified}</dcterms:modified>\n`;
        }

        // hasProperty - configurable properties
        if (LIB.isArrayWithContent(itm.hasProperty)) {
            xml += this.xProperties(itm.hasProperty, i2);
        }

        // hasSourceLink - configurable source links (exactly one, per schema)
        if (LIB.isArrayWithContent(itm.hasSourceLink)) {
            xml += this.xLinks(itm.hasSourceLink, i2);
        }

        // hasTargetLink - configurable target links
        if (LIB.isArrayWithContent(itm.hasTargetLink)) {
            xml += this.xLinks(itm.hasTargetLink, i2);
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Export Enumeration (metamodel class) to CASCaRA XML format
     * @param enm - Enumeration instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:Enumeration id="SpecIF:Priority-Value" rdf:type="owl:Class">
     *     <dcterms:title xml:lang="en">Priority</dcterms:title>
     *     <skos:definition xml:lang="en">Enumerated values for the 'Priority' of the resource.</skos:definition>
     *     <dcterms:modified>2020-03-26T22:59:00+02:00</dcterms:modified>
     *     <cas:specializes>cas:Enumeration</cas:specializes>
     *     <xs:simpleType>
     *         <xs:restriction base="xs:string"/>
     *     </xs:simpleType>
     *     <cas:enumeratedValue id="SpecIF:priorityHigh">
     *         <dcterms:title xml:lang="en">high</dcterms:title>
     *     </cas:enumeratedValue>
     * </cas:Enumeration>
     */
    static enumeration(enm: Enumeration, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);
        const i3 = indent.repeat(3);

        const tag = "cas:Enumeration";
        let xml = `${i1}<${tag} id="${enm.id}" ${attrNameType}="owl:Class">\n`;

        // title (multi-language)
        if (LIB.isArrayWithContent(enm.title)) {
            for (const t of enm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(enm.description)) {
            for (const t of enm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // definition (multi-language)
        if (LIB.isArrayWithContent(enm.definition)) {
            for (const t of enm.definition) {
                xml += this.xLanguageText(i2, 'skos:definition', t, true);
            }
        }

        // modified (ISO date string)
        if (enm.modified) {
            xml += `${i2}<dcterms:modified>${enm.modified}</dcterms:modified>\n`;
        }

        // specializes
        if (enm.specializes) {
            xml += `${i2}<cas:specializes>${enm.specializes}</cas:specializes>\n`;
        }

        // datatype -> xs:simpleType/xs:restriction
        if (enm.datatype) {
            // in fact, datatype is required by the schema, so should be defined in all cases
            xml += `${i2}<xs:simpleType>\n`;
            xml += `${i3}<xs:restriction base="${enm.datatype}"/>\n`;
            xml += `${i2}</xs:simpleType>\n`;
        }

        // enumeratedValue (mandatory array of allowed values)
        if (LIB.isArrayWithContent(enm.enumeratedValue)) {
            for (const val of enm.enumeratedValue) {
                xml += `${i2}<cas:enumeratedValue id="${val.id}">\n`;
                if (LIB.isArrayWithContent(val.title)) {
                    for (const t of val.title) {
                        xml += this.xLanguageText(i3, 'dcterms:title', t);
                    }
                }
                if (val.value !== undefined) {
                    xml += `${i3}<rdf:value>${this.escapeXmlText(val.value)}</rdf:value>\n`;
                }
                xml += `${i2}</cas:enumeratedValue>\n`;
            }
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Export Property metamodel class to CASCaRA XML format
     * @param itm - Property instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:Property id="cas:Category" rdf:type="owl:DatatypeProperty">
     *     <cas:specializes>cas:Property</cas:specializes>
     *     <dcterms:title>has category</dcterms:title>
     *     <skos:definition>Specifies a category for an element (entity, relationship or organizer).</skos:definition>
     *     <xs:simpleType>
     *         <xs:restriction base="xs:string">
     *             <xs:maxLength value="32"/>
     *             <xs:minOccurs>0</xs:minOccurs>
     *             <xs:maxOccurs>1</xs:maxOccurs>
     *         </xs:restriction>
     *     </xs:simpleType>
     * </cas:Property>
     */
    static property(itm: Property, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);
        const i3 = indent.repeat(3);

        const tag = "cas:Property";
        let xml = `${i1}<${tag} id="${itm.id}" ${attrNameType}="owl:DatatypeProperty">\n`;

        // specializes
        if (itm.specializes) {
            xml += `${i2}<cas:specializes>${itm.specializes}</cas:specializes>\n`;
        }

        // title (multi-language)
        if (LIB.isArrayWithContent(itm.title)) {
            for (const t of itm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(itm.description)) {
            for (const t of itm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // definition (multi-language)
        if (LIB.isArrayWithContent(itm.definition)) {
            for (const t of itm.definition) {
                xml += this.xLanguageText(i2, 'skos:definition', t, true);
            }
        }

        // modified (ISO date string)
        if (itm.modified) {
            xml += `${i2}<dcterms:modified>${itm.modified}</dcterms:modified>\n`;
        }

        // datatype restriction (maxLength, pattern, minInclusive, maxInclusive, minOccurs, maxOccurs)
        const hasRestrictionDetails = itm.maxLength !== undefined || itm.pattern !== undefined
            || itm.minInclusive !== undefined || itm.maxInclusive !== undefined
            || itm.minCount !== undefined || itm.maxCount !== undefined;

        if (itm.datatype) {
            // in fact, datatype is required by the schema, so should be defined in all cases
            xml += `${i2}<xs:simpleType>\n`;
            if (hasRestrictionDetails) {
                xml += `${i3}<xs:restriction base="${itm.datatype}">\n`;
                if (itm.maxLength !== undefined) {
                    xml += `${indent.repeat(4)}<xs:maxLength value="${itm.maxLength}"/>\n`;
                }
                if (itm.pattern !== undefined) {
                    xml += `${indent.repeat(4)}<xs:pattern value="${this.escapeXmlAttr(itm.pattern)}"/>\n`;
                }
                if (itm.minInclusive !== undefined) {
                    xml += `${indent.repeat(4)}<xs:minInclusive value="${itm.minInclusive}"/>\n`;
                }
                if (itm.maxInclusive !== undefined) {
                    xml += `${indent.repeat(4)}<xs:maxInclusive value="${itm.maxInclusive}"/>\n`;
                }
                if (itm.minCount !== undefined) {
                    xml += `${indent.repeat(4)}<xs:minOccurs>${itm.minCount}</xs:minOccurs>\n`;
                }
                if (itm.maxCount !== undefined) {
                    xml += `${indent.repeat(4)}<xs:maxOccurs>${itm.maxCount}</xs:maxOccurs>\n`;
                }
                xml += `${i3}</xs:restriction>\n`;
            } else {
                xml += `${i3}<xs:restriction base="${itm.datatype}"/>\n`;
            }
            xml += `${i2}</xs:simpleType>\n`;
        }

        // defaultValue (optional)
        if (itm.defaultValue !== undefined) {
            xml += `${i2}<cas:defaultValue>${this.escapeXmlText(itm.defaultValue)}</cas:defaultValue>\n`;
        }

        // readOnly (optional)
        if (itm.readOnly !== undefined) {
            xml += `${i2}<cas:readOnly>${itm.readOnly}</cas:readOnly>\n`;
        }

        // composes (references to other Properties)
        if (LIB.isArrayWithContent(itm.composes)) {
            for (const c of itm.composes) {
                xml += `${i2}<cas:composes>${this.escapeXmlText(c)}</cas:composes>\n`;
            }
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Export Link metamodel class to CASCaRA XML format
     * @param itm - Link instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:Link id="SpecIF:writes-toSource" rdf:type="owl:ObjectProperty">
     *     <cas:specializes>cas:linksSource</cas:specializes>
     *     <dcterms:title>SpecIF:writes to source</dcterms:title>
     *     <skos:definition>Connects the source of SpecIF:writes</skos:definition>
     *     <cas:enumeratedEndpoint>
     *         <idRef>FMC:Actor</idRef>
     *     </cas:enumeratedEndpoint>
     * </cas:Link>
     */
    static link(itm: Link, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);

        const tag = "cas:Link";
        let xml = `${i1}<${tag} id="${itm.id}" ${attrNameType}="owl:ObjectProperty">\n`;

        // specializes
        if (itm.specializes) {
            xml += `${i2}<cas:specializes>${itm.specializes}</cas:specializes>\n`;
        }

        // title (multi-language)
        if (LIB.isArrayWithContent(itm.title)) {
            for (const t of itm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(itm.description)) {
            for (const t of itm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // definition (multi-language)
        if (LIB.isArrayWithContent(itm.definition)) {
            for (const t of itm.definition) {
                xml += this.xLanguageText(i2, 'skos:definition', t, true);
            }
        }

        // modified (ISO date string)
        if (itm.modified) {
            xml += `${i2}<dcterms:modified>${itm.modified}</dcterms:modified>\n`;
        }

        // enumeratedEndpoint (mandatory array of allowed Entity/Relationship class URIs)
        // Semantics: if the list is undefined/missing, ALL entity/relationship classes are eligible as
        // endpoints (no restriction) and the element is omitted entirely; if the list is defined but
        // empty, NO endpoints are allowed and an empty <cas:enumeratedEndpoint> wrapper is written;
        // otherwise each allowed Entity/Relationship class URI is written as a nested <idRef> child.
        if (Array.isArray(itm.enumeratedEndpoint)) {
            xml += `${i2}<cas:enumeratedEndpoint>\n`;
            for (const ep of itm.enumeratedEndpoint) {
                xml += `${indent.repeat(3)}<idRef>${this.escapeXmlText(ep)}</idRef>\n`;
            }
            xml += `${i2}</cas:enumeratedEndpoint>\n`;
        }

        // defaultValue (optional)
        if (itm.defaultValue !== undefined) {
            xml += `${i2}<cas:defaultValue>${this.escapeXmlText(itm.defaultValue)}</cas:defaultValue>\n`;
        }

        // readOnly (optional)
        if (itm.readOnly !== undefined) {
            xml += `${i2}<cas:readOnly>${itm.readOnly}</cas:readOnly>\n`;
        }

        // revisionAware (optional)
        if (itm.revisionAware !== undefined) {
            xml += `${i2}<cas:revisionAware>${itm.revisionAware}</cas:revisionAware>\n`;
        }

        // minCount / maxCount (optional)
        if (itm.minCount !== undefined) {
            xml += `${i2}<cas:minCount>${itm.minCount}</cas:minCount>\n`;
        }
        if (itm.maxCount !== undefined) {
            xml += `${i2}<cas:maxCount>${itm.maxCount}</cas:maxCount>\n`;
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Export Entity metamodel class to CASCaRA XML format
     * @param itm - Entity instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:Entity id="cas:Root" rdf:type="owl:Class">
     *     <cas:specializes>cas:Organizer</cas:specializes>
     *     <dcterms:title>Hierarchy Root</dcterms:title>
     *     <skos:definition>A subclass of CASCaRA organizer serving as a root for hierarchically organized graph elements.</skos:definition>
     *     <cas:enumeratedTargetLink>
     *         <idRef>cas:lists</idRef>
     *     </cas:enumeratedTargetLink>
     * </cas:Entity>
     */
    static entity(itm: Entity, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);

        const tag = "cas:Entity";
        let xml = `${i1}<${tag} id="${itm.id}" ${attrNameType}="owl:Class">\n`;

        // specializes
        if (itm.specializes) {
            xml += `${i2}<cas:specializes>${itm.specializes}</cas:specializes>\n`;
        }

        // title (multi-language)
        if (LIB.isArrayWithContent(itm.title)) {
            for (const t of itm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(itm.description)) {
            for (const t of itm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // definition (multi-language)
        if (LIB.isArrayWithContent(itm.definition)) {
            for (const t of itm.definition) {
                xml += this.xLanguageText(i2, 'skos:definition', t);
            }
        }

        // modified (ISO date string)
        if (itm.modified) {
            xml += `${i2}<dcterms:modified>${itm.modified}</dcterms:modified>\n`;
        }

        // icon and color (optional)
        if (itm.icon?.value) {
            xml += `${i2}<cas:icon>${this.escapeXmlText(itm.icon.value)}</cas:icon>\n`;
        }
        if (itm.color?.value) {
            xml += `${i2}<cas:color>${this.escapeXmlText(itm.color.value)}</cas:color>\n`;
        }

        // enumeratedProperty (array of allowed Property class URIs)
        // Semantics: if the list is undefined/missing, ALL properties are eligible (no restriction) and
        // the element is omitted entirely; if the list is defined but empty, NO properties are allowed
        // and an empty <cas:enumeratedProperty> wrapper is written; otherwise each allowed Property URI
        // is written as a nested <idRef> child.
        if (Array.isArray(itm.enumeratedProperty)) {
            xml += `${i2}<cas:enumeratedProperty>\n`;
            for (const p of itm.enumeratedProperty) {
                xml += `${indent.repeat(3)}<idRef>${this.escapeXmlText(p)}</idRef>\n`;
            }
            xml += `${i2}</cas:enumeratedProperty>\n`;
        }

        // enumeratedTargetLink (array of allowed Link class URIs)
        // Semantics: if the list is undefined/missing, ALL target links are eligible (no restriction) and
        // the element is omitted entirely; if the list is defined but empty, NO target links are allowed
        // and an empty <cas:enumeratedTargetLink> wrapper is written; otherwise each allowed Link URI is
        // written as a nested <idRef> child.
        if (Array.isArray(itm.enumeratedTargetLink)) {
            xml += `${i2}<cas:enumeratedTargetLink>\n`;
            for (const l of itm.enumeratedTargetLink) {
                xml += `${indent.repeat(3)}<idRef>${this.escapeXmlText(l)}</idRef>\n`;
            }
            xml += `${i2}</cas:enumeratedTargetLink>\n`;
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Export Relationship metamodel class to CASCaRA XML format
     * @param itm - Relationship instance
     * @param options - Export options
     * @returns XML representation
     *
     * @example
     * <cas:Relationship id="SpecIF:writes" rdf:type="owl:Class">
     *     <dcterms:title xml:lang="en">writes</dcterms:title>
     *     <dcterms:description xml:lang="en">A [[FMC:Actor]] 'writes' (changes) a [[FMC:State]].</dcterms:description>
     *     <cas:specializes>cas:Relationship</cas:specializes>
     *     <cas:enumeratedSourceLink>
     *         <idRef>SpecIF:writes-toSource</idRef>
     *     </cas:enumeratedSourceLink>
     *     <cas:enumeratedTargetLink>
     *         <idRef>SpecIF:writes-toTarget</idRef>
     *     </cas:enumeratedTargetLink>
     * </cas:Relationship>
     */
    static relationship(itm: Relationship, options?: IOptionsXML): string {
        const indent = options?.indent ?? '\t';
        const i1 = indent.repeat(1);
        const i2 = indent.repeat(2);

        const tag = "cas:Relationship";
        let xml = `${i1}<${tag} id="${itm.id}" ${attrNameType}="owl:Class">\n`;

        // title (multi-language)
        if (LIB.isArrayWithContent(itm.title)) {
            for (const t of itm.title) {
                xml += this.xLanguageText(i2, 'dcterms:title', t);
            }
        }

        // description (multi-language)
        if (LIB.isArrayWithContent(itm.description)) {
            for (const t of itm.description) {
                xml += this.xLanguageText(i2, 'dcterms:description', t, true);
            }
        }

        // definition (multi-language)
        if (LIB.isArrayWithContent(itm.definition)) {
            for (const t of itm.definition) {
                xml += this.xLanguageText(i2, 'skos:definition', t);
            }
        }

        // specializes
        if (itm.specializes) {
            xml += `${i2}<cas:specializes>${itm.specializes}</cas:specializes>\n`;
        }

        // modified (ISO date string)
        if (itm.modified) {
            xml += `${i2}<dcterms:modified>${itm.modified}</dcterms:modified>\n`;
        }

        // icon (optional)
        if (itm.icon?.value) {
            xml += `${i2}<cas:icon>${this.escapeXmlText(itm.icon.value)}</cas:icon>\n`;
        }

        // enumeratedProperty (array of allowed Property class URIs)
        // Semantics: if the list is undefined/missing, ALL properties are eligible (no restriction) and
        // the element is omitted entirely; if the list is defined but empty, NO properties are allowed
        // and an empty <cas:enumeratedProperty> wrapper is written; otherwise each allowed Property URI
        // is written as a nested <idRef> child.
        if (Array.isArray(itm.enumeratedProperty)) {
            xml += `${i2}<cas:enumeratedProperty>\n`;
            for (const p of itm.enumeratedProperty) {
                xml += `${indent.repeat(3)}<idRef>${this.escapeXmlText(p)}</idRef>\n`;
            }
            xml += `${i2}</cas:enumeratedProperty>\n`;
        }

        // enumeratedSourceLink (array of allowed Link class URIs, exactly one per schema if present)
        // Semantics: if the list is undefined/missing, ALL source links are eligible (no restriction) and
        // the element is omitted entirely; if the list is defined but empty, NO source links are allowed
        // and an empty <cas:enumeratedSourceLink> wrapper is written; otherwise each allowed Link URI is
        // written as a nested <idRef> child.
        if (Array.isArray(itm.enumeratedSourceLink)) {
            xml += `${i2}<cas:enumeratedSourceLink>\n`;
            for (const l of itm.enumeratedSourceLink) {
                xml += `${indent.repeat(3)}<idRef>${this.escapeXmlText(l)}</idRef>\n`;
            }
            xml += `${i2}</cas:enumeratedSourceLink>\n`;
        }

        // enumeratedTargetLink (array of allowed Link class URIs)
        // Semantics: if the list is undefined/missing, ALL target links are eligible (no restriction) and
        // the element is omitted entirely; if the list is defined but empty, NO target links are allowed
        // and an empty <cas:enumeratedTargetLink> wrapper is written; otherwise each allowed Link URI is
        // written as a nested <idRef> child.
        if (Array.isArray(itm.enumeratedTargetLink)) {
            xml += `${i2}<cas:enumeratedTargetLink>\n`;
            for (const l of itm.enumeratedTargetLink) {
                xml += `${indent.repeat(3)}<idRef>${this.escapeXmlText(l)}</idRef>\n`;
            }
            xml += `${i2}</cas:enumeratedTargetLink>\n`;
        }

        xml += `${i1}</${tag}>\n`;
        return xml;
    }

    /**
     * Build a single multi-language XML element, e.g. <dcterms:title xml:lang="en">Priority</dcterms:title>
     * @param indent - Indentation string to prefix the element with
     * @param tag - Fully qualified XML tag name (including namespace prefix)
     * @param text - Language text (value and optional lang)
     * @param allowHtml - If true, the value is embedded as-is (e.g. XHTML markup as seen for
     *        dcterms:description in the reference schema) instead of being XML-escaped
     * @returns Single-line XML element string terminated with a newline
     */
    private static xLanguageText(indent: string, tag: string, text: ILanguageText, allowHtml = false): string {
        const langAttr = text.lang ? ` xml:lang="${this.escapeXmlAttr(text.lang)}"` : '';
        const content = allowHtml ? text.value : this.escapeXmlText(text.value);
        return `${indent}<${tag}${langAttr}>${content}</${tag}>\n`;
    }

    /**
     * Build xmlns:... namespace declarations from the package context
     * @param pkg - APackage instance
     * @param indent - Indentation string to prefix each declaration with
     * @returns Namespace declarations, one per line, terminated with a newline each
     *
     * Internal format: context = [{ tag: "cas:", uri: "https://..." }, ...]
     * XML format:      xmlns:cas="https://..."
     */
    private static xNamespaces(pkg: APackage, indent: string): string {
        const ctx = pkg.context;
        let xml = '';

        if (!ctx || !Array.isArray(ctx)) {
            LOG.warn(`APackage ${pkg.id} has no valid context`);
            return xml;
        }

        // Check for mandatory namespaces and add them if missing:
        const existingTags = new Set(
            (ctx as INamespace[])
                .filter((ns) => ns && typeof ns === 'object' && typeof ns.tag === 'string')
                .map((ns) => (ns.tag.endsWith(':') ? ns.tag.slice(0, -1) : ns.tag))
        );
        const missingMandatory = MANDATORY_NAMESPACES_XML.filter(
            (ns) => !existingTags.has(ns.tag.endsWith(':') ? ns.tag.slice(0, -1) : ns.tag)
        );
        const fullCtx = [...(ctx as INamespace[]), ...missingMandatory];

        // Now build the XML namespace declarations, one per line:
        for (const ns of fullCtx) {
            if (!ns || typeof ns !== 'object' || Array.isArray(ns)) {
                LOG.error(`APackage ${pkg.id} has invalid context entry: ${JSON.stringify(ns)}`);
                continue;
            }
            if (!('tag' in ns) || !('uri' in ns)) {
                LOG.error(`APackage ${pkg.id} has context entry missing 'tag' or 'uri': ${JSON.stringify(ns)}`);
                continue;
            }

            const tag = ns.tag.endsWith(':') ? ns.tag.slice(0, -1) : ns.tag;
            const uri = ns.uri;

            if (typeof tag === 'string' && typeof uri === 'string') {
                xml += `${indent}xmlns:${tag}="${this.escapeXmlAttr(uri)}"\n`;
            }
            else {
                LOG.error(`APackage ${pkg.id} has context entry with non-string 'tag' or 'uri': ${JSON.stringify(ns)}`);
            }
        }
        return xml;
    }

    /**
     * Build XML elements for configurable properties (hasProperty), e.g.
     * <cas:aProperty rdf:type="dcterms:contributor">
     *     <value>mailto:oskar.dungern@gfse.org</value>
     * </cas:aProperty>
     * Properties sharing the same class are grouped into a single element
     * with multiple <value> children, rather than emitting one element per property.
     * @param props - Array of AProperty instances
     * @param indent - Indentation string for the outer element
     * @returns XML representation of all configurable properties
     */
    private static xProperties(props: AProperty[], indent: string): string {
        let xml = '';
        const inner = indent + '\t';
        const tag = "cas:aProperty";

        // group properties by class, preserving first-seen order
        const groups = new Map<string, AProperty[]>();
        for (const p of props) {
            const cl = p.instanceOf;
            const group = groups.get(cl);
            if (group)
                group.push(p);
            else
                groups.set(cl, [p]);
        }
        for (const [cl, group] of groups) {
            xml += `${indent}<${tag} ${attrNameType}="${cl}">\n`;
            for (const p of group) {
                if (p.value !== undefined) {
                    // Property values may contain embedded HTML/XHTML markup (e.g. cas:Diagram, rich text
                    // fields); such markup is written as-is, consistent with dcterms:description handling.
                    xml += `${inner}<value>${p.value}</value>\n`;
                }
                // @ToDo: composed properties (p.composes) are not yet supported, see issue #112.
            }
            xml += `${indent}</${tag}>\n`;
        }
        return xml;
    }

    /**
     * Build XML elements for configurable links (hasSourceLink, hasTargetLink), e.g.
     * <cas:aTargetLink rdf:type="cas:lists">
     *     <idRef>d:MEl-50fbfe8f0029b1a8016ea86245a9d83a</idRef>
     *     <idRef>d:MEl-50feddc00029b1a8016e2872e78ecadc</idRef>
     * </cas:aTargetLink>
     * Links sharing the same class are grouped into a single element
     * with multiple <idRef> children, rather than emitting one element per link.
     * @param links - Array of ASourceLink or ATargetLink instances
     * @param indent - Indentation string for the outer element
     * @returns XML representation of all configurable links
     */
    private static xLinks(links: (ASourceLink | ATargetLink)[], indent: string): string {
        let xml = '';
        const inner = indent + '\t';
        const tag = links[0].itemType === PigItemType.aSourceLink ? 'cas:aSourceLink' : 'cas:aTargetLink';

        // group links by class, preserving first-seen order
        const groups = new Map<string, (ASourceLink | ATargetLink)[]>();
        for (const l of links) {
            const cl = l.instanceOf;
            const group = groups.get(cl);
            if (group)
                group.push(l);
            else
                groups.set(cl, [l]);
        }
        for (const [cl, group] of groups) {
            xml += `${indent}<${tag} ${attrNameType}="${cl}">\n`;
            for (const l of group) {
                xml += `${inner}<idRef>${this.escapeXmlText(l.idRef)}</idRef>\n`;
            }
            xml += `${indent}</${tag}>\n`;
        }
        return xml;
    }

    /**
     * Transform graph items (metamodel classes and instances) to CASCaRA XML format
     * @param pkg - APackage instance
     * @param filterTypes - Optional filter for item types
     * @param indent - Indentation string for the <graph> wrapper element
     * @param options - Export options passed through to getXML() for each graph item
     * @returns XML representation of all graph items, wrapped in a <graph> element
     */
    private static xGraph(
        pkg: APackage,
        filterTypes: PigItemTypeValue[] | undefined,
        indent: string,
        options?: IOptionsXML
    ): string {
        const graph = pkg.graph;

        if (!graph || !Array.isArray(graph) || graph.length === 0) {
            return '';
        }

        let xml = `${indent}<graph>\n`;

        const items = filterTypes
            ? graph.filter(item => filterTypes.includes(item.itemType))
            : graph;

        // Nested/contained packages (not yet produced by current importers, but
        // exporters must be prepared for them) are exported only as a proxy -
        // never with their full graph - to avoid duplicating/interleaving a
        // nested package's contents with its own top-level export.
        for (const item of items) {
            if (PigItem.isAPackage(item)) {
                xml += this.xPackageProxy((item as APackage).getProxy(), indent + '\t');
            } else {
                xml += getXML(item, options);
            }
        }

        xml += `${indent}</graph>\n`;
        return xml;
    }

    /**
     * Render a nested/contained package as a minimal proxy element, carrying
     * only id, modified, revision and creator - never its full graph.
     * @param proxy - proxy representation of the contained package
     * @param indent - indentation string for the element
     * @returns XML representation of the package proxy
     */
    private static xPackageProxy(proxy: { id: string; modified?: string; revision?: string; creator?: string }, indent: string): string {
        let xml = `${indent}<cas:aPackage id="${proxy.id}" rdf:type="cas:Package">\n`;
        xml += `${indent}\t<dcterms:modified>${proxy.modified}</dcterms:modified>\n`;
        if (proxy.revision) xml += `${indent}\t<cas:revision>${proxy.revision}</cas:revision>\n`;
        if (proxy.creator) xml += `${indent}\t<dcterms:creator>${this.escapeXmlText(proxy.creator)}</dcterms:creator>\n`;
        return `${xml}${indent}</cas:aPackage>\n`;
    }

    /**
     * Escape special characters for use as XML element text content
     * @param value - Raw text
     * @returns Escaped text safe for XML element content
     */
    private static escapeXmlText(value: string): string {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    /**
     * Escape special characters for use as an XML attribute value
     * @param value - Raw text
     * @returns Escaped text safe for XML attribute content
     */
    private static escapeXmlAttr(value: string): string {
        return this.escapeXmlText(value)
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }
}
