# Import Procedures

## Package dependencies
During imports in the Vue app, `cas:import` references are downloaded recursively and staged
with the selected packages before graph constraints are checked. XML also accepts `owl:imports`.
Packages are validated in dependency-first order; the first error aborts the transaction. Validation
resolves references in the staged graph first, then the loaded graph, and finally allows eligible
context-ontology references. After version selection the effective graph is also checked before commit.
Dependency URLs must use HTTP or HTTPS and their paths must end in `.cas.jsonld`, `.cas.xml`,
`.cas.jsonld.zip` or `.cas.xml.zip` (case-insensitive); query strings and fragments are allowed.
ZIP entries must follow the corresponding `.cas.jsonld` or `.cas.xml` naming convention. Browser
requests require CORS permission. A failed import, cycle, or unsupported URL fails the transaction
without changing the stored graph. A transaction is limited to 100 dependency URLs and 32 levels.
After a successful import, the dialog reports how many additional packages were loaded as dependencies.
The common importers do not fetch dependencies themselves: direct callers (such as test cases) that
use `deferConstraintChecks: true` must resolve imports and validate the complete graph before using it.
RAS 3.0 data packages import the RAS type definitions, which in turn import the CASCaRA semantic infrastructure.
Both are staged before validation. The RAS type archive uses the HTTPS destination of the published HTTP URL
and must be available to the browser with CORS permission. The RAS importer validates the source document
against the RAS 3.0 JSON schema before transformation, including structural, enumeration, URI and date
constraints. Generated RAS property definitions also carry enumeration patterns, string length and contact
pattern restrictions; general link endpoint and occurrence validation remains subject to the limitations below.

## Reference validation

A `specializes` target must be present in the loaded or staged graph, unless its namespace is in
`foreignOntology`. When a target is present, its `itemType` must match the specializing item,
including for foreign-ontology targets. Hosted ontologies are not exempt from this check.

The `instanceOf` target of each CASCaRA instance, including a package and its embedded properties
and links, must be present in the loaded or staged graph unless its namespace is in `foreignOntology`.
Pass `requireLoadedTypes: true` to package constraint validation (or `APackage.set`, `setJSONLD`,
`setXML`, or Vue's `commitImport`) to require all instance types to resolve in the staged or loaded graph, 
so context ontology types are not allowed. 
A resolved type must have the expected `itemType` in either mode. Instance types are checked directly; 
their specialization ancestry is not required to reach a particular CASCaRA root. 
Without a loaded definition, constraints depending on that definition cannot be checked. 
The OWL `instanceOf` values of CASCaRA type definitions are handled by schema validation, 
so graph resolution is not required.

Callers can supply complete `stagedItems` and `loadedItems` to make definitions available to all
checks. Alternatively, `resolveItem` may return full items missing from those lists. Referenced
definitions and their dependencies are collected before the checks run; supplied graph items take
precedence. The resolver must return items by ID, not only their item types.
