const { test } = require('node:test');
const assert = require('node:assert/strict');
const { updateCasNamespace } = require('./update-xslt-namespace');

test('updates only the stylesheet namespace while preserving formatting and nested declarations', () => {
    const source = `<?xml version="1.0"?>\r\n<!-- <xsl:stylesheet xmlns:cas="comment"> -->\r\n<xsl:stylesheet\r\n version='2.0' xmlns:cas = 'old' xmlns:xsl="http://www.w3.org/1999/XSL/Transform">\r\n<item xmlns:cas="nested"/>\r\n</xsl:stylesheet>`;
    const expected = source.replace("xmlns:cas = 'old'", "xmlns:cas = 'https://example.org/cas/'");
    assert.equal(updateCasNamespace(source, 'https://example.org/cas/'), expected);
    assert.equal(updateCasNamespace(expected, 'https://example.org/cas/'), expected);
});

test('escapes the namespace URI in XML attribute values', () => {
    const source = '<xsl:stylesheet xmlns:cas="old"></xsl:stylesheet>';
    assert.equal(updateCasNamespace(source, 'https://example.org/?a=1&b=2'), '<xsl:stylesheet xmlns:cas="https://example.org/?a=1&amp;b=2"></xsl:stylesheet>');
});

test('leaves stylesheets without a cas namespace unchanged', () => {
    const source = '<xsl:stylesheet version="3.0"></xsl:stylesheet>';
    assert.equal(updateCasNamespace(source, 'https://example.org/cas/'), source);
});

test('rejects missing stylesheet tags and invalid namespace values', () => {
    assert.throws(() => updateCasNamespace('<!-- <xsl:stylesheet xmlns:cas="old"> -->', 'https://example.org/cas/'), /No xsl:stylesheet/);
    assert.throws(() => updateCasNamespace('<xsl:stylesheet/>', ''), /DEF\.casPath/);
});
