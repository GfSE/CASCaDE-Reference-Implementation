/*!
 * Package-level constraint validation for CASCaRA Graph (cas:)
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * We appreciate any correction, comment or contribution as Github issue (https://github.com/GfSE/CASCaDE-Reference-Implementation/issues)
 */
/**
 * Package-level constraint validation for CASCaRA Graph (cas:)
 * ------------------------------------------------------------
 * Authors: oskar.dungern@gfse.org
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * 
 * This module checks the selected package and its direct graph members against definitions
 * available in the package, staged items, loaded items or the optional reference resolver.
 * Checks are selected using ConstraintCheckType; by default all available checks run and the
 * first error is returned.
 *
 * Implemented checks and their limits:
 * - UniqueIds: direct graph item IDs must be present and distinct from each other and
 *   from the package ID.
 * - aProperty.instanceOf, aLink.instanceOf, anEntity.instanceOf, aRelationship.instanceOf,
 *   aPackage.instanceOf: referenced classes must resolve to the expected item type. Unresolved
 *   foreign ontology types are accepted unless requireLoadedTypes is set. The property check
 *   also checks minCount/maxCount on graph entities and relationships, per language for
 *   xs:string/xsd:string; it skips package occurrences and definitions with both counts zero.
 * - Entity.specializes, Relationship.specializes, Property.specializes, Link.specializes,
 *   Enumeration.specializes: resolved superclass references must have the same item type;
 *   unresolved foreign ontology references are accepted. Cycles are not checked here.
 * - enumeratedProperties and enumeratedLinks: instance properties and links must be listed
 *   by their class or an ancestor; an undefined list permits all of that kind. A missing class
 *   definition supplies no permitted members.
 * - enumeratedEndpoints: resolved Link endpoints must not mix Enumeration and non-Enumeration
 *   types. Missing endpoints, the number of endpoints and non-Enumeration types are not checked.
 * - enumeratedLinkClasses: enumerated source and target links of Entity and Relationship
 *   definitions must resolve to Link items.
 * - ValueRanges: graph entity and relationship property values are checked against available
 *   definitions for string length/pattern, numeric bounds and selected datatypes. Package
 *   properties and missing definitions are skipped; invalid patterns are logged, not rejected.
 * - enumeratedValues: target links are checked against enumerated value IDs when their Link
 *   directly references an Enumeration with values. Other links are skipped.
 * - NamespacePrefixes: checks prefixes in the IDs and references collected by that check,
 *   not every possible field or recursively nested package.
 *
 * Not yet implemented here include specialization/composition cycle detection, consistency of
 * specialized ranges and endpoint lists, enumeratedProperty target validation, general link
 * endpoint and revision-aware validation, default-value validation, and enumeration datatype
 * validation. Item-level constraints are handled separately by item/schema validation where supported.
 * The metamodel requirements are documented in
 * - https://github.com/GfSE/CASCaDE-Metamodel/tree/main/Metamodel%20%5BCameo%5D/1_Source
 * - https://product-information-graph.org/doc/metamodel/latest/
 *
 * To be discussed:
 * - Handling (error responses vs log messages)
 * - Old thinking: The whole package is rejected if any constraint fails (current approach).
 * - New thinking --> 'Permissive Computing': Report all issues but return the package with a valid subgraph;
 *   sometimes there may be 2 or more choices of valid subgraphs when constraints fail.
 *   Partial data is better than no data.
 * - Consider using JSON-Rules-Engine, JSONata or REGO for rules checking ..
 */

import { DEF, RE } from '../../../lib/definitions';
import { IRsp, rspOK, Msg, LOG } from '../../../lib/messages';
import { LIB } from "../../../lib/helpers";
import { IAPackage, PigItem, PigItemType, PigItemTypeValue, TPigItem, TPigAnElement, TPigId, Enumeration, XsDataType, ASourceLink, ATargetLink } from './pig-metaclasses';

/**
 * Available constraint check types
 */
export enum ConstraintCheckType {
    UniqueIds = 'uniqueIds',
    aPropertyInstanceOf = 'aPropertyInstanceOf',
    aLinkInstanceOf = 'aLinkInstanceOf',
    anEntityInstanceOf = 'anEntityInstanceOf',
    aRelationshipInstanceOf = 'aRelationshipInstanceOf',
    aPackageInstanceOf = 'aPackageInstanceOf',
    EntitySpecializes = 'entitySpecializes',
    RelationshipSpecializes = 'relationshipSpecializes',
    PropertySpecializes = 'propertySpecializes',
    LinkSpecializes = 'linkSpecializes',
    EnumerationSpecializes = 'enumerationSpecializes',
    enumeratedProperties = 'enumeratedProperties',
    enumeratedLinks = 'enumeratedLinks',
    enumeratedEndpoints = 'enumeratedEndpoints',
    enumeratedLinkClasses = 'enumeratedLinkClasses',
    ValueRanges = 'valueRanges',
    enumeratedValues = 'enumeratedValues',
    NamespacePrefixes = 'namespacePrefixes'
}

/**
 * All available constraint checks as a list
 */
const allConstraintChecks: ConstraintCheckType[] = [
    ConstraintCheckType.UniqueIds,
    ConstraintCheckType.aPropertyInstanceOf,
    ConstraintCheckType.aLinkInstanceOf,
    ConstraintCheckType.anEntityInstanceOf,
    ConstraintCheckType.aRelationshipInstanceOf,
    ConstraintCheckType.aPackageInstanceOf,
    ConstraintCheckType.EntitySpecializes,
    ConstraintCheckType.RelationshipSpecializes,
    ConstraintCheckType.PropertySpecializes,
    ConstraintCheckType.LinkSpecializes,
    ConstraintCheckType.EnumerationSpecializes,
    ConstraintCheckType.enumeratedProperties,
    ConstraintCheckType.enumeratedLinks,
    ConstraintCheckType.enumeratedEndpoints,
    ConstraintCheckType.enumeratedLinkClasses,
    ConstraintCheckType.ValueRanges,
    ConstraintCheckType.enumeratedValues,
    ConstraintCheckType.NamespacePrefixes
];

/**
 * Check cross-item constraints for a package
 * @param pkg - Package to validate
 * @param options - Constraint selection and reference resolution options
 * @returns IRsp (rspOK on success, error IRsp on failure)
 */
export function checkConstraintsForPackage(
    pkg: IAPackage,
    options?: {
        /** List constraints to check; if not provided, all constraints are checked. */
        checkConstraints?: ConstraintCheckType[];
        /** Require instanceOf targets to resolve, including context ontology types. Default: false. */
        requireLoadedTypes?: boolean;
        /** Items from all packages staged in the current transaction. */
        stagedItems?: readonly TPigItem[];
        /** Previously loaded items, used when a reference is not found in the staged graph. */
        loadedItems?: readonly TPigItem[];
        /** Look up full referenced items absent from the supplied graphs. */
        resolveItem?: (id: TPigId) => TPigItem | undefined;
    }
): IRsp {
    const checksSet = new Set(options?.checkConstraints ?? allConstraintChecks);

    // 1. Check that all primary IDs are unique
    if (checksSet.has(ConstraintCheckType.UniqueIds)) {
        const rsp = checkUniqueIds(pkg);
        if (!rsp.ok) return rsp;
    }

    // Build the lookup map from lowest to highest priority: Map.set replaces an existing
    // item with the same ID, so package members take precedence over staged items,
    // which take precedence over loaded items. Only this package is checked.
    const referenceById = new Map<TPigId, TPigItem>();
    for (const item of options?.loadedItems ?? []) referenceById.set(item.id, item);
    for (const item of options?.stagedItems ?? []) referenceById.set(item.id, item);
    for (const item of pkg.graph) referenceById.set(item.id, item);

    // Resolve referenced definitions and their dependencies before building the maps used by all checks.
    if (options?.resolveItem) {
        const pending: (TPigItem | IAPackage)[] = [pkg, ...referenceById.values()];
        const attempted = new Set<TPigId>([pkg.id, ...referenceById.keys()]);
        const addReference = (id: TPigId | undefined) => {
            if (!id || attempted.has(id)) return;
            attempted.add(id);
            const item = options.resolveItem?.(id);
            if (item) {
                referenceById.set(id, item);
                pending.push(item);
            }
        };
        for (let i = 0; i < pending.length; i++) {
            const item = pending[i];
            addReference(item.specializes);
            if (item.itemType === PigItemType.aPackage || item.itemType === PigItemType.anEntity || item.itemType === PigItemType.aRelationship) {
                addReference(item.instanceOf);
                if ('hasProperty' in item) {
                    for (const property of item.hasProperty ?? []) addReference(property.instanceOf);
                }
                if ('hasTargetLink' in item) {
                    for (const link of item.hasTargetLink ?? []) addReference(link.instanceOf);
                }
                if ('hasSourceLink' in item) {
                    for (const link of item.hasSourceLink ?? []) addReference(link.instanceOf);
                }
            }
            if ('enumeratedProperty' in item) {
                for (const id of item.enumeratedProperty ?? []) addReference(id);
            }
            if ('enumeratedTargetLink' in item) {
                for (const id of item.enumeratedTargetLink ?? []) addReference(id);
            }
            if ('enumeratedSourceLink' in item) {
                for (const id of item.enumeratedSourceLink ?? []) addReference(id);
            }
            if ('enumeratedEndpoint' in item) {
                for (const id of item.enumeratedEndpoint ?? []) addReference(id);
            }
        }
    }
    const referencePackage = { ...pkg, graph: Array.from(referenceById.values()) };
    const itemTypeById = buildItemTypeMap(referencePackage);
    itemTypeById.set(pkg.id, pkg.itemType);
    const resolveType = (id: TPigId) => itemTypeById.get(id);
    // Only an unresolved foreign ontology type may be accepted, and only when
    // requireLoadedTypes is false or unset. Resolved types are still checked normally.
    const allowUnresolvedType = (id: TPigId) => !options?.requireLoadedTypes && LIB.isContextId(id);

    // 2. Check aProperty.instanceOf references and minCount/maxCount
    if (checksSet.has(ConstraintCheckType.aPropertyInstanceOf)) {
        const rsp = checkPropertyReferences(pkg, resolveType, referencePackage, allowUnresolvedType);
        if (!rsp.ok) return rsp;
    }

    // 3. Check aLink.instanceOf references (aSourceLink and aTargetLink)
    if (checksSet.has(ConstraintCheckType.aLinkInstanceOf)) {
        const rsp = checkLinkReferences(pkg, resolveType, allowUnresolvedType);
        if (!rsp.ok) return rsp;
    }

    // 4a. Check anEntity.instanceOf references
    if (checksSet.has(ConstraintCheckType.anEntityInstanceOf)) {
        const rsp = checkInstanceReferences(pkg, PigItemType.anEntity, PigItemType.Entity, resolveType, allowUnresolvedType);
        if (!rsp.ok) return rsp;
    }
    // 4b. Check aRelationship.instanceOf references
    if (checksSet.has(ConstraintCheckType.aRelationshipInstanceOf)) {
        const rsp = checkInstanceReferences(pkg, PigItemType.aRelationship, PigItemType.Relationship, resolveType, allowUnresolvedType);
        if (!rsp.ok) return rsp;
    }
    // 4c. Check the package's own instanceOf reference
    if (checksSet.has(ConstraintCheckType.aPackageInstanceOf)) {
        const rsp = checkInstanceOf(pkg.id, pkg.instanceOf, 'aPackage', 'Package', PigItemType.Entity, resolveType, allowUnresolvedType);
        if (!rsp.ok) return rsp;
    }

    // 5. Check superclass references and itemType for each CASCaRA class type
    const specializationChecks: [ConstraintCheckType, PigItemTypeValue][] = [
        [ConstraintCheckType.EntitySpecializes, PigItemType.Entity],             // 5a. Entity.specializes
        [ConstraintCheckType.RelationshipSpecializes, PigItemType.Relationship], // 5b. Relationship.specializes
        [ConstraintCheckType.PropertySpecializes, PigItemType.Property],         // 5c. Property.specializes
        [ConstraintCheckType.LinkSpecializes, PigItemType.Link],                 // 5d. Link.specializes
        [ConstraintCheckType.EnumerationSpecializes, PigItemType.Enumeration]   // 5e. Enumeration.specializes
    ];
    for (const [check, type] of specializationChecks) {
        if (!checksSet.has(check)) continue;
        const rsp = checkReferences(pkg, type, resolveType);
        if (!rsp.ok) return rsp;
    }

    // Build class maps for eligibility checks
    const elementById = buildClassMap(referencePackage);
    // LOG.debug(`Built class map for eligibility checks: `, elementById);

    // 6a. Check enumerated properties in aPackage, anEntity and aRelationship instances
    if (checksSet.has(ConstraintCheckType.enumeratedProperties)) {
        const rsp = checkEnumeratedProperties(pkg, elementById);
        if (!rsp.ok) return rsp;
    }

    // 6b. Check enumerated links in aPackage, anEntity and aRelationship instances
    if (checksSet.has(ConstraintCheckType.enumeratedLinks)) {
        const rsp = checkEnumeratedLinks(pkg, elementById);
        if (!rsp.ok) return rsp;
    }

    // 6c. Check enumerated endpoints in Link classes
    if (checksSet.has(ConstraintCheckType.enumeratedEndpoints)) {
        const rsp = checkLinkEnumeratedEndpoints(pkg, itemTypeById);
        if (!rsp.ok) return rsp;
    }

    // 6d. Check that enumeratedTargetLink and enumeratedSourceLink references point to Link classes
    if (checksSet.has(ConstraintCheckType.enumeratedLinkClasses)) {
        const rsp = checkEnumeratedLinkClassReferences(pkg, itemTypeById);
        if (!rsp.ok) return rsp;
    }

    // 7a. Check value ranges for property values
    if (checksSet.has(ConstraintCheckType.ValueRanges)) {
        const propertyMap = buildPropertyMap(referencePackage);
        const rsp = checkValueRanges(pkg, propertyMap);
        if (!rsp.ok) return rsp;
    }

    // 7b. Check enumerated values
    if (checksSet.has(ConstraintCheckType.enumeratedValues)) {
        const enumerationMap = buildEnumerationMap(referencePackage);
        const targetLinkMap = buildTargetLinkMap(referencePackage, enumerationMap);
        // LOG.debug(`Built enumeration map: `, enumerationMap);
        // LOG.debug(`Built target link map: `, targetLinkMap);
        const rsp = checkEnumeratedValues(pkg, enumerationMap, targetLinkMap);
        if (!rsp.ok) return rsp;
    }

    // 8. Check namespace prefixes
    if (checksSet.has(ConstraintCheckType.NamespacePrefixes)) {
        const rsp = checkNamespacePrefixes(pkg);
        if (!rsp.ok) return rsp;
    }

    // LOG.debug(`Package ${pkg.id || 'unnamed'}: all constraints validated successfully`);
    return rspOK;
}

/**
 * Check that all primary IDs in the package are unique;
 * validates both '@id' and 'id' fields.
 * @param pkg - Package to validate
 * @returns IRsp (rspOK on success, error with duplicate info on failure)
 */

function checkUniqueIds(pkg: IAPackage): IRsp {
    const idMap = new Map<TPigId, number>();

    // First, add the package ID itself to the map (index -1 indicates the package)
    idMap.set(pkg.id, -1);

    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemId = (item as any)['@id'] ?? (item as any).id;

        if (!itemId) {
            return Msg.create(670, pkg.id, i);
        }

        const existingIndex = idMap.get(itemId);
        if (existingIndex !== undefined) {  // ✅ Type Guard statt !
            if (existingIndex === -1) {
                // Item uses the same ID as the package
                return Msg.create(671, pkg.id, itemId, 'package', i);
            }
            return Msg.create(671, pkg.id, itemId, existingIndex, i);
        }

        idMap.set(itemId, i);
    }

    return rspOK;
}

/**
 * Build a map of item types by ID for quick reference validation
 * @param pkg - Package to process
 * @returns Map from ID to itemType
 */
function buildItemTypeMap(pkg: IAPackage): Map<TPigId, PigItemTypeValue> {
    const itemTypeMap = new Map<TPigId, PigItemTypeValue>();

    for (const item of pkg.graph) {
        const itemId = item.id;
        const itemType = (item as any).itemType;
        // if (pkg.id == 'd:test-invalid-prop')
        //     LOG.debug(`buildItemTypeMap (3): `, item, itemId, itemType);
        if (itemId && itemType) {
            itemTypeMap.set(itemId, itemType);
        }
    }

    // if (pkg.id == 'd:test-invalid-prop')
    // LOG.debug(`buildItemTypeMap (9): `, pkg, itemTypeMap);
    return itemTypeMap;
}

/**
 * Build a map of Property definitions with their minCount and maxCount values
 * @param pkg - Package to process
 * @returns Map from Property ID to Property definition
 */
function buildPropertyMap(pkg: IAPackage): Map<TPigId, any> {
    const propertyMap = new Map<TPigId, any>();

    for (const item of pkg.graph) {
        const itemId = item.id;
        const itemType = (item as any).itemType;

        if (itemType === PigItemType.Property) {
            propertyMap.set(itemId, item);
        }
    }

    return propertyMap;
}

/**
 * Build a map of enumeration Entity class definitions (Entity classes with datatype)
 * Enumerations are now Entity classes (PigItemType.Entity) that have a datatype property
 * @param pkg - Package to process
 * @returns Map from enumeration class ID to class definition
 */
function buildEnumerationMap(pkg: IAPackage): Map<TPigId, any> {
    // LOG.debug('buildEnumerationMap', pkg);
    const enumerationMap = new Map<TPigId, any>();

    for (const item of pkg.graph) {
        const itemId = item.id;
        const itemType = (item as any).itemType;

        // Store enumerated values per enumeration class definition;
        // Enumerations at higher generalization levels without enumerated values will be omitted from the map
        if (itemType === PigItemType.Enumeration) {
            //    LOG.debug(`buildEnumerationMap: Found enumeration: `,item);
            if (LIB.isArrayWithContent((item as Enumeration).enumeratedValue)) {
                // Simplify the enumerated values so that only the ids are listed:
                enumerationMap.set(itemId, (item as Enumeration).enumeratedValue.map(el => el.id));
            }
        }
    }

    return enumerationMap;
}

/**
 * Build a map of Link class definitions to their enumeration endpoints
 * Maps Link class ID to Enumeration class ID if the Link's enumeratedEndpoint contains an enumeration
 * @param pkg - Package to process
 * @param enumerationMap - Map of enumeration class definitions
 * @returns Map from Link class ID to Enumeration class ID
 */
function buildTargetLinkMap(pkg: IAPackage, enumerationMap: Map<TPigId, any>): Map<TPigId, TPigId> {
    const targetLinkMap = new Map<TPigId, TPigId>();

    for (const item of pkg.graph) {
        // Process Link class definitions
        if (item.itemType === PigItemType.Link) {
            const link = item as any;
            const enumeratedEndpoints = link.enumeratedEndpoint;
            // LOG.debug(`buildTargetLinkMap: Link ${item.id} has enumeratedEndpoint = ${JSON.stringify(enumeratedEndpoints)}`);

            if (Array.isArray(enumeratedEndpoints)) {
                // Check if any endpoint is an enumeration
                for (const endpointId of enumeratedEndpoints) {
                    // LOG.debug(`buildTargetLinkMap: Link ${itemId} endpoint ${endpointId}`, enumerationMap.has(endpointId));
                    if (enumerationMap.has(endpointId)) {
                        // This Link class points to an enumeration
                        targetLinkMap.set(item.id, endpointId);
                        break; // One enumeration per link is enough
                    }
                }
            }
        }
    }

    return targetLinkMap;
}

/**
 * Build a map of class definitions with their enumeratedProperty and enumeratedTargetLink arrays
 * @param pkg - Package to process
 * @returns Map from class ID to class definition
 */
function buildClassMap(pkg: IAPackage): Map<TPigId, any> {
    const classMap = new Map<TPigId, any>();

    for (const item of pkg.graph) {
        const itemType = item.itemType;

        // Store Entity and Relationship class definitions
        if (itemType == PigItemType.Entity || itemType == PigItemType.Relationship) {
            classMap.set(item.id, item);
        }
    }

    return classMap;
}

/**
 * List the full list of enumerated properties for a class, including inherited ones
 * @param classId - ID of the class to resolve
 * @param classMap - Map of all class definitions
 * @param visited - Set to track visited classes (prevents infinite loops)
 * @returns Array of enumerated property IDs (empty array if enumeratedProperty is undefined)
 */
function listEnumeratedProperties(
    classId: TPigId,
    classMap: Map<TPigId, any>,
    visited: Set<TPigId> = new Set()
): TPigId[] {
    // Prevent infinite loops in case of circular specialization (even though it should not happen in a valid package)
    if (visited.has(classId)) {
        return [];
    }
    visited.add(classId);

    const classDef = classMap.get(classId);
    if (!classDef) {
        return [];
    }

    // Start with this class's enumeratedProperty (undefined means all properties allowed)
    const directEnum = classDef.enumeratedProperty;

    // If enumeratedProperty is undefined, all properties are allowed (return special marker)
    if (directEnum === undefined) {
        return ['*']; // Special marker for "all properties allowed"
    }

    // Initialize with direct enumerated properties
    let allEnum: TPigId[] = [...directEnum];

    // Resolve parent class if specializes is present
    if (classDef.specializes) {
        const parentEnum = listEnumeratedProperties(classDef.specializes, classMap, visited);

        if (parentEnum.includes('*')) {
            // Parent allows all properties, it overrides any restrictions of the child class
            return ['*']; // Special marker for "all properties allowed"
        } else {
            // Merge parent's enumerated properties
            allEnum = [...new Set([...allEnum, ...parentEnum])];  // 'new Set' avoids duplicates
        }
    }

    return allEnum;
}

/**
 * List the full list of enumerated target links for a class, including inherited ones
 * @param classId - ID of the class to resolve
 * @param classMap - Map of all class definitions
 * @param visited - Set to track visited classes (prevents infinite loops)
 * @returns Array of enumerated link IDs (empty array if enumeratedTargetLink is undefined)
 */
function listEnumeratedTargetLinks(
    classId: TPigId,
    classMap: Map<TPigId, any>,
    visited: Set<TPigId> = new Set()
): TPigId[] {
    // Prevent infinite loops in case of circular specialization (even though it should not happen in a valid package)
    if (visited.has(classId)) {
        return [];
    }
    visited.add(classId);

    const classDef = classMap.get(classId);
    if (!classDef) {
        return [];
    }

    // Get direct enumerated target links (undefined means all links allowed)
    const directEnum = classDef.enumeratedTargetLink;
    // LOG.debug(`listEnumeratedTargetLinks: class ${classId} has direct enumeratedTargetLink = ${JSON.stringify(directEnum)}`);

    // If enumeratedTargetLink is undefined, all links are allowed
    if (directEnum === undefined) {
        return ['*'];
    }

    // Initialize with direct enumerated links;
    // is an array with exactly one value in case of aRelationship
    // and an array with 0..n items in case of anEntity and aPackage:
    let allEnum: TPigId[] = [...directEnum];
    /*// .. is an array in case of anEntity and a single value in case of aRelationship, normalize to array
    let allEnum: TPigId[] = Array.isArray(directEnum) ?
        [...directEnum]
        : (typeof directEnum === 'string' ? [directEnum] : []);*/

    // Resolve parent class if specializes is present
    if (classDef.specializes) {
        const parentEnum = listEnumeratedTargetLinks(classDef.specializes, classMap, visited);

        if (parentEnum.includes('*')) {
            // Parent allows all links, it overrides any restrictions of the child class
            return ['*']; // Special marker for "all links allowed"
        } else {
            // Merge parent's enumerated links
            allEnum = [...new Set([...allEnum, ...parentEnum])];  // 'new Set' avoids duplicates
        }
    }

    return allEnum;
}

/**
 * List enumerated source links for Relationship classes
 */
function listEnumeratedSourceLinks(
    classId: TPigId,
    classMap: Map<TPigId, any>,
    visited: Set<TPigId> = new Set()
): TPigId[] {
    // Prevent infinite loops in case of circular specialization (even though it should not happen in a valid package)
    if (visited.has(classId)) {
        return [];
    }
    visited.add(classId);

    const classDef = classMap.get(classId);
    if (!classDef || classDef.itemType !== PigItemType.Relationship) {
        return [];
    }

    const directEnum = classDef.enumeratedSourceLink;
    if (directEnum === undefined) {
        return ['*'];
    }
    // LOG.debug(`listEnumeratedSourceLinks: class ${classId} has direct enumeratedSourceLink = ${JSON.stringify(directEnum)}`);

    // Initialize with direct enumerated links;
    // is an array with exactly one value in case of aRelationship:
    let allEnum: TPigId[] = [...directEnum];

    if (classDef.specializes) {
        const parentEnum = listEnumeratedSourceLinks(classDef.specializes, classMap, visited);
        if (parentEnum.includes('*')) {
            // Parent allows all links, it overrides any restrictions of the child class
            return ['*']; // Special marker for "all links allowed"
        } else {
            allEnum = [...new Set([...allEnum, ...parentEnum])];  // 'new Set' avoids duplicates
        }
    }

    return allEnum;
}

/**
 * Check that all properties in aPackage, anEntity and aRelationship instances are declared as enumerated in their classes
 * @param pkg - Package to validate
 * @param classMap - Map of class definitions
 * @returns IRsp (rspOK on success, error on invalid property)
 */
function checkEnumeratedProperties(pkg: IAPackage, classMap: Map<TPigId, any>): IRsp {
    // Check properties for a single instance
    function checkInstanceProperties(instance: any): IRsp {
        const classId = instance.instanceOf; // existence of instanceOf has been checked by the schema

        if (LIB.isArrayWithContent(instance.hasProperty)) {
            // List enumerated properties for this class
            const enumeratedProperties = listEnumeratedProperties(classId, classMap);
            // LOG.debug(`Enumerated properties for class ${classId}: ${JSON.stringify(enumeratedProperties)}`);
            // LOG.debug(`Enumerated properties of instance ${instance.id}: ${JSON.stringify(instance.hasProperty)}`);

            // Check each property against enumerated properties
            for (let j = 0; j < instance.hasProperty.length; j++) {
                const prop = instance.hasProperty[j];
                const propClassId = prop.instanceOf; // existence of instanceOf has been checked by the schema

                if (enumeratedProperties.includes('*')) // all properties are allowed
                    continue;

                // Check if this property class is in the enumerated list
                if (!enumeratedProperties.includes(propClassId))
                    return Msg.create(676, instance.id, instance.itemType, 'hasProperty', j, propClassId, classId);
            }
        }

        return rspOK;
    }

    // Check the package itself
    const pkgResult = checkInstanceProperties(pkg);
    if (!pkgResult.ok) {
        return pkgResult;
    }

    // Check anEntity and aRelationship instances in the graph
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemType = item.itemType;

        // Check anEntity and aRelationship instances
        if (itemType == PigItemType.anEntity || itemType == PigItemType.aRelationship) {
            const result = checkInstanceProperties(item);
            if (!result.ok)
                return result;
        }
    }

    return rspOK;
}

/**
 * Check that all links in aPackage, anEntity and aRelationship instances are declared as enumerated in their classes
 * @param pkg - Package to validate
 * @param classMap - Map of class definitions
 * @returns IRsp (rspOK on success, error on invalid link)
 */
function checkEnumeratedLinks(pkg: IAPackage, classMap: Map<TPigId, any>): IRsp {
    // Check source or target links for a single instance
    function checkLinks(instance: any, hasThisLink: 'hasTargetLink' | 'hasSourceLink'): IRsp {
        // const classId = instance.instanceOf; // existence of instanceOf has been checked by the schema
        const enumeratedLinks = hasThisLink === 'hasTargetLink' ? listEnumeratedTargetLinks(instance.instanceOf, classMap) : listEnumeratedSourceLinks(instance.instanceOf, classMap);
        const hasLinkArray = instance[hasThisLink];

        if (LIB.isArrayWithContent(hasLinkArray)) {
            // LOG.debug(`Enumerated ${hasThisLink === 'hasTargetLink' ? 'targetLinks' : 'sourceLinks'} for class ${classId}: ${JSON.stringify(enumeratedLinks)}`);
            // LOG.debug(`Enumerated ${hasThisLink === 'hasTargetLink' ? 'targetLinks' : 'sourceLinks'} of instance ${instance.id}: ${JSON.stringify(hasLinkArray)}`);
            for (let j = 0; j < hasLinkArray.length; j++) {
                const link = hasLinkArray[j] as ASourceLink | ATargetLink;
                const linkClassId = link.instanceOf as string;

                if (enumeratedLinks.includes('*'))  // all links allowed
                    continue;

                if (!enumeratedLinks.includes(linkClassId)) {
                    return Msg.create(676, instance.id, instance.itemType, hasThisLink, j, linkClassId, instance.instanceOf);
                }
            }
        }

        return rspOK;
    }

    // Check the package itself (hasTargetLink only)
    if (pkg.instanceOf) {
        const result = checkLinks(pkg, 'hasTargetLink');
        if (!result.ok) {
            return result;
        }
    }

    // Check instances in the graph
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemType = item.itemType;

        // Check anEntity and aRelationship instances (hasTargetLink)
        if (itemType == PigItemType.anEntity || itemType == PigItemType.aRelationship) {
            const result = checkLinks(item, 'hasTargetLink');
            if (!result.ok) {
                return result;
            }
        }

        // Check aRelationship instances (hasSourceLink)
        if (itemType == PigItemType.aRelationship) {
            const result = checkLinks(item, 'hasSourceLink');
            if (!result.ok) {
                return result;
            }
        }
    }

    return rspOK;
}

/**
 * Check that enumeratedEndpoints of Link classes point exclusively to Enumerations or none of them points to an Enumeration
 * @param pkg - Package to validate
 * @param itemTypeMap - Map from ID to itemType for reference lookup
 * @returns IRsp (rspOK on success, error on mixed endpoint types)
 */
function checkLinkEnumeratedEndpoints(
    pkg: IAPackage,
    itemTypeMap: Map<TPigId, PigItemTypeValue>
): IRsp {
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemType = (item as any).itemType;
        const itemId = (item as any)['@id'] ?? (item as any).id;

        // Check only Link class definitions
        if (itemType !== PigItemType.Link) {
            continue;
        }

        const link = item as any;
        const enumeratedEndpoints = link.enumeratedEndpoint;

        // Skip if no enumeratedEndpoint is defined
        if (!Array.isArray(enumeratedEndpoints) || enumeratedEndpoints.length === 0) {
            continue;
        }

        // Count how many endpoints point to Enumerations
        let enumerationCount = 0;
        let nonEnumerationCount = 0;

        for (const endpointId of enumeratedEndpoints) {
        /*    // Skip validation for known ontology references
            if (referencesKnownOntology(endpointId)) {
                nonEnumerationCount++;
                continue;
            } */

            const endpointType = itemTypeMap.get(endpointId);

            // If endpoint not found, skip (this will be caught by other checks)
            if (!endpointType) {
                continue;
            }

            if (endpointType === PigItemType.Enumeration) {
                enumerationCount++;
            } else {
                nonEnumerationCount++;
            }
        }

        // Check: either all endpoints point to Enumerations or none of them does
        if (enumerationCount > 0 && nonEnumerationCount > 0) {
            return Msg.create(684, itemId, enumerationCount, nonEnumerationCount);
        }
    }

    return rspOK;
}

/**
 * Check that enumeratedTargetLink and enumeratedSourceLink in Entity and Relationship classes point to Link items
 * @param pkg - Package to validate
 * @param itemTypeMap - Map from ID to itemType for reference lookup
 * @returns IRsp (rspOK on success, error on invalid reference)
 */
function checkEnumeratedLinkClassReferences(
    pkg: IAPackage,
    itemTypeMap: Map<TPigId, PigItemTypeValue>
): IRsp {
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemType = (item as any).itemType;
        const itemId = (item as any)['@id'] ?? (item as any).id;

        // Check Entity and Relationship class definitions
        if (itemType !== PigItemType.Entity && itemType !== PigItemType.Relationship) {
            continue;
        }

        const classDef = item as any;

        // Check enumeratedTargetLink
        if (Array.isArray(classDef.enumeratedTargetLink)) {
            for (let j = 0; j < classDef.enumeratedTargetLink.length; j++) {
                const linkId = classDef.enumeratedTargetLink[j];

            /*    // Skip validation for known ontology references
                if (referencesKnownOntology(linkId)) {
                    continue;
                } */

                const targetType = itemTypeMap.get(linkId);
                if (!targetType) {
                    return Msg.create(685, itemId, itemType, 'enumeratedTargetLink', j, linkId, 'not found in package');
                }

                if (targetType !== PigItemType.Link) {
                    return Msg.create(685, itemId, itemType, 'enumeratedTargetLink', j, linkId, `expected ${PigItemType.Link}, found ${targetType}`);
                }
            }
        }

        // Check enumeratedSourceLink (only for Relationship)
        if (Array.isArray(classDef.enumeratedSourceLink)) {
            for (let j = 0; j < classDef.enumeratedSourceLink.length; j++) {
                const linkId = classDef.enumeratedSourceLink[j];

            /*    // Skip validation for known ontology references
                if (referencesKnownOntology(linkId)) {
                    continue;
                } */

                const targetType = itemTypeMap.get(linkId);
                if (!targetType) {
                    return Msg.create(685, itemId, itemType, 'enumeratedSourceLink', j, linkId, 'not found in package');
                }

                if (targetType !== PigItemType.Link) {
                    return Msg.create(685, itemId, itemType, 'enumeratedSourceLink', j, linkId, `expected ${PigItemType.Link}, found ${targetType}`);
                }
            }
        }
    }

    return rspOK;
}

/**
 * Check that all aProperty.instanceOf references point to pig:Property items
 * AND validate minCount/maxCount constraints
 * @param pkg - Package to validate
 * @param resolveType - Look up the referenced item's type.
 * @param referencePackage - Package containing the definitions used for cardinality checks.
 * @param allowUnresolvedType - Accept an unresolved foreign ontology type only when requireLoadedTypes is unset or false.
 * @returns IRsp (rspOK on success, error on invalid reference)
 */
function checkPropertyReferences(
    pkg: IAPackage,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined,
    referencePackage: IAPackage,
    allowUnresolvedType: (id: TPigId) => boolean
): IRsp {
    // Only explicitly enumerated properties are mandatory for a class; unrelated
    // definitions in other packages must not impose their minimum on every instance.
    const propertyMap = buildPropertyMap(referencePackage);
    const classMap = buildClassMap(referencePackage);

    for (const item of [pkg, ...pkg.graph]) {
        const itemType = item.itemType;
        const itemId = item.id;

        if ([PigItemType.aPackage, PigItemType.anEntity, PigItemType.aRelationship].some(type => type === itemType)) {
            const element = item as TPigAnElement;
            const properties = element.hasProperty ?? [];
            for (let j = 0; j < properties.length; j++) {
                const checkResult = checkPropertyInstanceOf(properties[j], itemId, j, resolveType, allowUnresolvedType);
                if (!checkResult.ok) return checkResult;
            }
            if (itemType === PigItemType.aPackage) continue;

            const applicable = new Set(properties.map(prop => prop.instanceOf));
            const visited = new Set<TPigId>();
            let classId: TPigId | undefined = element.instanceOf;
            while (classId && !visited.has(classId)) {
                visited.add(classId);
                const definition = classMap.get(classId);
                if (!definition) break;
                for (const id of definition.enumeratedProperty ?? []) applicable.add(id);
                classId = definition.specializes;
            }
            const definitions = new Map(Array.from(propertyMap).filter(([id]) => applicable.has(id)));
            const occurrenceResult = checkPropertyOccurrence(itemId, properties, definitions);
            if (!occurrenceResult.ok) return occurrenceResult;
        }
    }

    return rspOK;
}

/**
 * Check that property occurrences conform to minCount and maxCount constraints
 * 
 * For string properties (datatype xs:string):
 * - maxCount: applies PER LANGUAGE (each language can have up to maxCount values)
 * - minCount: applies PER LANGUAGE for all languages that ARE present
 *   * At least one language must be present if minCount > 0
 *   * Each present language must have at least minCount values
 * 
 * For all other properties (all datatypes except xs:string):
 * - minCount/maxCount: apply to total occurrences
 * 
 * @param instanceId - ID of the instance (anEntity or aRelationship)
 * @param properties - Array of properties to validate
 * @param propertyMap - Map of Property definitions
 * @returns IRsp (rspOK on success, error on constraint violation)
 */
function checkPropertyOccurrence(
    instanceId: TPigId,
    properties: any[],
    propertyMap: Map<TPigId, any>
): IRsp {
    // For string properties: Map<propClassId, Map<language, count>>
    // For other properties: Map<propClassId, totalCount>
    const stringPropertyOccurrences = new Map<TPigId, Map<string, number>>();
    const otherPropertyOccurrences = new Map<TPigId, number>();

    // Group properties by class and count occurrences
    for (const prop of properties) {
        const propClassId = prop.instanceOf;
        if (!propClassId) {
            continue; // validated elsewhere
        }

        const propDef = propertyMap.get(propClassId);
        if (!propDef) {
            continue; // property not found - validated elsewhere
        }

        // Check if this is a string property (multi-language)
        const isStringProperty = propDef.datatype === 'xs:string' || propDef.datatype === 'xsd:string';

        if (isStringProperty) {
            // For string properties, count per language
            if (!stringPropertyOccurrences.has(propClassId)) {
                stringPropertyOccurrences.set(propClassId, new Map<string, number>());
            }

            // Extract language from the property value
            let lang = 'default';
            if (prop.value) {
                if (typeof prop.value === 'object' && prop.value.lang) {
                    lang = prop.value.lang;
                }
            }

            const langMap = stringPropertyOccurrences.get(propClassId);
            if (langMap)
                langMap.set(lang, (langMap.get(lang) || 0) + 1);
        }
        else {
            // For non-string properties, count total occurrences
            otherPropertyOccurrences.set(
                propClassId,
                (otherPropertyOccurrences.get(propClassId) || 0) + 1
            );
        }
    }

    // Validate ALL properties in propertyMap, not just those that occur
    for (const [propClassId, propDef] of propertyMap) {
        const minCount = propDef.minCount ?? 0;
        const maxCount = propDef.maxCount ?? Infinity;

        // Skip validation if minCount and maxCount are both 0 (property not required and not allowed)
        if (minCount === 0 && maxCount === 0) {
            continue;
        }

        const isStringProperty = propDef.datatype === 'xs:string' || propDef.datatype === 'xsd:string';

        if (isStringProperty) {
            // String property validation
            const langMap = stringPropertyOccurrences.get(propClassId);

            if (!langMap || langMap.size === 0) {
                // Property doesn't occur at all
                if (minCount > 0) {
                    return Msg.create(
                        678,
                        instanceId,
                        propClassId,
                        0,
                        minCount,
                        `no values present (need at least one language with ${minCount} value(s))`
                    );
                }
            } else {
                // Property occurs - check each language
                for (const [lang, count] of langMap) {
                    // minCount: each present language must have at least minCount values
                    if (count < minCount) {
                        return Msg.create(
                            678,
                            instanceId,
                            propClassId,
                            count,
                            minCount,
                            `too few values for language '${lang}'`
                        );
                    }

                    // maxCount: each present language must not exceed maxCount values
                    if (count > maxCount) {
                        return Msg.create(
                            678,
                            instanceId,
                            propClassId,
                            count,
                            maxCount,
                            `too many values for language '${lang}'`
                        );
                    }
                }
            }
        } else {
            // Non-string property validation
            const count = otherPropertyOccurrences.get(propClassId) || 0;

            if (count < minCount) {
                return Msg.create(678, instanceId, propClassId, count, minCount, 'too few occurrences');
            }

            if (count > maxCount) {
                return Msg.create(678, instanceId, propClassId, count, maxCount, 'too many occurrences');
            }
        }
    }

    return rspOK;
}

/**
 * Validate a single aProperty's instanceOf reference
 * @param prop - Property to validate
 * @param parentId - ID of parent item (for error messages)
 * @param propIndex - Index of property in parent's hasProperty array
 * @param resolveType - Look up the referenced item's type.
 * @param allowUnresolvedType - Accept an unresolved foreign ontology type only when requireLoadedTypes is unset or false.
 * @returns IRsp (rspOK on success, error on invalid reference)
 */
function checkPropertyInstanceOf(
    prop: any,
    parentId: string,
    propIndex: number,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined,
    allowUnresolvedType: (id: TPigId) => boolean
): IRsp {
    if (!prop.instanceOf) {
        return Msg.create(672, parentId, propIndex, 'missing instanceOf');
    }

    const targetType = resolveType(prop.instanceOf);
    if (!targetType) {
        // An unresolved foreign type is permitted only when strict type resolution is disabled.
        if (allowUnresolvedType(prop.instanceOf)) return rspOK;
        return Msg.create(673, parentId, `hasProperty[${propIndex}]`, prop.instanceOf, 'not found in loaded or staged graph');
    }

    if (targetType !== PigItemType.Property) {
        return Msg.create(673, parentId, `hasProperty[${propIndex}]`, prop.instanceOf, `expected ${DEF.pfxNsMeta}Property, found ${targetType}`);
    }

    return rspOK;
}

/**
 * Check that all aLink.instanceOf references point to pig:Link items
 * @param pkg - Package to validate
 * @param resolveType - Look up the referenced item's type.
 * @param allowUnresolvedType - Accept an unresolved foreign ontology type only when requireLoadedTypes is unset or false.
 * @returns IRsp (rspOK on success, error on invalid reference)
 */
function checkLinkReferences(
    pkg: IAPackage,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined,
    allowUnresolvedType: (id: TPigId) => boolean
): IRsp {
    for (const item of [pkg, ...pkg.graph]) {
        const itemType = item.itemType;
        const itemId = item.id;

        if ([PigItemType.aPackage, PigItemType.anEntity, PigItemType.aRelationship].some(type => type === itemType)) {
            if (Array.isArray((item as TPigAnElement).hasTargetLink)) {
                for (let j = 0; j < (item as TPigAnElement).hasTargetLink.length; j++) {
                    const link = (item as TPigAnElement).hasTargetLink[j];
                    const checkResult = checkLinkInstanceOf(link, itemId, j, 'hasTargetLink', resolveType, allowUnresolvedType);
                    if (!checkResult.ok) {
                        return checkResult;
                    }
                }
            }
        }

        // Check ARelationship items (hasSourceLink)
        if (itemType === PigItemType.aRelationship) {
            const rel = item as any;

            // Check source links
            if (Array.isArray(rel.hasSourceLink)) {
                for (let j = 0; j < rel.hasSourceLink.length; j++) {
                    const link = rel.hasSourceLink[j];
                    const checkResult = checkLinkInstanceOf(link, itemId, j, 'hasSourceLink', resolveType, allowUnresolvedType);
                    if (!checkResult.ok) {
                        return checkResult;
                    }
                }
            }
        }
    }

    return rspOK;
}

/**
 * Validate a single aLink's instanceOf reference
 * @param link - Link to validate
 * @param parentId - ID of parent item (for error messages)
 * @param linkIndex - Index of link in parent's link array
 * @param linkArrayName - Name of the link array (for error messages)
 * @param resolveType - Look up the referenced item's type.
 * @param allowUnresolvedType - Accept an unresolved foreign ontology type only when requireLoadedTypes is unset or false.
 * @returns IRsp (rspOK on success, error on invalid reference)
 */
function checkLinkInstanceOf(
    link: any, // PigItemType.aSourceLink | PigItemType.aTargetLink,
    parentId: string,
    linkIndex: number,
    linkArrayName: string,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined,
    allowUnresolvedType: (id: TPigId) => boolean
): IRsp {
    if (!link.instanceOf) {
        return Msg.create(674, parentId, linkIndex, linkArrayName, 'missing instanceOf');
    }

    const targetType = resolveType(link.instanceOf);
    if (!targetType) {
        // An unresolved foreign type is permitted only when strict type resolution is disabled.
        if (allowUnresolvedType(link.instanceOf)) return rspOK;
        return Msg.create(673, parentId, `${linkArrayName}[${linkIndex}]`, link.instanceOf, 'not found in loaded or staged graph');
    }

    if (targetType !== PigItemType.Link) {
        return Msg.create(673, parentId, `${linkArrayName}[${linkIndex}]`, link.instanceOf, `expected ${DEF.pfxNsMeta}Link, found ${targetType}`);
    }

    return rspOK;
}

/**
 * Validate the directly referenced instance type, without traversing its ancestry.
 * @param allowUnresolvedType - Accept an unresolved foreign ontology type only when requireLoadedTypes is unset or false.
 */
function checkInstanceOf(
    instanceId: TPigId,
    classId: TPigId,
    instanceKind: string,
    classKind: string,
    expectedType: PigItemTypeValue,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined,
    allowUnresolvedType: (id: TPigId) => boolean
): IRsp {
    const targetType = resolveType(classId);
    if (!targetType) {
        // An unresolved foreign type is permitted only when strict type resolution is disabled.
        if (allowUnresolvedType(classId)) return rspOK;
        return Msg.create(687, instanceId, classId, classId, instanceKind, classKind);
    }
    if (targetType !== expectedType)
        return Msg.create(688, instanceId, classId, instanceKind, `type '${classId}' is ${targetType}, expected ${expectedType}`);
    return rspOK;
}

/**
 * Check instanceOf references for the requested kind of graph item.
 * @param allowUnresolvedType - Accept an unresolved foreign ontology type only when requireLoadedTypes is unset or false.
 */
function checkInstanceReferences(
    pkg: IAPackage,
    itemType: typeof PigItemType.anEntity | typeof PigItemType.aRelationship,
    expectedType: typeof PigItemType.Entity | typeof PigItemType.Relationship,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined,
    allowUnresolvedType: (id: TPigId) => boolean
): IRsp {
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        if (item.itemType !== itemType) continue;
        if (!item.instanceOf) return Msg.create(674, item.id, i, 'instanceOf', 'missing instanceOf');
        const isEntity = itemType === PigItemType.anEntity;
        const rsp = checkInstanceOf(item.id, item.instanceOf, isEntity ? 'anEntity' : 'aRelationship',
            isEntity ? 'Entity' : 'Relationship', expectedType, resolveType, allowUnresolvedType);
        if (!rsp.ok) return rsp;
    }
    return rspOK;
}

function checkReferences(
    pkg: IAPackage,
    itemType: PigItemTypeValue,
    resolveType: (id: TPigId) => PigItemTypeValue | undefined
): IRsp {
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        if (item.itemType !== itemType || !item.specializes) continue;
        const targetType = resolveType(item.specializes);
        if (!targetType) {
            if (LIB.isContextId(item.specializes)) continue;
            return Msg.create(675, item.id, i, 'specializes', item.specializes, 'not found in loaded or staged graph');
        }
        if (targetType !== itemType)
            return Msg.create(675, item.id, i, 'specializes', item.specializes, `expected ${itemType}, found ${targetType}`);
    }
    return rspOK;
}

/**
* Check that all property values conform to their defined value ranges
* - For xs:string: validates maxLength and pattern
* - For numeric types: validates minInclusive and maxInclusive
* - For all types: validates that values are in enumeratedValue list if defined
* @param pkg - Package to validate
* @param propertyMap - Map of Property definitions
* @returns IRsp (rspOK on success, error on constraint violation)
*/
function isValidDate(value: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:Z|([+-])(\d{2}):(\d{2}))?$/.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const zoneHour = Number(match[5] ?? 0);
    const zoneMinute = Number(match[6] ?? 0);
    return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
        && zoneHour <= 14 && zoneMinute < 60 && (zoneHour < 14 || zoneMinute === 0);
}

function checkValueRanges(pkg: IAPackage, propertyMap: Map<TPigId, any>): IRsp {
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemType = (item as any).itemType;
        // @ToDo: Should always be id
        const itemId = (item as any)['@id'] ?? (item as any).id;

        // Check anEntity and aRelationship instances
        if (itemType === PigItemType.anEntity || itemType === PigItemType.aRelationship) {
            const instance = item as TPigAnElement;

            if (!instance.hasProperty || !Array.isArray(instance.hasProperty)) {
                continue;
            }

        /*    let str = 'checkValueRanges - prop list: ';
            instance.hasProperty.forEach(
                (p) => str += `\n-${JSON.stringify(p,null,2)}`
            );
            LOG.debug(str); 
            LOG.debug('checkValueRanges - prop list: ',instance.hasProperty.length); */

            // Check each property value
            for (let j = 0; j < instance.hasProperty.length; j++) {
                const prop = instance.hasProperty[j];
                const propClassId = prop.instanceOf;

                // LOG.debug(`checkValueRanges - prop[${j}]:`, JSON.stringify(prop, null, 2));

                if (!propClassId) {
                    continue; // validated by schema
                }

                const propDef = propertyMap.get(propClassId);
                if (!propDef) {
                    continue; // property definition not found, has been checked before
                }

                // Validate based on datatype
                const datatype = propDef.datatype;
                if (!datatype) {
                    continue; // no datatype defined - validated by schema
                }

                // Get the value resp. idRef to validate
                let pVal = prop.value as string | undefined;
                if ((pVal === undefined || pVal === null)) {
                    LOG.warn(`checkValueRanges: Property[${j}] of item ${instance.id} has no value`);
                    continue; // neither value nor id - validated by schema
                }

                // aProperty instances must have a literal value potentially with restrictions:
                pVal = pVal ?? ''; // satisfy the TypeScript compiler - actually the schema-check assures there is a value.

                // String validation
                // Here (native item.hasProperty), all elements of a multi-language text are listed flat with all other properties.
                if (PigItem.isSupportedStringDatatype(datatype)) {
                    // Perform validation for each language-tagged value
                    // Check maxLength
                    const length = Array.from(pVal).length;
                    if (propDef.maxLength !== undefined && length > propDef.maxLength) {
                        return Msg.create(
                            679,
                            itemId,
                            j,
                            propClassId,
                            `string length ${length} exceeds maxLength ${propDef.maxLength}`
                        );
                    }

                    // Check pattern
                    if (propDef.pattern) {
                        try {
                            // JavaScript's final $ also matches before a trailing newline; SHACL's does not.
                            const pattern = /(^|[^\\])(\\\\)*\$$/.test(propDef.pattern)
                                ? `${propDef.pattern.slice(0, -1)}(?![\\s\\S])`
                                : propDef.pattern;
                            const regex = new RegExp(pattern);
                            if (!regex.test(pVal)) {
                                return Msg.create(
                                    679,
                                    itemId,
                                    j,
                                    propClassId,
                                    `value '${pVal}' does not match pattern '${propDef.pattern}'`
                                );
                            }
                        } catch (e) {
                            LOG.warn(`Invalid regex pattern in property ${propClassId}: ${propDef.pattern}`);
                        }
                    }
                }

                // Number validation
                else if (PigItem.isSupportedNumericDatatype(datatype)) {
                    const numValue = Number(pVal);

                    if (isNaN(numValue)) {
                        return Msg.create(
                            679,
                            itemId,
                            j,
                            propClassId,
                            `value '${pVal}' is not a valid number for datatype ${datatype}`
                        );
                    }

                    // Check minInclusive
                    if (propDef.minInclusive !== undefined && numValue < propDef.minInclusive) {
                        return Msg.create(
                            679,
                            itemId,
                            j,
                            propClassId,
                            `value ${numValue} is less than minInclusive ${propDef.minInclusive}`
                        );
                    }

                    // Check maxInclusive
                    if (propDef.maxInclusive !== undefined && numValue > propDef.maxInclusive) {
                        return Msg.create(
                            679,
                            itemId,
                            j,
                            propClassId,
                            `value ${numValue} exceeds maxInclusive ${propDef.maxInclusive}`
                        );
                    }
                }

                // Other datatypes:
                else if (PigItem.isSupportedDatatype(datatype)) {
                    switch (datatype) {
                        case XsDataType.AnyURI:
                            break;
                        case XsDataType.Date:
                        case XsDataType.DateTime:
                            if (!(datatype === XsDataType.Date ? isValidDate(pVal) : RE.isoDateTime.test(pVal)))
                                return Msg.create(
                                    679,
                                    itemId,
                                    j,
                                    propClassId,
                                    `value '${pVal}' is not a valid ISO-8601 date/time for datatype ${datatype}`
                                );
                    }
                }
                else {
                    return Msg.create(
                        679,
                        itemId,
                        j,
                        propClassId,
                        `Unsupported datatype ${datatype}`
                    );
                }
            }
        }
    }

    return rspOK;
}

/**
 * Check that all targetLinks pointing to enumeration entities can be resolved
 * - Validates that when a Link class points to an Enumeration,
 *   all instances using that Link class reference valid enumeration values
 * - Enumerations are Entity classes with a datatype property
 * - targetLinks must reference anEntity instances whose instanceOf matches the enumeration
 * 
 * @param pkg - Package to validate
 * @param enumerationMap - Map of enumeration Entity class definitions (Entity classes with datatype)
 * @param targetLinkMap - Map from Link class ID to Enumeration class ID
 * @returns IRsp (rspOK on success, error on unresolvable reference)
 */
function checkEnumeratedValues(
    pkg: IAPackage,
    enumerationMap: Map<TPigId, any>,
    targetLinkMap: Map<TPigId, TPigId>
): IRsp {

    // Check targetLinks for a given element
    function checkTargetLinks(
        hasTargetLink: any,
        elementId: TPigId
        // elementLabel: string
    ): IRsp {
        if (Array.isArray(hasTargetLink)) {
            for (let j = 0; j < hasTargetLink.length; j++) {
                const link = hasTargetLink[j];
                const linkClassId = link.instanceOf as TPigId;
                const targetId = link.idRef as TPigId;

                if (!linkClassId || !targetId) {
                    continue; // Validated elsewhere
                }

                // Check if this Link class points to an enumeration
                const enumerationClassId = targetLinkMap.get(linkClassId);
                if (!enumerationClassId) {
                    continue; // This link doesn't point to an enumeration
                }

                // Validate that the targetId references a valid enumeration value
                const targetEnumList = enumerationMap.get(enumerationClassId);
                if (!targetEnumList) {
                    return Msg.create(
                        677,
                        elementId,
                        j,
                        linkClassId,
                        `target enumeration not found in package`
                    );
                }

                // Check whether the targetId is listed in targetEnumList
                if (!targetEnumList.includes(targetId)) {
                    return Msg.create(
                        677,
                        elementId,
                        j,
                        linkClassId,
                        `target enumeration has no enumerated value '${targetId}'`
                    );
                }
            }
        }
        return rspOK;
    }

    // Check the aPackage itself
    if (pkg.hasTargetLink) {
        const rsp = checkTargetLinks(pkg.hasTargetLink, pkg.id ?? 'aPackage'/*, 'aPackage'*/);
        if (!rsp.ok) {
            return rsp;
        }
    }

    // Check all anEntity and aRelationship instances in the graph
    for (let i = 0; i < pkg.graph.length; i++) {
        const item = pkg.graph[i];
        const itemType = (item as any).itemType;
        const itemId = (item as any)['@id'] ?? (item as any).id;

        // Process anEntity and aRelationship instances
        if ([PigItemType.anEntity, PigItemType.aRelationship].includes(itemType)) {
            const instance = item as TPigAnElement;

            // Check hasTargetLink array
            if (instance.hasTargetLink) {
                const rsp = checkTargetLinks(instance.hasTargetLink, itemId/*, itemType*/);
                if (!rsp.ok) {
                    return rsp;
                }
            }
        }
    }

    return rspOK;
}

/**
 * Check that all namespace prefixes used in the package are defined in its context
 * @param pkg - Package to validate
 * @returns IRsp (rspOK on success, error with prefix/item info on failure)
 */
function checkNamespacePrefixes(pkg: IAPackage): IRsp {
    // Build a set of defined namespace prefixes from the package context
    const definedPrefixes = new Set<string>();

    // Parse the context to extract namespace prefixes
    if (pkg.context && Array.isArray(pkg.context)) {
        for (const ns of pkg.context) {
            if (ns && typeof ns === 'object' && 'tag' in ns && typeof ns.tag === 'string') {
                const tag = ns.tag;
                // Remove trailing colon if present to normalize
                const prefix = tag.endsWith(':') ? tag.slice(0, -1) : tag;
                definedPrefixes.add(prefix);
            }
        }
    } else if (pkg.context && typeof pkg.context === 'object' && !Array.isArray(pkg.context)) {
        // Context might be in JSON-LD format: { "cas": "uri", "dcterms": "uri", ... }
        for (const prefix of Object.keys(pkg.context)) {
            definedPrefixes.add(prefix);
        }
    }

    // Check prefixes for a single ID
    function extractPrefix(id: TPigId | undefined): string | null {
        if (!id || typeof id !== 'string') return null;
        // Ignore full IRIs (e.g., https://example.org/...) which don't rely on context prefixes
        if (id.includes('://')) return null;

        const colonIndex = id.indexOf(':');
        return colonIndex > 0 ? id.substring(0, colonIndex) : null;
    }

    // Check all IDs from an item
    function collectIdsFromItem(item: any): TPigId[] {
        const ids: TPigId[] = [];

        // Primary ID
        const primaryId = item['@id'] ?? item.id;
        if (primaryId) ids.push(primaryId);

        // instanceOf reference
        if (item.instanceOf) ids.push(item.instanceOf);

        // specializes reference(s)
        if (item.specializes) {
            if (Array.isArray(item.specializes)) {
                ids.push(...item.specializes);
            } else {
                ids.push(item.specializes);
            }
        }

        // hasProperty references
        if (Array.isArray(item.hasProperty)) {
            for (const prop of item.hasProperty) {
                if (prop.instanceOf) ids.push(prop.instanceOf);
            }
        }

        // hasTargetLink references
        if (Array.isArray(item.hasTargetLink)) {
            for (const link of item.hasTargetLink) {
                if (link.instanceOf) ids.push(link.instanceOf);
                if (link.idRef) ids.push(link.idRef);
            }
        }

        // hasSourceLink references
        if (Array.isArray(item.hasSourceLink)) {
            for (const link of item.hasSourceLink) {
                if (link.instanceOf) ids.push(link.instanceOf);
                if (link.idRef) ids.push(link.idRef);
            }
        }

        // enumeratedProperty references
        if (Array.isArray(item.enumeratedProperty)) {
            ids.push(...item.enumeratedProperty);
        }

        // enumeratedTargetLink references
        if (Array.isArray(item.enumeratedTargetLink)) {
            ids.push(...item.enumeratedTargetLink);
        }

        // enumeratedSourceLink references
        if (Array.isArray(item.enumeratedSourceLink)) {
            ids.push(...item.enumeratedSourceLink);
        }

        // enumeratedEndpoint references
        if (Array.isArray(item.enumeratedEndpoint)) {
            ids.push(...item.enumeratedEndpoint);
        }

        // datatype reference
        if (item.datatype) ids.push(item.datatype);

        return ids;
    }

    // Check the package itself
    const packageIds = collectIdsFromItem(pkg);
    for (const id of packageIds) {
        const prefix = extractPrefix(id);
        if (prefix && !definedPrefixes.has(prefix)) {
            return Msg.create(686, prefix, pkg.id ?? 'aPackage');
        }
    }

    // Check all graph items
    for (const item of pkg.graph) {
        const itemId = (item as any)['@id'] ?? (item as any).id ?? 'unknown';
        const ids = collectIdsFromItem(item);

        for (const id of ids) {
            const prefix = extractPrefix(id);
            if (prefix && !definedPrefixes.has(prefix)) {
                return Msg.create(686, prefix, itemId);
            }
        }
    }

    return rspOK;
}
