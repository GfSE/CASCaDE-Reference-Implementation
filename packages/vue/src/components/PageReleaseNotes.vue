<template>
    <v-container class="release-notes">
        <h1>Release Notes</h1>

        <section>
            <h2>v0.4.0</h2>
            <ul>
                <li>Added loading of prerequisite packages through <code>cas:import</code> resp. <code>owl:imports</code>.</li>
                <li>Added staged package imports, so packages are checked for consistency before changes are applied.</li>
                <li>Expanded package consistency checks, including references, specialization, property values and occurrences.</li>
                <li>Improved RAS 3.0 import and updated the CASCaRA Semantic Infrastructure.</li>
                <li>Included package import URLs in JSON-LD, XML and Turtle exports.</li>
                <li>Reworked Turtle export so each exported package is represented by one ontology with its metadata, properties and links.</li>
                <li>Added an option to include hosted ontologies in exports; which are excluded by default.</li>
                <li>Added an action to delete the loaded graph and its assets from browser storage.</li>
                <li>Show entity icons on the Ontology page.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.9</h2>
            <ul>
                <li>Reworked JSON-LD schemata and import/export for compatibility with JSON-LD processors.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.8</h2>
            <ul>
                <li>Added a transformation for RAS 3.0 and improved Turtle export.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.7</h2>
            <ul>
                <li>Added a Graph page to explore an item's neighborhood, including relationships, types and specializations.</li>
                <li>Added a Credits page.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.6</h2>
            <ul>
                <li>Improved Turtle export to include property restrictions.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.5</h2>
            <ul>
                <li>Made ontology references clickable for navigation to the referenced item.</li>
                <li>Added RDF lists to Turtle export and support for multiple property values in XML import.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.4</h2>
            <ul>
                <li>Moved the browser build from Webpack to Vite and added real-browser tests with Playwright.</li>
                <li>Extended the API design with XPath queries and XHTML output.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.3</h2>
            <ul>
                <li>Reorganized the code into common, Vue and server npm workspaces.</li>
                <li>Updated the API design and deployment configuration.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.2</h2>
            <ul>
                <li>Added import of zipped files and improved Neo4j import.</li>
                <li>Refined selection and HTML rendering in the outline views.</li>
            </ul>
        </section>

        <section>
            <h2>v0.3.1</h2>
            <ul>
                <li>Added an Ontology page for browsing CASCaRA types and improved document and ontology outlines.</li>
                <li>Improved multilingual text handling, XML export and Neo4j import.</li>
                <li>Added browser-address commands for updating or replacing data.</li>
            </ul>
        </section>
    </v-container>
</template>

<style scoped>
    .release-notes {
        max-width: 900px;
        min-height: 100%;
        padding: 2rem;
        background-color: #fff;
        text-align: left;
    }

    h2 {
        margin-top: 1.5rem;
        margin-bottom: 0.5rem;
        font-size: 1.15rem;
    }

    p {
        margin-top: 0.75rem;
    }

    ul {
        padding-left: 1.5rem;
    }

    li {
        margin-bottom: 0.5rem;
    }
</style>
