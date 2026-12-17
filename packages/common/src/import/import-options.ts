import type { IAsset } from '../../../vue/src/stores/asset-cache';

/** Options used by a caller that stages an entire import before validation. */
export interface ImportOptions {
    deferConstraintChecks?: boolean;
    stageAssets?: (assets: IAsset[]) => void;
}
