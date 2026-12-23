/**
 * @module data/examples
 * Built-in, self-contained example datasets (3-set pan-cancer DEGs and 5-set immune signatures)
 * bundled locally so first-time users and offline tutorials work without network access.
 */

import type { GeneIdentifierType, GeneSetInput, PaletteId, VizMode } from '../types';
import { SET_LETTERS, getPaletteColor } from '../utils/palettes';

export interface ExampleDataset {
  id: string;
  identifierType?: GeneIdentifierType;
  label: string;
  description: string;
  title: string;
  recommendedViz: VizMode;
  universeSize: number;
  backgroundList?: string;
  provenance?: { accessions: string[]; rule: string };
  sets: Array<{ name: string; genes: string[] }>;
}

export const EXAMPLE_DATASETS: ExampleDataset[] = [
  {
    id: 'cancer-deg-3set',
    label: '3-Set Cancer DEG Comparison',
    description: 'Differentially expressed genes across Breast, Lung, and Colorectal tumor cohorts (classic 3-set Venn showcase).',
    title: 'Pan-Cancer Differentially Expressed Genes',
    recommendedViz: 'venn',
    universeSize: 20000,
    sets: [
      {
        name: 'Breast_Tumor_DEGs',
        genes: [
          // Core pan-cancer overlap (all 3)
          'TP53', 'MYC', 'CDKN2A', 'MKI67', 'TOP2A', 'AURKA', 'BIRC5', 'CCNB1', 'CDK1', 'UBE2C',
          'VEGFA', 'MMP9', 'SPP1', 'COL1A1', 'FN1', 'EZH2', 'FOXM1', 'RRM2', 'TYMS', 'PCNA',
          // Shared Breast + Lung
          'EGFR', 'ERBB2', 'PIK3CA', 'PTEN', 'RB1', 'CCND1', 'CDK4', 'MDM2', 'SOX2', 'KRT19',
          'EPCAM', 'S100A9', 'PLK1', 'CENPF',
          // Shared Breast + Colon
          'BRCA1', 'BRCA2', 'PALB2', 'CHEK2', 'ATM', 'RAD51', 'BCL2', 'IGF1R', 'MMP11', 'POSTN',
          // Breast-specific
          'ESR1', 'PGR', 'GATA3', 'FOXA1', 'XBP1', 'TFF1', 'SCGB2A2', 'MUCL1', 'PIP', 'CPB1',
          'KRT14', 'KRT5', 'FGFR1', 'ZNF703', 'MAP3K1', 'CBFB', 'TBX3', 'RUNX1', 'CDH1', 'MUC1',
          'CLDN4', 'AGR2', 'SFRP1', 'PROM1', 'ANXA1', 'NAT1', 'SLC39A6', 'CA12',
        ],
      },
      {
        name: 'Lung_Tumor_DEGs',
        genes: [
          // Core pan-cancer overlap
          'TP53', 'MYC', 'CDKN2A', 'MKI67', 'TOP2A', 'AURKA', 'BIRC5', 'CCNB1', 'CDK1', 'UBE2C',
          'VEGFA', 'MMP9', 'SPP1', 'COL1A1', 'FN1', 'EZH2', 'FOXM1', 'RRM2', 'TYMS', 'PCNA',
          // Shared Breast + Lung
          'EGFR', 'ERBB2', 'PIK3CA', 'PTEN', 'RB1', 'CCND1', 'CDK4', 'MDM2', 'SOX2', 'KRT19',
          'EPCAM', 'S100A9', 'PLK1', 'CENPF',
          // Shared Lung + Colon
          'KRAS', 'BRAF', 'NRAS', 'MET', 'STK11', 'KEAP1', 'SMAD4', 'TGFBR2', 'CEACAM5', 'CEACAM6',
          'MUC5AC', 'TIMP1', 'CXCL8', 'IL6', 'LCN2', 'S100P',
          // Lung-specific
          'NKX2-1', 'SFTPB', 'SFTPC', 'SFTPA1', 'NAPSA', 'SCGB1A1', 'AGER', 'ALK', 'ROS1', 'RET',
          'NFE2L2', 'TP63', 'KRT6A', 'DSG3', 'PTHLH', 'CALCA', 'CHGA', 'SYP', 'INSM1', 'ASCL1',
          'DLL3', 'SLC34A2', 'CAV1', 'CLDN18',
        ],
      },
      {
        name: 'Colon_Tumor_DEGs',
        genes: [
          // Core pan-cancer overlap
          'TP53', 'MYC', 'CDKN2A', 'MKI67', 'TOP2A', 'AURKA', 'BIRC5', 'CCNB1', 'CDK1', 'UBE2C',
          'VEGFA', 'MMP9', 'SPP1', 'COL1A1', 'FN1', 'EZH2', 'FOXM1', 'RRM2', 'TYMS', 'PCNA',
          // Shared Breast + Colon
          'BRCA1', 'BRCA2', 'PALB2', 'CHEK2', 'ATM', 'RAD51', 'BCL2', 'IGF1R', 'MMP11', 'POSTN',
          // Shared Lung + Colon
          'KRAS', 'BRAF', 'NRAS', 'MET', 'STK11', 'KEAP1', 'SMAD4', 'TGFBR2', 'CEACAM5', 'CEACAM6',
          'MUC5AC', 'TIMP1', 'CXCL8', 'IL6', 'LCN2', 'S100P',
          // Colon-specific
          'APC', 'CTNNB1', 'AXIN2', 'LGR5', 'ASCL2', 'CDX2', 'CDH17', 'MUC2', 'REG4', 'OLFM4',
          'CLDN1', 'CLDN2', 'MMP7', 'MSH2', 'MLH1', 'MSH6', 'PMS2', 'FBXW7', 'TCF7L2', 'RNF43',
          'ZNRF3', 'SOX9', 'EPHB2', 'EPHB3', 'NOTUM', 'KRT20', 'FABP1', 'GUCA2A', 'CA1',
        ],
      },
    ],
  },
  {
    id: 'immune-signaling-5set',
    label: '5-Set Immune & Signaling Comparison',
    description: 'Five transcriptional immune signatures showcasing UpSet plots, clustered heatmaps, and multi-set exact statistics.',
    title: 'Cytokine & Immune Activation Signatures (5 Cohorts)',
    recommendedViz: 'upset',
    universeSize: 20000,
    sets: [
      {
        name: 'IFN_Gamma_Response',
        genes: [
          'STAT1', 'IRF1', 'CXCL9', 'CXCL10', 'CXCL11', 'IDO1', 'GBP1', 'GBP2', 'GBP4', 'GBP5',
          'HLA-A', 'HLA-B', 'HLA-C', 'HLA-DRA', 'HLA-DRB1', 'B2M', 'TAP1', 'TAP2', 'PSMB8', 'PSMB9',
          'SOCS1', 'SOCS3', 'ISG15', 'MX1', 'OAS1', 'IFIT1', 'IFIT2', 'IFIT3', 'CCL5', 'CD274',
          'PDCD1LG2', 'CIITA', 'NFKBIA', 'TNFAIP3', 'IL1B', 'TNF', 'ICAM1', 'VCAM1', 'CD86', 'CD80',
          'IRF7', 'IRF8', 'JAK2', 'STAT3', 'WARS1', 'APOL6', 'NLRC5', 'TRIM21',
        ],
      },
      {
        name: 'TNF_NFkB_Signaling',
        genes: [
          'TNF', 'NFKB1', 'NFKB2', 'RELA', 'RELB', 'NFKBIA', 'NFKBIE', 'TNFAIP3', 'TNFAIP2', 'BIRC3',
          'TRAF1', 'TRAF2', 'ICAM1', 'VCAM1', 'SELE', 'CCL2', 'CCL4', 'CCL5', 'CCL20', 'CXCL1',
          'CXCL2', 'CXCL3', 'CXCL8', 'CXCL10', 'IL1A', 'IL1B', 'IL6', 'PTGS2', 'SOD2', 'BCL2A1',
          'GADD45B', 'JUNB', 'FOS', 'JUN', 'EGR1', 'IER3', 'ZFP36', 'DUSP1', 'IRF1', 'STAT1',
          'SOCS3', 'CD80', 'CD83', 'CD86', 'MAP3K8', 'PLAU', 'MMP9', 'VEGFA',
        ],
      },
      {
        name: 'IL6_JAK_STAT3',
        genes: [
          'IL6', 'IL6R', 'IL6ST', 'JAK1', 'JAK2', 'STAT3', 'STAT1', 'SOCS1', 'SOCS3', 'PIM1',
          'BCL3', 'MYC', 'CCND1', 'MCL1', 'VEGFA', 'MMP9', 'TIMP1', 'CRP', 'SAA1', 'HP',
          'CXCL1', 'CXCL8', 'CXCL9', 'CXCL10', 'CCL2', 'IL1B', 'TNF', 'NFKBIA', 'TNFAIP3', 'IRF1',
          'ICAM1', 'CD274', 'CSF1', 'CSF2', 'CSF3', 'OSM', 'LIF', 'CEBPB', 'CEBPD', 'JUNB',
          'FOS', 'GADD45B', 'HIF1A', 'SERPINA3', 'TNFRSF1A', 'IL10',
        ],
      },
      {
        name: 'TCR_Activation',
        genes: [
          'CD3D', 'CD3E', 'CD3G', 'CD247', 'LCK', 'ZAP70', 'LAT', 'LCP2', 'PLCG1', 'VAV1',
          'ITK', 'CD28', 'ICOS', 'CTLA4', 'PDCD1', 'LAG3', 'TIGIT', 'IL2', 'IL2RA', 'IFNG',
          'TNF', 'GZMB', 'PRF1', 'FASLG', 'CD69', 'CD40LG', 'TNFRSF4', 'TNFRSF9', 'NFATC1', 'NFATC2',
          'FOS', 'JUN', 'JUNB', 'EGR1', 'NFKB1', 'RELA', 'NFKBIA', 'TNFAIP3', 'STAT1', 'IRF1',
          'CCL5', 'CXCL10', 'HLA-A', 'HLA-B', 'B2M', 'TBX21', 'EOMES', 'IL6',
        ],
      },
      {
        name: 'Macrophage_M1',
        genes: [
          'CD68', 'CD80', 'CD86', 'CD14', 'FCGR1A', 'FCGR3A', 'NOS2', 'IL1B', 'IL6', 'IL12A',
          'IL12B', 'IL23A', 'TNF', 'CXCL9', 'CXCL10', 'CXCL11', 'CCL2', 'CCL3', 'CCL4', 'CCL5',
          'STAT1', 'IRF1', 'IRF5', 'IRF8', 'SOCS1', 'SOCS3', 'HLA-DRA', 'HLA-DRB1', 'HLA-A', 'HLA-B',
          'B2M', 'GBP1', 'GBP5', 'IDO1', 'NFKB1', 'NFKBIA', 'TNFAIP3', 'ICAM1', 'PTGS2', 'SOD2',
          'TLR2', 'TLR4', 'MYD88', 'NLRP3', 'CASP1', 'MMP9', 'VEGFA', 'CD274',
        ],
      },
    ],
  },
];

/**
 * Convert a built-in example dataset into editable `GeneSetInput` cards using the active palette.
 */
export function buildGeneSetInputsFromExample(
  example: ExampleDataset,
  paletteId: PaletteId = 'okabe-ito'
): GeneSetInput[] {
  return example.sets.map((s, idx) => ({
    id: `set-${idx + 1}`,
    letter: SET_LETTERS[idx] ?? `S${idx + 1}`,
    name: s.name,
    color: getPaletteColor(paletteId, idx),
    rawText: s.genes.join('\n'),
    uploadedText: '',
  }));
}
