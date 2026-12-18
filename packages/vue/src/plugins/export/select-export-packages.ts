/*!
 * Select packages for export, optionally excluding hosted ontologies.
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
import { DEF } from '@cascara/common/lib/definitions';
import { APackage } from '@cascara/common/schema/pig/ts/pig-metaclasses';

/**
 * Expand a compact package ID using the package's own namespace context.
 * Absolute IDs are returned unchanged; global prefix definitions are not used.
 * @param pkg - Package whose ID is to be resolved
 * @returns The expanded package ID
 * @throws If the prefix is missing or maps to multiple namespaces
 */
function expandPackageId(pkg: APackage): string {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(pkg.id)) return pkg.id;
    const colon = pkg.id.indexOf(':');
    if (colon < 1) throw new Error(`Cannot resolve package ID '${pkg.id}': missing namespace prefix.`);
    const prefix = pkg.id.slice(0, colon);
    const context = pkg.context;
    const matches = Array.isArray(context)
        ? context.filter(ns => ns.tag.replace(/:$/, '') === prefix).map(ns => ns.uri)
        : context && typeof context === 'object'
            ? Object.entries(context).filter(([tag]) => tag.replace(/:$/, '') === prefix).map(([, uri]) => uri)
            : [];
    const namespaces = [...new Set(matches)];
    if (namespaces.length !== 1 || typeof namespaces[0] !== 'string' || !namespaces[0]) {
        throw new Error(`Cannot resolve package ID '${pkg.id}': namespace '${prefix}:' is missing or ambiguous.`);
    }
    return namespaces[0] + pkg.id.slice(colon + 1);
}

/**
 * Select whole packages by matching their expanded IDs against DEF.hostedOntology.
 * Different hosted packages may share a namespace; their package IDs must be unique.
 * Graph items and references within selected packages are not filtered or changed.
 * @param packages - Loaded packages, in export order
 * @param filterHosted - Whether the export format enables hosted-package filtering
 * @param includeHosted - Whether to include hosted packages when filtering is enabled
 * @returns The original array when filtering is disabled or hosted packages are included;
 *          otherwise, a new array containing only non-hosted packages
 * @throws If filtering is enabled and a hosted ID is invalid or duplicated, or a package ID cannot be resolved
 */
export function selectExportPackages(packages: APackage[], filterHosted: boolean, includeHosted: boolean): APackage[] {
    if (!filterHosted || includeHosted) return packages;
    const hostedIds = new Set<string>();
    for (const ontology of DEF.hostedOntology) {
        if (!ontology.packageId || !/^[a-z][a-z0-9+.-]*:\/\//i.test(ontology.packageId)) {
            throw new Error(`Hosted ontology '${ontology.tag}' must have an expanded package ID.`);
        }
        if (hostedIds.has(ontology.packageId)) {
            throw new Error(`Duplicate hosted ontology package ID '${ontology.packageId}'.`);
        }
        hostedIds.add(ontology.packageId);
    }
    return packages.filter(pkg => !hostedIds.has(expandPackageId(pkg)));
}
