import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router';
import PageHome from '@/components/PageHome.vue';
import PageDashboards from '@/components/PageDashboards.vue';
import PageInterfaces from '@/components/PageInterfaces.vue';
import PageDocument from '@/components/PageDocument.vue';
import PageOntology from '@/components/PageOntology.vue';
import PageGraph from '@/components/PageGraph.vue';
import PageReleaseNotes from '@/components/PageReleaseNotes.vue';
import PageCredits from '@/components/PageCredits.vue';

const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    name: 'Home',
    component: PageHome,
  },
  {
    path: '/dashboards',
    name: 'Dashboards',
    component: PageDashboards,
  },
  {
    path: '/interfaces',
    name: 'Interfaces',
    component: PageInterfaces,
  },
  {
    path: '/document',
    name: 'Document',
    component: PageDocument,
  },
  {
    path: '/ontology',
    name: 'Ontology',
    component: PageOntology,
  },
  {
    path: '/graph',
    name: 'Graph',
    component: PageGraph,
  },
  {
    path: '/release-notes',
    name: 'Release Notes',
    component: PageReleaseNotes,
  },
  {
    path: '/credits',
    name: 'Credits',
    component: PageCredits,
  }
];

/* Trial to set the current (subdirectory) path as base - doesn't work with vue3
const base = window.location.pathname.replace(/\/[^/]*$/, '/');
const router = createRouter({
    history: createWebHistory(base),
    routes,
});*/
const router = createRouter({
  history: createWebHistory(), // Use HTML5 History mode for cleaner URLs
  routes,
});

export default router;
