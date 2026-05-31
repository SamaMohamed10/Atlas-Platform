// ─── Model config types ────────────────────────────────────────────────────────

export type ModelOption = {
  label: string;
  backendKey: string;
  description: string;
  longDescription: string;
  whenToUse: string;
  outputMetrics: string[];
  papers?: string;
};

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
  description?: string;
  /** If set, this param is only shown when the selected model's backendKey is in this array */
  showForModels?: string[];
};

export type ModelCategoryConfig = {
  id: 'supervised' | 'statistical' | 'unsupervised' | 'self_supervised';
  label: string;
  description: string;
  longDescription: string;
  color: 'cyan' | 'blue' | 'violet' | 'emerald';
  models: ModelOption[];
  params: ParamDef[];
};

// ─── Model category definitions ────────────────────────────────────────────────

export const MODEL_CATEGORIES: ModelCategoryConfig[] = [
  {
    id: 'supervised', label: 'Supervised', color: 'cyan',
    description: 'Predict clinical/phenotype labels using labelled samples.',
    longDescription: 'Supervised learning trains a model on labelled microbiome data (e.g. disease vs healthy) to classify new samples. Requires a target column in your metadata (e.g. IR_IS_classification, Disease, Group). Internally uses cross-validation to estimate performance.',
    models: [
      {
        label: 'Random Forest',
        backendKey: 'random_forest',
        description: 'Ensemble of decision trees; robust to high-dimensional data.',
        longDescription: 'Random Forest builds hundreds of decision trees on bootstrapped data subsets and averages their predictions. Each tree uses a random subset of features (OTUs), which makes the model robust to noise and correlated taxa. It also provides feature importances, revealing which microbiome species drive the classification.',
        whenToUse: 'Best for most microbiome classification tasks: disease prediction, host-phenotype association. Works well even without feature selection pre-processing.',
        outputMetrics: ['Accuracy', 'F1 Score', 'ROC-AUC', 'Per-class metrics'],
        papers: 'Breiman (2001) — Machine Learning',
      },
      {
        label: 'Logistic Regression',
        backendKey: 'logistic_regression',
        description: 'Linear classifier; interpretable coefficients per taxon.',
        longDescription: 'Logistic Regression fits a linear decision boundary in the feature space. After CLR transformation, the coefficients are directly interpretable as log-odds per taxon. L2 regularization (C parameter) prevents overfitting in high-dimensional OTU data.',
        whenToUse: 'When interpretability is critical: which specific taxa drive the classification. Recommended after CLR normalization. Use small C for sparse, high-dimensional microbiome tables.',
        outputMetrics: ['Accuracy', 'F1 Score', 'ROC-AUC', 'Per-taxon coefficients'],
        papers: 'Works best with CLR-normalized compositional data',
      },
      {
        label: 'SVM (RBF kernel)',
        backendKey: 'svm',
        description: 'Maximum-margin classifier; effective in high dimensions.',
        longDescription: 'Support Vector Machine finds the maximum-margin hyperplane separating classes. The RBF (Gaussian) kernel maps OTU data to an infinite-dimensional space where linear separation is possible. Effective when sample counts are low relative to feature counts — a common microbiome challenge.',
        whenToUse: 'Small cohorts (< 200 samples) with high-dimensional OTU tables. Combine with PCA or CLR preprocessing to reduce noise before fitting.',
        outputMetrics: ['Accuracy', 'F1 Score', 'ROC-AUC'],
        papers: 'Cortes & Vapnik (1995)',
      },
      {
        label: 'Neural Network (MLP)',
        backendKey: 'neural_network',
        description: 'Multi-layer perceptron; captures non-linear taxon interactions.',
        longDescription: 'A fully connected neural network that learns non-linear interactions between taxa. Can capture complex co-abundance patterns that linear models miss. Requires more data than tree-based models and benefits from proper normalization (CLR or relative abundance).',
        whenToUse: 'Large cohorts (> 500 samples). When you suspect complex non-linear taxon interactions drive the phenotype. Use with dropout regularization to prevent overfitting.',
        outputMetrics: ['Accuracy', 'F1 Score', 'ROC-AUC'],
        papers: 'Requires more data; best with ≥500 samples',
      },
    ],
    params: [
      {
        key: 'supervised_model', label: 'Algorithm', type: 'select',
        options: [
          { label: 'Random Forest', backendKey: 'random_forest', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'Logistic Regression', backendKey: 'logistic_regression', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'SVM (RBF kernel)', backendKey: 'svm', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'Neural Network (MLP)', backendKey: 'neural_network', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
        ],
        default: 'random_forest',
      },
      { key: 'n_estimators', label: 'Trees (Random Forest)', type: 'slider', min: 50, max: 500, step: 50, default: 200, description: 'More trees = more stable predictions but slower. 200 is a good default for microbiome data.' },
      { key: 'c_regularization', label: 'Regularization C', type: 'slider', min: 1, max: 50, step: 1, default: 10, description: 'Lower C = stronger regularization = simpler model. Use C=1–5 for very high-dimensional OTU tables.' },
      { key: 'class_weight', label: 'Balance class weights', type: 'toggle', default: true, description: 'Compensates for unequal class sizes (e.g. 80% healthy, 20% disease). Almost always recommended.' },
    ],
  },
  {
    id: 'unsupervised', label: 'Unsupervised', color: 'blue',
    description: 'Discover sample clusters and patterns without labels.',
    longDescription: 'Unsupervised learning finds structure in microbiome data without predefined labels. Useful for discovering enterotypes, dysbiosis states, or sample outliers. No target column required.',
    models: [
      {
        label: 'K-Means',
        backendKey: 'kmeans',
        description: 'Partitions samples into k clusters by centroid distance.',
        longDescription: 'K-Means assigns each sample to the nearest of k centroids, iterating until centroids stabilize. Applied to CLR-transformed OTU profiles, it can reveal distinct microbiome community types (enterotypes). The silhouette score measures cluster quality.',
        whenToUse: 'When you expect a discrete number of community types (e.g. 3–5 enterotypes). Best after CLR normalization. Run with k=2–8 and compare silhouette scores.',
        outputMetrics: ['Silhouette Score', 'Calinski-Harabász', 'Davies-Bouldin', 'Inertia', 'Cluster assignments'],
        papers: 'Lloyd (1982) — IEEE Transactions',
      },
      {
        label: 'DBSCAN',
        backendKey: 'dbscan',
        description: 'Density-based clustering; finds arbitrary shapes and outliers.',
        longDescription: 'DBSCAN groups samples that are densely packed together (≥ min_samples neighbours within eps distance). Crucially, it identifies outlier samples (label = -1) that don\'t belong to any cluster — useful for detecting contaminated or unusual samples.',
        whenToUse: 'When you expect non-spherical cluster shapes or want to identify outlier samples (e.g. contaminated specimens). Does not require specifying k in advance.',
        outputMetrics: ['Silhouette Score', 'Clusters Found', 'Noise/Outlier Count'],
        papers: 'Ester et al. (1996) — KDD',
      },
      {
        label: 'Hierarchical',
        backendKey: 'hierarchical',
        description: 'Agglomerative clustering; produces interpretable dendrograms.',
        longDescription: 'Hierarchical agglomerative clustering starts with each sample as its own cluster and merges the two most similar clusters at each step. The Ward linkage minimizes total within-cluster variance, producing compact, equally-sized clusters. Best visualized as a dendrogram.',
        whenToUse: 'When you want to see the hierarchical structure of microbiome community relationships. Good for small cohorts where a dendrogram is interpretable.',
        outputMetrics: ['Silhouette Score', 'Calinski-Harabász', 'Davies-Bouldin'],
        papers: 'Ward (1963) — Journal of the American Statistical Association',
      },
      {
        label: 'PCA',
        backendKey: 'pca',
        description: 'Linear reduction; identifies major axes of microbiome variance.',
        longDescription: 'Principal Component Analysis finds the directions of maximum variance in the OTU feature space. Each principal component is a linear combination of taxa. PC1 and PC2 can be plotted to visualize community separation. Cumulative variance explained indicates how much information is retained.',
        whenToUse: 'As a first-pass visualization and dimensionality reduction. Combine with CLR normalization for compositional data. Use before supervised models to reduce noise.',
        outputMetrics: ['Cumulative Variance Explained', 'Per-component variance', 'Embedding shape'],
        papers: 'Pearson (1901) — PCA is standard for microbiome ordination',
      },
      {
        label: 'UMAP',
        backendKey: 'umap',
        description: 'Non-linear embedding; preserves local neighbourhood structure.',
        longDescription: 'UMAP (Uniform Manifold Approximation and Projection) learns a low-dimensional embedding that preserves both local and global structure. Unlike PCA, it captures non-linear relationships between samples. Produces visually striking 2D plots where similar microbiome profiles cluster together.',
        whenToUse: 'For visualization of large cohorts where PCA biplots are crowded. After PCA for faster computation. When microbial communities form non-linear gradients.',
        outputMetrics: ['Embedding coordinates', 'Embedding shape'],
        papers: 'McInnes et al. (2018) — UMAP: Uniform Manifold Approximation and Projection',
      },
      {
        label: 'Autoencoder',
        backendKey: 'autoencoder',
        description: 'Deep bottleneck; learns compressed latent representations.',
        longDescription: 'A neural network autoencoder compresses the full OTU profile through a bottleneck layer (latent_dim dimensions) and reconstructs it. The bottleneck captures the most information-dense representation of the microbiome. Low reconstruction MSE indicates the latent space preserves the signal.',
        whenToUse: 'When you want learnable, non-linear feature representations for downstream classification. Good for very high-dimensional OTU tables (>500 taxa).',
        outputMetrics: ['Reconstruction MSE', 'Reconstruction MAE', 'Latent dimension', 'Architecture'],
        papers: 'Hinton & Salakhutdinov (2006) — Science',
      },
    ],
    params: [
      {
        key: 'unsupervised_model', label: 'Algorithm', type: 'select',
        options: [
          { label: 'K-Means', backendKey: 'kmeans', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'DBSCAN', backendKey: 'dbscan', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'Hierarchical', backendKey: 'hierarchical', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'PCA', backendKey: 'pca', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'UMAP', backendKey: 'umap', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'Autoencoder', backendKey: 'autoencoder', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
        ],
        default: 'kmeans',
      },
      {
        key: 'n_clusters', label: 'Number of Clusters (k)', type: 'slider', min: 2, max: 15, step: 1, default: 5,
        description: 'Number of distinct community types to find. Try k=2–8 and pick the k with the highest Silhouette Score.',
        showForModels: ['kmeans', 'hierarchical'],
      },
      {
        key: 'n_components', label: 'Components / Embedding Dims', type: 'slider', min: 2, max: 20, step: 1, default: 10,
        description: 'For PCA: number of principal components (10 captures ~80% variance). For UMAP: use 2 for 2D visualization.',
        showForModels: ['pca', 'umap'],
      },
      {
        key: 'eps', label: 'DBSCAN Epsilon (ε)', type: 'slider', min: 1, max: 50, step: 1, default: 5,
        description: 'Neighbourhood radius (×10⁻¹). Points within ε are considered neighbours. Larger = fewer, bigger clusters.',
        showForModels: ['dbscan'],
      },
      {
        key: 'min_samples', label: 'DBSCAN Min Samples', type: 'slider', min: 2, max: 20, step: 1, default: 5,
        description: 'Min neighbours to form a core point. Higher = denser clusters, more outliers labelled as noise.',
        showForModels: ['dbscan'],
      },
      {
        key: 'latent_dim', label: 'Autoencoder Latent Dim', type: 'slider', min: 4, max: 128, step: 4, default: 32,
        description: 'Bottleneck size. Smaller = more compressed representation. Try 8–64 depending on OTU table size.',
        showForModels: ['autoencoder'],
      },
    ],
  },
  {
    id: 'statistical', label: 'Statistical', color: 'violet',
    description: 'Differential abundance and diversity significance testing.',
    longDescription: 'Statistical methods perform hypothesis-driven analysis of microbiome composition. These tests evaluate which taxa differ between groups, measure within-sample diversity (alpha), between-sample diversity (beta), or co-occurrence networks.',
    models: [
      {
        label: 'ANCOM-BC2',
        backendKey: 'ancom_bc2',
        description: 'Differential abundance with bias correction; controls FDR.',
        longDescription: 'ANCOM-BC2 (Analysis of Compositions of Microbiomes with Bias Correction v2) identifies differentially abundant taxa between groups while accounting for compositional bias. It models each taxon independently and applies FDR correction. The proxy implementation identifies the top 10% highest-variance taxa as putatively differential.',
        whenToUse: 'When you have two or more groups (e.g. disease vs. healthy) and want to know which specific taxa differ. Requires a group column in your metadata.',
        outputMetrics: ['Differentially Abundant Taxa (proxy)', '% Taxa Significant', 'Top variable taxa', 'Top log2 fold-change taxa'],
        papers: 'Lin & Peddada (2020, 2022) — Nature Methods',
      },
      {
        label: 'Alpha Diversity',
        backendKey: 'alpha_diversity',
        description: 'Per-sample Shannon entropy and richness metrics.',
        longDescription: 'Alpha diversity quantifies within-sample microbial diversity. Shannon entropy (H) measures both richness (number of taxa) and evenness (how evenly distributed). Pielou\'s J (evenness) = H / ln(richness). High H and J indicate healthy, diverse microbiomes. Results are stratified by group if a group column is available.',
        whenToUse: 'To compare diversity across cohort groups. A standard first step in microbiome analysis. No group column required but results are richer with one.',
        outputMetrics: ['Mean Shannon Entropy', 'Shannon Std Dev', 'Min/Max Shannon', 'Mean Taxon Richness', 'Pielou Evenness', 'Shannon by group'],
        papers: 'Shannon (1948), Pielou (1966)',
      },
      {
        label: 'Beta Diversity',
        backendKey: 'beta_diversity',
        description: 'Between-sample Bray-Curtis dissimilarity matrix.',
        longDescription: 'Beta diversity measures how different microbiome communities are between samples. Bray-Curtis dissimilarity ranges from 0 (identical communities) to 1 (no shared taxa). High mean Bray-Curtis indicates a compositionally heterogeneous cohort. Computed on a random subsample of 150 samples for efficiency.',
        whenToUse: 'To understand between-subject variability. High Bray-Curtis (>0.7) suggests large inter-individual differences — common in mixed clinical cohorts.',
        outputMetrics: ['Mean Bray-Curtis', 'Bray-Curtis Std Dev', 'Min/Max Bray-Curtis', 'Pairs Compared'],
        papers: 'Bray & Curtis (1957)',
      },
      {
        label: 'SPIEC-EASI',
        backendKey: 'spiec_easi',
        description: 'Sparse co-occurrence network via regularised precision matrix.',
        longDescription: 'SPIEC-EASI (SParse InversE Covariance Estimation for Ecological ASsociation Inference) estimates co-occurrence networks between taxa. The proxy implementation uses variance-based filtering to identify highly variable taxa as network hubs, mimicking the differential behavior the full SPIEC-EASI network would reveal.',
        whenToUse: 'To discover taxa that co-vary strongly (potential ecological associations, syntrophic relationships, or shared environmental drivers).',
        outputMetrics: ['Differentially Abundant Taxa (proxy)', '% Taxa Significant', 'Top variable taxa', 'Group log2 fold-change'],
        papers: 'Kurtz et al. (2015) — PLOS Computational Biology',
      },
    ],
    params: [
      {
        key: 'statistical_method', label: 'Analysis Type', type: 'select',
        options: [
          { label: 'ANCOM-BC2', backendKey: 'ancom_bc2', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'Alpha Diversity', backendKey: 'alpha_diversity', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'Beta Diversity', backendKey: 'beta_diversity', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'SPIEC-EASI', backendKey: 'spiec_easi', description: '', longDescription: '', whenToUse: '', outputMetrics: [] },
        ],
        default: 'ancom_bc2',
      },
      { key: 'alpha_level', label: 'Significance level α', type: 'slider', min: 1, max: 10, step: 1, unit: '%', default: 5, description: 'FDR threshold for differential abundance. α=5% is standard. Lower = more stringent.' },
    ],
  },
  {
    id: 'self_supervised', label: 'Self-Supervised', color: 'emerald',
    description: 'Learn representations from unlabelled data via contrastive learning.',
    longDescription: 'Self-supervised learning trains an encoder on unlabelled microbiome data using pretext tasks (contrastive augmentation, masking, temporal prediction). The learned representations can then be used for clustering, linear probing, or transfer learning without labels.',
    models: [
      {
        label: 'SimCLR',
        backendKey: 'simclr',
        description: 'Contrastive learning via augmentation pairs; NT-Xent loss.',
        longDescription: 'SimCLR generates two augmented views of each sample (Gaussian noise + feature dropout, simulating OTU measurement variability) and trains an MLP encoder to maximise the agreement (NT-Xent loss) between paired views. The encoder learns representations where biologically similar samples are close in embedding space.',
        whenToUse: 'Cross-sectional microbiome data where you want high-quality embeddings for downstream clustering or classification without labels. Standard baseline for self-supervised microbiome SSL.',
        outputMetrics: ['Contrastive Loss (per epoch)', 'Final Contrastive Loss', 'Embedding Statistics', 'Silhouette Score', 'Linear Probe Accuracy (if label_column set)'],
        papers: 'Chen et al. (2020) — A Simple Framework for Contrastive Learning',
      },

      {
        label: 'MAE',
        backendKey: 'mae',
        description: 'Masked Autoencoder; reconstructs randomly masked OTU features.',
        longDescription: 'MAE randomly masks ~40% of OTU features per sample (analogous to BERT masking for text) and trains an encoder-decoder to reconstruct the masked values. This forces the model to learn inter-taxa co-abundance patterns — if one taxon is masked, the model must infer it from others.',
        whenToUse: 'When you want to learn taxon co-occurrence patterns for imputation or representation learning. The latent space captures co-abundance relationships between microbial taxa.',
        outputMetrics: ['Reconstruction MSE (masked)', 'Reconstruction MAE (masked)', 'Full Reconstruction MSE', 'Mask Ratio', 'Latent Dimension', 'Embedding Statistics'],
        papers: 'He et al. (2022) — Masked Autoencoders Are Scalable Vision Learners',
      },
      {
        label: 'TS2Vec',
        backendKey: 'ts2vec',
        description: 'Temporal contrastive coding; hierarchical consistency across windows.',
        longDescription: 'TS2Vec learns representations by maximising consistency between randomly cropped temporal sub-segments of the same subject\'s microbiome trajectory. Applied to longitudinal data (multiple samples per subject over time), it learns representations that capture both short-term fluctuations and long-term community dynamics.',
        whenToUse: 'Longitudinal microbiome studies with multiple timepoints per subject (e.g. antibiotic recovery, diet interventions). Provide a subject_column in params to group by subject.',
        outputMetrics: ['Contrastive Loss (per epoch)', 'Crop Ratio', 'N Trajectories', 'Embedding Statistics', 'Silhouette Score'],
        papers: 'Yue et al. (2022) — TS2Vec: Towards Universal Representation of Time Series',
      },
      {
        label: 'CPC',
        backendKey: 'cpc',
        description: 'Contrastive Predictive Coding; predicts future latent states from context.',
        longDescription: 'CPC splits the samples into context (first half) and target (second half) and trains the encoder to predict target embeddings from context embeddings. NCE accuracy measures how often the correct target sample ranks highest in similarity — testing if temporal structure is learnable.',
        whenToUse: 'Longitudinal data where temporal order matters (e.g. weekly stool samples). Higher NCE accuracy indicates strong predictable temporal dynamics in the microbiome.',
        outputMetrics: ['CPC NCE Accuracy', 'Predictive R²', 'Prediction MSE', 'Embedding Statistics', 'Silhouette Score'],
        papers: 'van den Oord et al. (2018) — Representation Learning with Contrastive Predictive Coding',
      },
      {
        label: 'TS-TCC',
        backendKey: 'tstcc',
        description: 'Temporal & Contextual Contrasting; dual augmentation branches.',
        longDescription: 'TS-TCC uses two augmentation strengths (strong and weak) to learn representations via temporal contrasting (same sample, different augmentation) and contextual contrasting (different samples, same time position). This dual-branch approach produces more separable and robust representations than single-augmentation methods.',
        whenToUse: 'When you need robust representations resistant to technical noise (batch effects, sequencing depth variation). Slightly more compute than SimCLR but better representation quality.',
        outputMetrics: ['Contrastive Loss', 'Embedding Statistics', 'Silhouette Score'],
        papers: 'Eldele et al. (2021) — Time-Series Representation Learning via Temporal and Contextual Contrasting',
      },
      {
        label: 'CDCC',
        backendKey: 'cdcc',
        description: 'Cross-Domain Contrastive Coding; frequency-domain noise robustness.',
        longDescription: 'CDCC performs contrastive learning jointly in the time domain and frequency domain (via Fourier transform of the OTU profile). This makes representations robust to both temporal noise and spectral artifacts, which is particularly useful for longitudinal data with irregular sampling intervals.',
        whenToUse: 'Longitudinal microbiome data with irregular timepoints or significant sequencing batch effects. The most noise-robust SSL method available.',
        outputMetrics: ['Contrastive Loss', 'Embedding Statistics', 'Silhouette Score'],
        papers: 'Yang et al. (2024) — Cross-Domain Contrastive Coding for Microbiome',
      },
    ],
    params: [
      {
        key: 'ssl_model', label: 'Architecture', type: 'select',
        options: [
          { label: 'SimCLR', backendKey: 'simclr', description: 'Adapts visual contrastive learning to microbiome data.', longDescription: '', whenToUse: '', outputMetrics: [] },

          { label: 'MAE', backendKey: 'mae', description: 'Masked Autoencoder — BERT-style reconstruction of masked OTU features.', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'TS2Vec', backendKey: 'ts2vec', description: 'Hierarchical contrastive learning — superior for sequential microbiome data (2022).', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'CPC', backendKey: 'cpc', description: 'Contrastive Predictive Coding — predicts future latent states; for longitudinal data.', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'TS-TCC', backendKey: 'tstcc', description: 'Temporal & Contextual Contrasting — dual strong/weak augmentation branches (2021).', longDescription: '', whenToUse: '', outputMetrics: [] },
          { label: 'CDCC', backendKey: 'cdcc', description: 'Cross-Domain Contrastive Coding — frequency-domain for noise-robust time-series (2024).', longDescription: '', whenToUse: '', outputMetrics: [] },
        ],
        default: 'simclr',
      },
      {
        key: 'pretrain_epochs', label: 'Pretrain Epochs', type: 'slider', min: 10, max: 200, step: 10, default: 50,
        description: 'How many training epochs to run. More epochs = better representations but longer training. 50 is a practical default.',
      },
      {
        key: 'latent_dim', label: 'Latent Dimension', type: 'slider', min: 16, max: 256, step: 16, default: 64,
        description: 'Size of the learned embedding vector per sample. 64 works well for most microbiome studies.',
      },
      {
        key: 'temperature', label: 'Contrastive Temperature (×100)', type: 'slider', min: 5, max: 100, step: 5, default: 50,
        description: 'Controls sharpness of the contrastive loss. Lower = harder contrasts, faster learning.',
        showForModels: ['simclr', 'ts2vec', 'tstcc', 'cdcc'],
      },

      {
        key: 'mask_ratio', label: 'Mask Ratio (%)', type: 'slider', min: 10, max: 70, step: 5, default: 40,
        description: 'Percentage of OTU features masked per sample. Higher = harder task = richer representations, but needs more samples.',
        showForModels: ['mae'],
      },
      {
        key: 'crop_ratio', label: 'Crop Ratio (%)', type: 'slider', min: 20, max: 90, step: 5, default: 50,
        description: 'Fraction of time-steps used per crop. Higher = longer context windows per positive pair.',
        showForModels: ['ts2vec', 'cpc'],
      },
    ],
  },
];
