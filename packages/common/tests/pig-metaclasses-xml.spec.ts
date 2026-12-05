/*!
 * Unit tests for PIG metaclasses XML methods
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 *
 * Note:
 * - a roundtrip test via setXML() and getXML() and enumerated (enumerated) values
 *   is contained in pig-package-constraints-valueRanges.spec.ts
 *
 */

import { DEF } from '../src/lib/definitions';
import {
    Enumeration, Property, Link, Entity, Relationship,
    AnEntity, ARelationship
} from '../src/schema/pig/ts/pig-metaclasses';

describe('PIG Metaclasses XML Import', () => {
    describe('Property.setXML()', () => {
        it('should import native title and datatype (1)', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Property id="${DEF.pfxNsDcmi}title" rdf:type="owl:DatatypeProperty">
                    <${DEF.pfxNsDcmi}title xml:lang="en">Title</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">Titel</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">Titre</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">
                        <p>A name given to the resource. <small>(<i>source: <a href="http://purl.org/dc/elements/1.1/title">DCMI</a></i>)</small></p>
                    </${DEF.pfxNsDcmi}description>
                    <!-- define datatype with XML schema terms -->
                    <xs:simpleType>
                        <xs:restriction base="xs:string">
                            <xs:maxLength value="256"/>
                            <xs:maxOccurs>1</xs:maxOccurs>
                        </xs:restriction>
                    </xs:simpleType>
                </${DEF.pfxNsMeta}Property>
            `;

            const prop = new Property().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!prop.status().ok)
                console.error('status:', prop.status());
            expect(prop.status().ok).toBe(true);
            expect(prop.title).toBeDefined();
            expect(prop.title!.length).toBe(3);
            expect(prop.datatype).toBe('xs:string');
            expect(prop.maxLength).toBe(256);
            expect(prop.maxCount).toBe(1);
        });

        it('should import native title and datatype (2)', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Property id="${DEF.pfxNsDcmi}title" rdf:type="owl:DatatypeProperty">
                    <${DEF.pfxNsDcmi}title xml:lang="en">Title</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">Titel</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">Titre</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">
                        <p>A name given to the resource. <small>(<i>source: <a href="http://purl.org/dc/elements/1.1/title">DCMI</a></i>)</small></p>
                    </${DEF.pfxNsDcmi}description>
                    <!-- define datatype with SHACL terms -->
                    <sh:datatype>xs:string</sh:datatype>
                    <sh:maxLength>256</sh:maxLength>
                    <sh:maxCount>1</sh:maxCount>
                </${DEF.pfxNsMeta}Property>
            `;

            const prop = new Property().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!prop.status().ok)
                console.error('status:', prop.status());
            expect(prop.status().ok).toBe(true);
            expect(prop.title).toBeDefined();
            expect(prop.title!.length).toBe(3);
            expect(prop.title![0]!.value).toBe('Title');
            expect(prop.title![0]!.lang).toBe('en');
            expect(prop.datatype).toBe('xs:string');
            expect(prop.maxLength).toBe(256);
            expect(prop.maxCount).toBe(1);
        });

        it('should import native description', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Property id="${DEF.pfxNsDcmi}description" rdf:type="owl:DatatypeProperty">
                    <${DEF.pfxNsDcmi}title xml:lang="en">Title</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">A Description</${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsDcmi}description xml:lang="de">Eine Beschreibung</${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsDcmi}description xml:lang="fr">Une description</${DEF.pfxNsDcmi}description>
                    <xs:simpleType>
                        <xs:restriction base="xs:string">
                            <xs:maxOccurs>1</xs:maxOccurs>
                        </xs:restriction>
                    </xs:simpleType>
                </${DEF.pfxNsMeta}Property>
            `;

            const prop = new Property().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!prop.status().ok)
                console.error('status:', prop.status());
            expect(prop.status().ok).toBe(true);
            expect(prop.title).toBeDefined();
            expect(prop.title!.length).toBe(1);
            expect(prop.title![0]!.value).toBe('Title');
            expect(prop.title![0]!.lang).toBe('en');
            expect(prop.description).toBeDefined();
            expect(prop.description!.length).toBe(3);
            expect(prop.description![2]!.value).toBe('Une description');
            expect(prop.description![2]!.lang).toBe('fr');
        });

        it('should import SpecIF:Priority property with enumeratedValues', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Enumeration id="SpecIF:Priority-Value" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title xml:lang="en">Priority</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">Priorität</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">Priorité</${DEF.pfxNsDcmi}title>
                    <skos:definition xml:lang="en">Enumerated values for the 'Priority' of a resource.</skos:definition>
                    <${DEF.pfxNsDcmi}modified>2020-03-26T22:59:00+02:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsMeta}specializes>cas:Enumeration</${DEF.pfxNsMeta}specializes>
                    <xs:simpleType>
                        <xs:restriction base="xs:string"/>
                    </xs:simpleType>
                    <${DEF.pfxNsMeta}enumeratedValue id="SpecIF:priorityHigh">
                        <${DEF.pfxNsDcmi}title xml:lang="en">high</${DEF.pfxNsDcmi}title>
                        <${DEF.pfxNsDcmi}title xml:lang="de">hoch</${DEF.pfxNsDcmi}title>
                        <${DEF.pfxNsDcmi}title xml:lang="fr">haut</${DEF.pfxNsDcmi}title>
                    </${DEF.pfxNsMeta}enumeratedValue>
                    <${DEF.pfxNsMeta}enumeratedValue id="SpecIF:priorityMedium">
                        <${DEF.pfxNsDcmi}title xml:lang="en">medium</${DEF.pfxNsDcmi}title>
                        <${DEF.pfxNsDcmi}title xml:lang="de">mittel</${DEF.pfxNsDcmi}title>
                        <${DEF.pfxNsDcmi}title xml:lang="fr">moyen</${DEF.pfxNsDcmi}title>
                    </${DEF.pfxNsMeta}enumeratedValue>
                    <${DEF.pfxNsMeta}enumeratedValue id="SpecIF:priorityLow">
                        <${DEF.pfxNsDcmi}title xml:lang="en">low</${DEF.pfxNsDcmi}title>
                        <${DEF.pfxNsDcmi}title xml:lang="de">niedrig</${DEF.pfxNsDcmi}title>
                        <${DEF.pfxNsDcmi}title xml:lang="fr">bas</${DEF.pfxNsDcmi}title>
                    </${DEF.pfxNsMeta}enumeratedValue>
                </${DEF.pfxNsMeta}Enumeration>
            `;

            const en = new Enumeration().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!en.status().ok)
                console.error('status:', en.status());
            expect(en.status().ok).toBe(true);

            // Get the enumeration data
            const enumData = en.get();

            // Verify enumeratedValue structure exists
            expect(enumData?.enumeratedValue).toBeDefined();
            expect(Array.isArray(enumData?.enumeratedValue)).toBe(true);
            expect(enumData?.enumeratedValue?.length).toBe(3);

            // Find SpecIF:priorityHigh
            const priorityHigh = enumData?.enumeratedValue?.find((ev:any) => ev.id === 'SpecIF:priorityHigh');
            expect(priorityHigh).toBeDefined();

            // Verify title structure
            expect(priorityHigh?.title).toBeDefined();
            expect(Array.isArray(priorityHigh?.title)).toBe(true);

            // Find German title
            const germanTitle = priorityHigh?.title?.find((t:any) => t.lang === 'de');
            expect(germanTitle).toBeDefined();
            expect(germanTitle?.value).toBe('hoch');
        });
    });

    describe('Link.setXML()', () => {
        it(`should import ${DEF.pfxNsMeta}Link`, () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Link id="${DEF.pfxNsMeta}Link" rdf:type="owl:ObjectProperty">
                    <${DEF.pfxNsMeta}enumeratedEndpoint>
                        <idRef>${DEF.pfxNsMeta}Entity</idRef>
                        <idRef>${DEF.pfxNsMeta}Relationship</idRef>
                    </${DEF.pfxNsMeta}enumeratedEndpoint>
                    <${DEF.pfxNsDcmi}title>linked with</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>Connects a reified relationship with its source or target. Also connects an organizer to a model element</${DEF.pfxNsDcmi}description>
                </${DEF.pfxNsMeta}Link>
            `;

            const link = new Link().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!link.status().ok)
                console.error('status:', link.status());
            expect(link.status().ok).toBe(true);
            expect(link.enumeratedEndpoint?.length).toBe(2);
            expect(link.enumeratedEndpoint[0]).toContain('Entity');
        });

        it(`should import ${DEF.pfxNsMeta}SourceLink`, () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Link id="${DEF.pfxNsMeta}SourceLink" rdf:type="owl:ObjectProperty">
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}Link</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsMeta}enumeratedEndpoint>
                        <idRef>${DEF.pfxNsMeta}Entity</idRef>
                        <idRef>${DEF.pfxNsMeta}Relationship</idRef>
                    </${DEF.pfxNsMeta}enumeratedEndpoint>
                    <${DEF.pfxNsDcmi}title>to source</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>Connects the source of a reified relationship.</${DEF.pfxNsDcmi}description>
                </${DEF.pfxNsMeta}Link>
            `;

            const link = new Link().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!link.status().ok)
                console.error('status:', link.status());
            expect(link.status().ok).toBe(true);
            expect(link.specializes).toBe(`${DEF.pfxNsMeta}Link`);
        });

        it('should import SpecIF:writes-toSource', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Link id="SpecIF:writes-toSource" rdf:type="owl:ObjectProperty">
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}SourceLink</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsDcmi}title>SpecIF:writes to source</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>Connects the source of SpecIF:writes</${DEF.pfxNsDcmi}description>
                    <!-- enumeratedEndpoint without embedded idRef is supported for single values -->
                    <${DEF.pfxNsMeta}enumeratedEndpoint>FMC:Actor</${DEF.pfxNsMeta}enumeratedEndpoint>
                </${DEF.pfxNsMeta}Link>
            `;

            const link = new Link().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!link.status().ok)
                console.error('status:', link.status());
            expect(link.status().ok).toBe(true);
        });

        it(`should import ${DEF.pfxNsMeta}lists`, () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Link id="${DEF.pfxNsMeta}lists" rdf:type="owl:ObjectProperty">
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}TargetLink</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsMeta}enumeratedEndpoint>
                        <idRef>${DEF.pfxNsMeta}Entity</idRef>
                        <idRef>${DEF.pfxNsMeta}Relationship</idRef>
                        <idRef>${DEF.pfxNsMeta}Organizer</idRef>
                    </${DEF.pfxNsMeta}enumeratedEndpoint>
                    <${DEF.pfxNsDcmi}title>lists</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>Lists an entity, a relationship or a subordinated organizer.</${DEF.pfxNsDcmi}description>
                </${DEF.pfxNsMeta}Link>
            `;

            const link = new Link().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!link.status().ok)
                console.error('status:', link.status());
            expect(link.status().ok).toBe(true);
        });
    });

    describe('Entity.setXML()', () => {
        it('preserves nested SVG icons and plain text icons', () => {
            const makeEntity = (icon: string) => new Entity().setXML(`
                <cas:Entity xmlns:cas="https://example.org/cas#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dcterms="http://purl.org/dc/terms/" id="cas:Entity" rdf:type="owl:Class">
                    <dcterms:title>Entity</dcterms:title><cas:icon>${icon}</cas:icon>
                </cas:Entity>`);
            const withSvg = makeEntity('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g class="outline"><polygon points="1,2 3,4 5,6"/></g></svg>');
            expect(withSvg.status().ok).toBe(true);
            expect(withSvg.icon?.value).toContain('<svg');
            expect(withSvg.icon?.value).toContain('points="1,2 3,4 5,6"');
            const withText = makeEntity('★');
            expect(withText.status().ok).toBe(true);
            expect(withText.icon?.value).toBe('★');
        });

        it(`should import ${DEF.pfxNsMeta}Entity`, () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Entity id="${DEF.pfxNsMeta}Entity" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title>Entity</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>A PIG meta-model element used for entities (aka resources or artifacts).</${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}enumeratedProperty>
                        <idRef>${DEF.pfxNsMeta}Category</idRef>
                    </${DEF.pfxNsMeta}enumeratedProperty>
                    <${DEF.pfxNsMeta}enumeratedTargetLink>
                        <!-- no targetLinks allowed -->
                    </${DEF.pfxNsMeta}enumeratedTargetLink>
                </${DEF.pfxNsMeta}Entity>
            `;

            const entity = new Entity().setXML(xmlInput);

             // check the attribute values upon creation:
            if (!entity.status().ok)
                console.error('status:', entity.status());
            expect(entity.status().ok).toBe(true);
            expect(entity.enumeratedProperty?.length).toBe(1);
            expect(entity.enumeratedTargetLink?.length).toBe(0);
        });

        it(`should import ${DEF.pfxNsMeta}HierarchyRoot`, () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Entity id="${DEF.pfxNsMeta}HierarchyRoot" rdf:type="owl:Class">
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}Organizer</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsDcmi}title>Hierarchy Root</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>A subclass of PIG organizer serving as a root for hierarchically organized graph elements.</${DEF.pfxNsDcmi}description>
                    <!-- all properties allowed -->
                    <${DEF.pfxNsMeta}enumeratedTargetLink>
                        <idRef>${DEF.pfxNsMeta}lists</idRef>
                    </${DEF.pfxNsMeta}enumeratedTargetLink>
                </${DEF.pfxNsMeta}Entity>
            `;

            const entity = new Entity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!entity.status().ok)
                console.error('status:', entity.status());
            expect(entity.status().ok).toBe(true);
            expect(entity.enumeratedProperty).toBe(undefined);
            expect(entity.enumeratedTargetLink?.length).toBe(1);
            expect(entity.enumeratedTargetLink![0]).toBe(`${DEF.pfxNsMeta}lists`);
        });

        it('should import FMC:Actor', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Entity id="FMC:Actor" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title xml:lang="en">Actor</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">Akteur</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">Acteur</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">
                        <p>An 'Actor' is a fundamental model element type representing an active entity, be it an activity, a process step, a function, a system component or a role.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}Entity</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsMeta}icon>&#x25A1;</${DEF.pfxNsMeta}icon>
                    <!-- enumeratedProperty without embedded idRef is supported for single values -->
                    <${DEF.pfxNsMeta}enumeratedProperty>${DEF.pfxNsMeta}Category</${DEF.pfxNsMeta}enumeratedProperty>
                </${DEF.pfxNsMeta}Entity>
            `;

            const entity = new Entity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!entity.status().ok)
                console.error('status:', entity.status());
            expect(entity.status().ok).toBe(true);
            // console.debug('FMC:Actor', entity.title);
            expect(entity.title!.length).toBe(3);
            expect(entity.title![1].value).toBe('Akteur');
            expect(entity.title![1].lang).toBe('de');
            expect(entity.enumeratedProperty?.length).toBe(1);
            expect(entity.enumeratedProperty![0]).toBe(`${DEF.pfxNsMeta}Category`);
            expect(entity.enumeratedTargetLink).toBe(undefined);
        });

        it('should import IREB:Requirement', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Entity id="IREB:Requirement" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title xml:lang="en">Requirement</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">Anforderung</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">Exigence</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">
                        <p>A 'Requirement' is a singular documented physical and functional need that a particular design, product or process must be able to perform.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}Entity</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsMeta}enumeratedProperty>
                        <idRef>SpecIF:Priority</idRef>
                    </${DEF.pfxNsMeta}enumeratedProperty>
                </${DEF.pfxNsMeta}Entity>
            `;

            const entity = new Entity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!entity.status().ok)
                console.error('status:', entity.status());
            expect(entity.status().ok).toBe(true);
        });
    });

    describe('Relationship.setXML()', () => {
        it(`should import ${DEF.pfxNsMeta}Relationship`, () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Relationship id="${DEF.pfxNsMeta}Relationship" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title>Relationship</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>A PIG meta-model element used for reified relationships (aka predicates).</${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}enumeratedProperty>
                        <idRef>${DEF.pfxNsMeta}Category</idRef>
                    </${DEF.pfxNsMeta}enumeratedProperty>
                    <${DEF.pfxNsMeta}enumeratedSourceLink>
                        <idRef>${DEF.pfxNsMeta}SourceLink</idRef>
                    </${DEF.pfxNsMeta}enumeratedSourceLink>
                    <${DEF.pfxNsMeta}enumeratedTargetLink>
                        <idRef>${DEF.pfxNsMeta}TargetLink</idRef>
                    </${DEF.pfxNsMeta}enumeratedTargetLink>
                </${DEF.pfxNsMeta}Relationship>
            `;

            const rel = new Relationship().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!rel.status().ok)
                console.error('status:', rel.status());
            expect(rel.status().ok).toBe(true);
        });

        it('should import SpecIF:writes', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Relationship id="SpecIF:writes" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title xml:lang="en">writes</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">schreibt</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">écrit</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">A [[FMC:Actor]] 'writes' (changes) a [[FMC:State]].</${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}Relationship</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsMeta}enumeratedSourceLink>
                        <idRef>SpecIF:writes-toSource</idRef>
                    </${DEF.pfxNsMeta}enumeratedSourceLink>
                    <${DEF.pfxNsMeta}enumeratedTargetLink>
                        <idRef>SpecIF:writes-toTarget</idRef>
                    </${DEF.pfxNsMeta}enumeratedTargetLink>
                </${DEF.pfxNsMeta}Relationship>
            `;

            const rel = new Relationship().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!rel.status().ok)
                console.error('status:', rel.status());
            expect(rel.status().ok).toBe(true);
        });

        it('should import oslc_rm:satisfies', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}Relationship id="oslc_rm:satisfies" rdf:type="owl:Class">
                    <${DEF.pfxNsDcmi}title xml:lang="en">satisfies</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="de">erfüllt</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}title xml:lang="fr">satisfait</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description xml:lang="en">
                        <p>The object is satisfied by the subject.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}specializes>${DEF.pfxNsMeta}Relationship</${DEF.pfxNsMeta}specializes>
                    <${DEF.pfxNsMeta}enumeratedSourceLink>
                        <idRef>oslc_rm:satisfies-toSource</idRef>
                    </${DEF.pfxNsMeta}enumeratedSourceLink>
                    <${DEF.pfxNsMeta}enumeratedTargetLink>
                        <idRef>oslc_rm:satisfies-toTarget</idRef>
                    </${DEF.pfxNsMeta}enumeratedTargetLink>
                </${DEF.pfxNsMeta}Relationship>
            `;

            const rel = new Relationship().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!rel.status().ok)
                console.error('status:', rel.status());
            expect(rel.status().ok).toBe(true);
        });
    });

    describe('AnEntity.setXML()', () => {
        it('should import requirement entity with a targetLink (1)', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:Req-1a8016e2872e78ecadc50feddc00029b" rdf:type="IREB:Requirement">
                    <${DEF.pfxNsDcmi}modified>2020-10-17T10:00:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>Data Volume</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>
                        <p>The data store MUST support a total volume up to 850 GB.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}aTargetLink rdf:type="SpecIF:Priority">
                        <idRef>SpecIF:priorityHigh</idRef>
                    </${DEF.pfxNsMeta}aTargetLink>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);
            expect(anEntity).toBeDefined();
            expect(anEntity!.instanceOf).toBe('IREB:Requirement');  // Should be normalized
            expect(anEntity!.hasTargetLink?.length).toBe(1);
            expect(anEntity!.hasTargetLink![0]?.idRef).toBe(`SpecIF:priorityHigh`);
            expect(anEntity!.hasTargetLink![0]?.instanceOf).toBe(`SpecIF:Priority`);  // Should be normalized
        });

        it('should import requirement entity with a targetLink (2)', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:Req-1a8016e2872e78ecadc50feddc00029b" cas:instanceOf="IREB:Requirement">
                    <${DEF.pfxNsDcmi}modified>2020-10-17T10:00:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>Data Volume</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>
                        <p>The data store MUST support a total volume up to 850 GB.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}aTargetLink cas:instanceOf="SpecIF:Priority">
                        <idRef>SpecIF:priorityHigh</idRef>
                    </${DEF.pfxNsMeta}aTargetLink>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);
            expect(anEntity).toBeDefined();
            expect((anEntity as any)?.instanceOf).toBe('IREB:Requirement');  // Should be normalized
            expect(anEntity!.hasTargetLink?.length).toBe(1);
            expect(anEntity!.hasTargetLink![0]?.idRef).toBe(`SpecIF:priorityHigh`);
            expect(anEntity!.hasTargetLink![0]?.instanceOf).toBe(`SpecIF:Priority`);  // Should be normalized
        });

        it('should import requirement entity with a targetLink (3)', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:Req-1a8016e2872e78ecadc50feddc00029b">
                    <rdf:type>IREB:Requirement</rdf:type>
                    <${DEF.pfxNsDcmi}modified>2020-10-17T10:00:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>Data Volume</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>
                        <p>The data store MUST support a total volume up to 850 GB.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}aTargetLink>
                        <rdf:type>SpecIF:Priority</rdf:type>
                        <idRef>SpecIF:priorityHigh</idRef>
                    </${DEF.pfxNsMeta}aTargetLink>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);
            expect(anEntity).toBeDefined();
            expect((anEntity as any)?.instanceOf).toBe('IREB:Requirement');  // Should be normalized
            expect(anEntity!.hasTargetLink?.length).toBe(1);
            expect(anEntity!.hasTargetLink![0]?.idRef).toBe(`SpecIF:priorityHigh`);
            expect(anEntity!.hasTargetLink![0]?.instanceOf).toBe(`SpecIF:Priority`);  // Should be normalized
        });

        it('should import requirement entity with a targetLink (4)', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:Req-1a8016e2872e78ecadc50feddc00029b">
                    <cas:instanceOf>IREB:Requirement</cas:instanceOf>
                    <${DEF.pfxNsDcmi}modified>2020-10-17T10:00:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>Data Volume</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>
                        <p>The data store MUST support a total volume up to 850 GB.</p>
                    </${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}aTargetLink>
                        <cas:instanceOf>SpecIF:Priority</cas:instanceOf>
                        <idRef>SpecIF:priorityHigh</idRef>
                    </${DEF.pfxNsMeta}aTargetLink>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);
            expect(anEntity).toBeDefined();
            expect((anEntity as any)?.instanceOf).toBe('IREB:Requirement');  // Should be normalized
            expect(anEntity!.hasTargetLink?.length).toBe(1);
            expect(anEntity!.hasTargetLink![0]?.idRef).toBe(`SpecIF:priorityHigh`);
            expect(anEntity!.hasTargetLink![0]?.instanceOf).toBe(`SpecIF:Priority`);  // Should be normalized
        });

        it('should import diagram entity with properties and links', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:Diagram-aec0df7900010000017001eaf53e8876" rdf:type="${DEF.pfxNsMeta}View">
                    <${DEF.pfxNsDcmi}modified>2020-03-06T08:32:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>IT-Integration: FiCo-Application and FiCo-Data</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsMeta}aProperty rdf:type="SpecIF:Diagram">
                        <value>
                            <p class="inline-label">Model Diagram:</p>
                            <p>
                                <object type="image/svg+xml" data="files_and_images/Very-Simple-Model-FMC.svg">Notation: FMC Block Diagram</object>
                            </p>
                        </value>
                    </${DEF.pfxNsMeta}aProperty>
                    <${DEF.pfxNsMeta}aProperty rdf:type="${DEF.pfxNsMeta}Category">
                        <value>FMC Block Diagram</value>
                    </${DEF.pfxNsMeta}aProperty>
                    <${DEF.pfxNsMeta}aTargetLink rdf:type="${DEF.pfxNsMeta}shows">
                        <idRef>d:MEl-50fbfe8f0029b1a8016ea86245a9d83a</idRef>
                        <idRef>d:MEl-50feddc00029b1a8016e2872e78ecadc</idRef>
                    </${DEF.pfxNsMeta}aTargetLink>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);
            // console.debug('anEntity', JSON.stringify(anEntity,null,2));

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);

            expect(anEntity.hasProperty?.length).toBe(2);
            expect(anEntity.hasProperty[1].instanceOf).toBe(`${DEF.pfxNsMeta}Category`);
            // console.debug('anEntity.hasTargetLink', anEntity.hasTargetLink);
            expect(anEntity.hasTargetLink?.length).toBe(2);
            expect(anEntity.hasTargetLink[0].idRef).toBe('d:MEl-50fbfe8f0029b1a8016ea86245a9d83a');

        });

        it('should import FMC:Actor entity', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:MEl-50fbfe8f0029b1a8016ea86245a9d83a" rdf:type="${DEF.pfxNsMeta}Actor">
                    <${DEF.pfxNsDcmi}modified>2020-03-06T09:04:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>FiCo-Application</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsDcmi}description>
                        <p>IT-Application for Finance and Controlling.</p>
                    </${DEF.pfxNsDcmi}description>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);
        });

        it('should import an aProperty with multiple <value> children as separate aProperty instances', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}anEntity id="d:MEl-50fbfe8f0029b1a8016ea86245a9d83b" rdf:type="${DEF.pfxNsMeta}Actor">
                    <${DEF.pfxNsDcmi}modified>2026-01-20T09:38:26.464Z</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}title>FiCo-Data</${DEF.pfxNsDcmi}title>
                    <${DEF.pfxNsMeta}aProperty rdf:type="${DEF.pfxNsDcmi}contributor">
                        <value>mailto:Oskar.Dungern@gfse.org</value>
                        <value>mailto:Michael.Kirsch@prostep.com</value>
                    </${DEF.pfxNsMeta}aProperty>
                </${DEF.pfxNsMeta}anEntity>
            `;

            const anEntity = new AnEntity().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!anEntity.status().ok)
                console.error('status:', anEntity.status());
            expect(anEntity.status().ok).toBe(true);

            // Both <value> children must be ingested as two separate aProperty instances,
            // both sharing the same instanceOf, instead of only the last one surviving.
            expect(anEntity.hasProperty?.length).toBe(2);
            expect(anEntity.hasProperty[0].instanceOf).toBe(`${DEF.pfxNsDcmi}contributor`);
            expect(anEntity.hasProperty[1].instanceOf).toBe(`${DEF.pfxNsDcmi}contributor`);
            expect(anEntity.hasProperty[0].value).toBe('mailto:Oskar.Dungern@gfse.org');
            expect(anEntity.hasProperty[1].value).toBe('mailto:Michael.Kirsch@prostep.com');
        });
    });

    describe('ARelationship.setXML()', () => {
        it('should import oslc_rm:satisfies relationship', () => {
            const xmlInput = `
                <${DEF.pfxNsMeta}aRelationship id="d:Ssat-50feddc00029b1a8016e2872e78ecadc-1a8016e2872e78ecadc50feddc00029b" rdf:type="${DEF.pfxNsMeta}satisfies">
                    <${DEF.pfxNsDcmi}modified>2020-10-17T10:00:00+01:00</${DEF.pfxNsDcmi}modified>
                    <${DEF.pfxNsDcmi}description>'FiCo-Data' satisfies 'Data Volume'</${DEF.pfxNsDcmi}description>
                    <${DEF.pfxNsMeta}aProperty rdf:type="o:Reason">
                        <value>see test-case 4711</value>
                    </${DEF.pfxNsMeta}aProperty>
                    <${DEF.pfxNsMeta}aSourceLink rdf:type="${DEF.pfxNsMeta}satisfies-toSource">
                        <idRef>d:MEl-50feddc00029b1a8016e2872e78ecadc</idRef>
                    </${DEF.pfxNsMeta}aSourceLink>
                    <${DEF.pfxNsMeta}aTargetLink rdf:type="${DEF.pfxNsMeta}satisfies-toTarget">
                        <idRef>d:Req-1a8016e2872e78ecadc50feddc00029b</idRef>
                    </${DEF.pfxNsMeta}aTargetLink>
                </${DEF.pfxNsMeta}aRelationship>
            `;

            const aRel = new ARelationship().setXML(xmlInput);

            // check the attribute values upon creation:
            if (!aRel.status().ok)
                console.error('status:', aRel.status());
            expect(aRel.status().ok).toBe(true);
            expect(aRel.modified).toBe('2020-10-17T10:00:00+01:00');
            expect(aRel.hasProperty?.length).toBe(1);
            expect(aRel.hasProperty[0].value).toContain('4711');
            expect(aRel.hasSourceLink?.length).toBe(1);
            expect(aRel.hasSourceLink[0].idRef).toBe('d:MEl-50feddc00029b1a8016e2872e78ecadc');
            expect(aRel.hasTargetLink?.length).toBe(1);
            expect(aRel.hasTargetLink[0].idRef).toBe('d:Req-1a8016e2872e78ecadc50feddc00029b');
        });
    });
});
