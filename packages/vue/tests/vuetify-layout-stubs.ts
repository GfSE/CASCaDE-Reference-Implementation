// Shallow-mounted pages do not run main.ts, so Vuetify components are not registered.
// Explicit stubs avoid unresolved-component warnings; passthrough stubs render default
// slots so nested outlines remain testable. Boolean stubs suffice where slots are unused.
// These stubs do not reproduce Vuetify behavior; use real components for interaction tests.
const passthrough = { template: '<div><slot /></div>' };

export const vuetifyLayoutStubs = {
    VContainer: passthrough,
    VRow: passthrough,
    VCol: passthrough,
    VCard: passthrough,
    VCardTitle: passthrough,
    VCardText: passthrough,
    VDivider: true,
    VList: passthrough,
    VTooltip: passthrough,
    VSpacer: true,
    VSwitch: true,
    VBtn: passthrough,
    VBtnToggle: passthrough,
    VAlert: passthrough,
    VProgressLinear: true
};
