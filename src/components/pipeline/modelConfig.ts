// ─── Model config types ────────────────────────────────────────────────────────

export type ModelOption = { label: string; backendKey: string; description: string };

export type ParamDef = {
  key: string;
  label: string;
  type: 'slider' | 'select' | 'toggle';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: ModelOption[];
  default: number | string | boolean;
};

export type ModelCategoryConfig = {
  id: 'supervised' | 'statistical' | 'unsupervised' | 'self_supervised';
  label: string;
  description: string;
  color: 'cyan' | 'blue' | 'violet' | 'emerald';
  models: ModelOption[];
  params: ParamDef[];
};

// ─── Model category definitions ────────────────────────────────────────────────

export const MODEL_CATEGORIES: ModelCategoryConfig[] = [
  {
    id: 'supervised', label: 'Supervised', color: 'cyan',
    description: 'Predict clinical/phenotype labels using labelled samples.',
    models: [
      { label: 'Random Forest',        backendKey: 'random_forest',       description: 'Ensemble of decision trees; robust, handles high-dim data well.' },
      { label: 'Logistic Regression',  backendKey: 'logistic_regression', description: 'Linear classifier; interpretable coefficients per taxon.' },
      { label: 'SVM (RBF kernel)',     backendKey: 'svm',                 description: 'Maximum-margin classifier; effective in high dimensions.' },
      { label: 'Neural Network (MLP)', backendKey: 'neural_network',      description: 'Multi-layer perceptron; captures non-linear taxon interactions.' },
    ],
    params: [
      { key: 'supervised_model', label: 'Algorithm', type: 'select',
        options: [
          { label: 'Random Forest',        backendKey: 'random_forest',       description: '' },
          { label: 'Logistic Regression',  backendKey: 'logistic_regression', description: '' },
          { label: 'SVM (RBF kernel)',     backendKey: 'svm',                 description: '' },
          { label: 'Neural Network (MLP)', backendKey: 'neural_network',      description: '' },
        ],
        default: 'random_forest' },
      { key: 'n_estimators',     label: 'Trees (Random Forest)', type: 'slider', min: 50,  max: 500, step: 50, default: 200 },
      { key: 'c_regularization', label: 'Regularization C',      type: 'slider', min: 1,   max: 50,  step: 1,  default: 10 },
      { key: 'class_weight',     label: 'Balance class weights',  type: 'toggle', default: true },
    ],
  },
  {
    id: 'unsupervised', label: 'Unsupervised', color: 'blue',
    description: 'Discover sample clusters and patterns without labels.',
    models: [
      { label: 'K-Means',      backendKey: 'kmeans',       description: 'Partitions samples into k clusters by centroid distance.' },
      { label: 'DBSCAN',       backendKey: 'dbscan',       description: 'Density-based clustering; finds arbitrary shapes and outliers.' },
      { label: 'Hierarchical', backendKey: 'hierarchical', description: 'Agglomerative clustering; produces interpretable dendrograms.' },
      { label: 'PCA',          backendKey: 'pca',          description: 'Linear reduction; identifies major axes of microbiome variance.' },
      { label: 'UMAP',         backendKey: 'umap',         description: 'Non-linear embedding; preserves local neighbourhood structure.' },
      { label: 'Autoencoder',  backendKey: 'autoencoder',  description: 'Deep bottleneck; learns compressed latent representations.' },
    ],
    params: [
      { key: 'unsupervised_model', label: 'Algorithm', type: 'select',
        options: [
          { label: 'K-Means',      backendKey: 'kmeans',       description: '' },
          { label: 'DBSCAN',       backendKey: 'dbscan',       description: '' },
          { label: 'Hierarchical', backendKey: 'hierarchical', description: '' },
          { label: 'PCA',          backendKey: 'pca',          description: '' },
          { label: 'UMAP',         backendKey: 'umap',         description: '' },
          { label: 'Autoencoder',  backendKey: 'autoencoder',  description: '' },
        ],
        default: 'kmeans' },
      { key: 'n_clusters',   label: 'Number of clusters (k)',      type: 'slider', min: 2, max: 15, step: 1,  default: 5 },
      { key: 'n_components', label: 'PCA / embedding components',  type: 'slider', min: 2, max: 20, step: 1,  default: 10 },
    ],
  },
  {
    id: 'statistical', label: 'Statistical', color: 'violet',
    description: 'Differential abundance and diversity significance testing.',
    models: [
      { label: 'ANCOM-BC2',       backendKey: 'ancom_bc2',       description: 'Differential abundance with bias correction; controls FDR.' },
      { label: 'Alpha Diversity',  backendKey: 'alpha_diversity', description: 'Per-sample Shannon entropy and richness metrics.' },
      { label: 'Beta Diversity',   backendKey: 'beta_diversity',  description: 'Between-sample Bray-Curtis dissimilarity matrix.' },
      { label: 'SPIEC-EASI',      backendKey: 'spiec_easi',      description: 'Sparse co-occurrence network via regularised precision matrix.' },
    ],
    params: [
      { key: 'statistical_method', label: 'Analysis Type', type: 'select',
        options: [
          { label: 'ANCOM-BC2',       backendKey: 'ancom_bc2',       description: '' },
          { label: 'Alpha Diversity',  backendKey: 'alpha_diversity', description: '' },
          { label: 'Beta Diversity',   backendKey: 'beta_diversity',  description: '' },
          { label: 'SPIEC-EASI',       backendKey: 'spiec_easi',      description: '' },
        ],
        default: 'ancom_bc2' },
      { key: 'alpha_level', label: 'Significance level α', type: 'slider', min: 1, max: 10, step: 1, unit: '%', default: 5 },
    ],
  },
  {
    id: 'self_supervised', label: 'Self-Supervised', color: 'emerald',
    description: 'Learn representations from unlabelled data via contrastive learning.',
    models: [
      { label: 'SimCLR', backendKey: 'simclr', description: 'Contrastive learning via augmentation pairs; adapts visual SSL to microbiome OTU tables.' },
      { label: 'BYOL',   backendKey: 'byol',   description: 'Bootstrap your own latent; no negative pairs needed.' },
      { label: 'MAE',    backendKey: 'mae',    description: 'Masked autoencoder; reconstructs randomly masked OTU features.' },
      { label: 'TS2Vec', backendKey: 'ts2vec', description: 'Hierarchical contrastive learning; captures long-term temporal dependencies without labels.' },
      { label: 'CPC',    backendKey: 'cpc',    description: 'Contrastive predictive coding; predicts future latent states from past context.' },
      { label: 'TS-TCC', backendKey: 'tstcc',  description: 'Temporal & Contextual Contrasting; learns robust, separable features via strong/weak augmentation.' },
      { label: 'CDCC',   backendKey: 'cdcc',   description: 'Cross-Domain Contrastive Coding; integrates time + frequency domains for noise-robust representations.' },
    ],
    params: [
      { key: 'ssl_model', label: 'Architecture', type: 'select',
        options: [
          { label: 'SimCLR', backendKey: 'simclr', description: 'Adapts visual contrastive learning to microbiome data.' },
          { label: 'BYOL',   backendKey: 'byol',   description: 'Bootstrap Your Own Latent — no negative pairs. Works well on small cohorts.' },
          { label: 'MAE',    backendKey: 'mae',    description: 'Masked Autoencoder — BERT-style reconstruction of masked OTU features.' },
          { label: 'TS2Vec', backendKey: 'ts2vec', description: 'Hierarchical contrastive learning — superior for sequential microbiome data (2022).' },
          { label: 'CPC',    backendKey: 'cpc',    description: 'Contrastive Predictive Coding — predicts future latent states; for longitudinal data.' },
          { label: 'TS-TCC', backendKey: 'tstcc',  description: 'Temporal & Contextual Contrasting — dual strong/weak augmentation branches (2021).' },
          { label: 'CDCC',   backendKey: 'cdcc',   description: 'Cross-Domain Contrastive Coding — frequency-domain for noise-robust time-series (2024).' },
        ],
        default: 'simclr' },
      { key: 'pretrain_epochs', label: 'Pretrain Epochs',  type: 'slider', min: 10, max: 200, step: 10, default: 50 },
      { key: 'latent_dim',      label: 'Latent Dimension', type: 'slider', min: 16, max: 256, step: 16, default: 64 },
      { key: 'temperature',     label: 'Contrastive Temperature (×100)', type: 'slider', min: 5, max: 100, step: 5, default: 50 },
    ],
  },
];
