# Multiple Inheritance: Recommendation and Plan

## Goal and scope

Allow CASCaRA classes and properties to specialize more than one parent. OWL/RDFS supports multiple `rdfs:subClassOf` and `rdfs:subPropertyOf` statements; multiple named parents mean membership in all parent classes, not a choice between them. Supporting named parent IDs does not imply support for anonymous OWL class expressions or complete OWL reasoning.

This is a proposal for later work, not an implemented feature. Today, `specializes` is a single optional ID, and validation, serialization and presentation assume a single chain of ancestors.

## Recommendation

Represent `specializes` as a collection of parent IDs in the native metamodel. Accept the existing scalar form when reading older data and normalize it to a collection internally. Treat parent order as non-semantic, while using a deterministic order for serialization. Decide the canonical output form and versioning strategy before implementation: older consumers will not necessarily understand arrays, even if singleton inputs remain supported.

Define validation and inherited-constraint semantics before implementing the representation and graph traversal together. OWL interoperability is a goal, but CASCaRA's validation rules must be specified explicitly rather than assumed to follow all OWL reasoning behavior.

## Decisions to make first

- **Scope and compatibility:** Decide which metaclasses support multiple parents (Entity, Relationship, Property, Link and Enumeration), and which parent metaclasses are compatible. Define the handling of absent and empty collections, duplicate IDs, updates to existing parent sets and schema versions.
- **External parents and roots:** Decide how unresolved parents in trusted context or hosted ontologies are handled. For instance validation, decide whether one proven path to the required CASCaRA root is sufficient, what other branches must prove, and whether explicit trusted mappings are needed. An unresolved context parent does not by itself prove CASCaRA ancestry. Harmonization of context ontology exemptions is separate work.
- **Inherited constraints:** Decide how inherited property and link permissions, endpoints, cardinalities, datatypes and value restrictions combine, and how conflicts are reported. Current enumerated-property and link list handling generally unions inherited lists, with an unspecified list meaning all are allowed; multiple inheritance amplifies this behavior. Do not assume all constraint facets are currently inherited.
- **Interchange:** Choose canonical JSON-LD and XML representations and a migration/versioning policy. In particular, determine whether singleton exports retain their legacy shape or always use the new collection form.
- **Outline presentation:** Choose whether a multiply inherited item appears under every parent or under one primary parent with cross-links. Parent order should not implicitly create a semantic primary parent.

## Implementation plan

1. **Model and schemas.** Update the native TypeScript model, validation and update rules, internal schemas and JSON-LD schemas. Normalize legacy single-parent input and specify deterministic serialization and parent-set comparison.
2. **Imports, exports and persistence.** Update JSON-LD and XML imports and exports to accept multiple references, including repeated XML elements, while preserving legacy input. Emit all appropriate RDFS statements in Turtle and all specialization edges in graph formats. Audit Neo4j import, IndexedDB/proxy serialization, cache, API contracts, transformations and generated data for scalar assumptions. Plan migration of persisted records and compatibility with older consumers.
3. **Graph validation.** Traverse all parent branches across loaded packages using the existing resolution precedence. Validate parent existence and type, duplicates, self-links and cycles. Distinguish the active traversal path from completed nodes so valid diamond inheritance is accepted while a cycle on any branch is detected. Apply the agreed root and external-ontology policy.
4. **Inherited constraints.** Update each existing single-parent traversal to process all relevant ancestors and apply the agreed merge and conflict rules. Avoid duplicate inherited definitions and report contradictory restrictions explicitly.
5. **Presentation and navigation.** Update specialization outlines, graph visualizations, HTML and Mermaid output to represent all parent edges. If items appear more than once in an outline, give occurrences distinct UI identities and preserve navigation to the underlying item; bound traversal even for invalid cyclic data.
6. **Tests and documentation.** Cover legacy singleton input, multiple-parent round trips, diamonds, cycles, missing and incompatible parents, cross-package parents, external parents, constraint conflicts, persistence and navigation. Verify existing single-inheritance behavior and document the new interchange and compatibility rules.
