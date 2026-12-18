/*!
 * Synchronize XSLT stylesheet CAS namespace declarations
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 * We appreciate any correction, comment or contribution as Github issue (https://github.com/GfSE/CASCaDE-Reference-Implementation/issues)
 */
/**
 * Helpers for the XSLT compilation script. Update only the xmlns:cas declaration
 * on the xsl:stylesheet opening tag, leaving other declarations and formatting intact.
 * Stylesheets without that declaration are left unchanged.
 */
const fs = require('fs');

function updateCasNamespace(source, casPath) {
    if (typeof casPath !== 'string' || !casPath) throw new Error('DEF.casPath must be a non-empty string');
    // Skip comments and processing instructions when locating the opening tag.
    const tagPattern = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<xsl:stylesheet\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/g;
    const tag = Array.from(source.matchAll(tagPattern)).find(match => match[0].startsWith('<xsl:stylesheet'));
    if (!tag) throw new Error('No xsl:stylesheet opening tag found');
    const namespacePattern = /(\sxmlns:cas\s*=\s*)(["'])(.*?)\2/s;
    if (!namespacePattern.test(tag[0])) return source;
    const escaped = casPath.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const updatedTag = tag[0].replace(namespacePattern, (_match, prefix, quote) => `${prefix}${quote}${escaped}${quote}`);
    return source.slice(0, tag.index) + updatedTag + source.slice(tag.index + tag[0].length);
}

function syncCasNamespace(file, casPath) {
    const source = fs.readFileSync(file, 'utf8');
    const updated = updateCasNamespace(source, casPath);
    // Avoid rewriting unchanged source files.
    if (updated !== source) fs.writeFileSync(file, updated, 'utf8');
}

module.exports = { updateCasNamespace, syncCasNamespace };
