/*!
 * CASCaRA Graph (cas:) Definitions and Regular Expressions for global use
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * We appreciate any correction, comment or contribution as Github issue (https://github.com/GfSE/CASCaDE-Reference-Implementation/issues)
 */
/**
 * CASCaRA Graph (cas:) Definitions and Regular Expressions for global use
 * -----------------------------------------------------------------------
 * Authors: oskar.dungern@gfse.org
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 *
 */

/**
 * Interface for namespace hosted ontology definition
 */
export type TUri = string;  // a URI string, e.g. "https://product-information-graph.org/"
export interface INamespace {
    tag: string; // e.g. a namespace tag, e.g. "cas:"
    uri: TUri; // e.g. a namespace value, e.g. "https://product-information-graph.org/"
}
export interface IHostedOntology extends INamespace {
    description?: string;  // optional brief description
}

const PIG_DOMAIN = 'https://product-information-graph.org/';  // the schema server for the CASCaRA Graph and schemata
const CAS_DOMAIN = 'https://product-information-graph.org/semantic-infrastructure/2026-12-17/cas-jsonld/';
const CAS_VERSION = '2026-11-25';
const CAS_NS = 'cas:';
const DCMI_NS = 'dcterms:';

// In both pattern strings below, the following characters are not allowed in the local part of a term (after the colon):
// colon, whitespace, double quote, single quote, less than, greater than, ampersand.
// Reason: Avoid injection of event handlers or HTML tags in the local part of a term,
// which could lead to XSS vulnerabilities when rendering content in a web application.
//
// Pattern string (without anchors) for a term with namespace, e.g. 'cas:foo' — shared by RE.termWithNamespace and idPattern
const termWithNamespacePattern = '([a-zA-Z_][a-zA-Z0-9_-]*):([^:\\s"\'<>&]+)';
// Pattern string (without anchors) for a URI, e.g. 'https://example.org/foo' or 'ftp://example.org/foo' — shared by RE.uri and idPattern
const uriPattern = '(https?|s?ftp|ftps):\\/\\/[^\\s"\'<>&/$.?#][^\\s"\'<>&]*';

export const DEF = {
    /**
     * JSON Schema 'pattern' string for a TPigId (term with namespace, e.g. 'cas:foo', or a URI).
     * Built from the same pattern strings as RE.termWithNamespace, so both the runtime check
     * (PigItem.isValidIdString) and the JSON Schema validation (PigSchemaFactory) stay in sync.
     */
    idPattern: `^(?:${termWithNamespacePattern}|${uriPattern})$`,
    pigVersion: CAS_VERSION,
    defaultTime: 'T12:00:00',
    defaultTimezone: 'Z',
    casPath: CAS_DOMAIN,
    pigPath: PIG_DOMAIN,
    jsonldSchemaPath: PIG_DOMAIN + 'schema/' + CAS_VERSION + '/jsonld/',
    xslPath: 'assets/xslt/',
 //   prefixShape: `${CAS_NS.slice(0, -1)}Shapes_`,  // for shapes of remotely defined ontologies, such as dcterms: and schema:
    suffixShape: '_shape',  // for CASCaRA (and local) shapes
    // Default for local terms (names) without an explicit namespace
    defaultDataNamespace: 'd:',  // for data instances
    defaultOntologyNamespace: 'o:',  // for (application or project) ontology
 //   defaultDataURL: PIG_DOMAIN + 'default/data#',  // URL for data instances
 //   defaultOntologyURL: PIG_DOMAIN + 'default/ontology#',  // URL for (application or project) ontology
    minLengthId: 2,
    maxSizeXML: 6 * 1024 * 1024, // 6MB
    timeBetweenPages: 2000,
    pfxNsMeta: CAS_NS,
    pfxNsSemi: CAS_NS,
    pfxNsDcmi: DCMI_NS,
    /**
     * Foreign ontologies whose terms are accepted as type specialization references
     * and as instanceOf references unless requireLoadedTypes is set.
     * These ontologies need not be included in the export, but are listed in the RDF context or XML namespaces.
     * If an ontology is neither foreign nor hosted, it must be included in the export.
     * 
     * Each entry contains:
     * - tag: The namespace prefix with colon (e.g., 'dcterms:') - matches INamespace format
     * - uri: The base URI of the ontology
     * - description: Brief description of the ontology
     */
    foreignOntology: [
        {
            tag: DCMI_NS,
            uri: 'http://purl.org/dc/terms/',
            description: 'Dublin Core Metadata Terms'
        },
        {
            tag: 'skos:',
            uri: 'http://www.w3.org/2004/02/skos/core#',
            description: 'Simple Knowledge Organization System'
        },
        {
            tag: 'schema:',
            uri: 'http://schema.org/',
            description: 'Schema.org vocabulary'
        },
        {
            tag: 'foaf:',
            uri: 'http://xmlns.com/foaf/0.1/',
            description: 'Friend of a Friend'
        },
        {
            tag: 'dcat:',
            uri: 'http://www.w3.org/ns/dcat#',
            description: 'Data Catalog Vocabulary'
        },
        {
            tag: 'prov:',
            uri: 'http://www.w3.org/ns/prov#',
            description: 'Provenance Ontology'
        },
        {
            tag: 'oslc_rm:',
            uri: 'http://open-services.net/ns/rm#',
            description: 'OSLC Requirement Management'
        },
        {
            tag: 'oslc_cm:',
            uri: 'http://open-services.net/ns/cm#',
            description: 'OSLC Configuration Management'
        }
    ] as IHostedOntology[],
    /**
     * List of ontologies that are hosted on public servers and available for resolution.
     * These ontologies don't need to be included in the export unless option addHostedOntologies is true.
     * If an ontology is neither foreign nor hosted, it must be included in the export.
     * 
     * Each entry contains:
     * - tag: The namespace prefix with colon (e.g., 'dcterms:') - matches INamespace format
     * - uri: The base URI of the ontology
     * - description: Brief description of the ontology
     */
    hostedOntology: [] as IHostedOntology[]
    /*
    // Example entries:
    // [
    //     {
    //         tag: DEF.pfxNsMeta,
    //         uri: DEF.pigPath,
    //         description: 'CASCaRA Semantic Infrastructure'
    //     },
    //     {
    //         tag: 'owl:',
    //         uri: 'http://www.w3.org/2002/07/owl#',
    //         description: 'Web Ontology Language'
    //     },
    //     {
    //         tag: 'rdf:',
    //         uri: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    //         description: 'Resource Description Framework'
    //     },
    //     {
    //         tag: 'rdfs:',
    //         uri: 'http://www.w3.org/2000/01/rdf-schema#',
    //         description: 'RDF Schema'
    //     },
    //     {
    //         tag: 'sh:',
    //         uri: 'http://www.w3.org/ns/shacl#',
    //         description: 'Shapes Constraint Language'
    //     },
    //     {
    //         tag: 'xs:',
    //         uri: 'http://www.w3.org/2001/XMLSchema#',
    //         description: 'XML Schema Datatypes'
    //     }
    // ]
    */
};

export const RE = {
//    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    mailto: /^mailto:[^\s"'<>&]+@[^\s"'<>&]+$/i,
    uri: new RegExp(`^${uriPattern}$`, 'i'),
    // URI: /(^|\s|>)((https?:\/\/|www\.)([^\s\/.$?#=]+\.)*([^\s\/.$?#=]+\.[\w]{2,4})((?:\/[^\s#?\/]*?){0,9})(\?[^\s#?]+?)?(#[^\s#]*?)?)(\s|,|:|<|\.\s|\.?$)/gm;
    //             $1: Begins with start of text or space or tag end
    //                     $2: complete link
    //                      $3: "http(s)://" or "www."
    //                                         $4: 0..n subdomains
    //                                                           $5: domain.tld
    //                                                                                     $6: 0..9 subdirectories with or without trailing '/'
    //                                                                                                            $7: 0..1 query string
    //                                                                                                                          $8: 0..1 fragment=page anchor (hash)
    //                                                                                                                                       $9: ends with certain characters or eol
    Namespace: /^([\w-]+):([\w.-]*)$/, // only ':' as separator
    termWithNamespace: new RegExp(`^${termWithNamespacePattern}$`),
    isoDateTime: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(Z|[+-]\d{2}(:\d{2})?)?$/,
    hasTimezone: /(Z|[+-]\d{2}(:\d{2})?)$/,
    contentInQuotes: /"(\S[^"]+?\S)"|'(\S[^']+?\S)'/i,  // empty space in the middle allowed, but not as first and last character
    contentInRoundBrackets: /^\(([\S\s]+?)\)$/i,  // empty spaces allowed
    contentInSquareBrackets: /^\[([\S\s]+?)\]$/i,  // empty spaces allowed
    // HTML detection: paired tags <tag>...</tag> or self-closing tags <tag />
    hasHTML: /<[a-zA-Z][^>]*>.*?<\/[a-zA-Z][^>]*>|<[a-zA-Z][^>]*\/>/s,
    // tagSingleObject: /<object\s(?:([^>]*?)\s?data="(.+?)"([^>]*?))(?:\/>|>(.*?)<\/object>)/gi,  // use: result.replace(RE.tagSingleObject, (match, before, ref, after, content) => {}
    tagSingleObject: /<object\b([^>]*?)\bdata\s*=\s*["']([^"']+)["']([^>]*?)(?:\/>|>([\s\S]*?)<\/object>)/gi,  // use: result.replace(RE.tagSingleObject, (match, before, ref, after, content) => {}
    tagImg: /<img\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*?)\/?>/gi,  // use as above
    // Markdown link/image: [label](link) or ![label](link); link may optionally be followed by a quoted title, e.g. [label](link "title")
    markdownLink: /!?\[[^\]]*\]\(\s*([^\s)]+)(?:\s+"[^"]*")?\s*\)/g
}
