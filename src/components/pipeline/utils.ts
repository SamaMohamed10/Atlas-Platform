// ─── Python code snippet generator ────────────────────────────────────────────
// Returns the equivalent Python/pandas code for a given preprocessing step.

export function getPythonCodeSnippet(type: string, params: Record<string, unknown>): string {
  switch (type) {
    case 'transpose':
      return `# Transpose Dataframe
# Swaps rows and columns (samples vs features)
df = df.T`;

    case 'drop_empty_samples':
      return `# Drop Empty Samples
# Removes rows where the sum of features is zero
df = df.loc[df.select_dtypes(include=[np.number]).sum(axis=1) > 0]`;

    case 'drop_empty_features':
      return `# Drop Empty Features
# Removes columns that are zero in ALL samples
feat_cols = df.select_dtypes(include=[np.number]).columns
keep_mask = (df[feat_cols] != 0).any(axis=0)
df = df.drop(columns=feat_cols[~keep_mask])`;

    case 'rarefaction':
      return `# Keep samples with sequencing depth >= ${params.minReadCount ?? 10000}
sample_sums = df.sum(axis=1)
df = df.loc[sample_sums >= ${params.minReadCount ?? 10000}]`;

    case 'prevalence':
      if (params.prevalenceType === 'percentage') {
        return `# Filter taxa present in >= ${params.minPrevalencePct ?? 10}% of samples
threshold = ${params.minPrevalencePct ?? 10} / 100.0
prevalence = (df > 0).mean(axis=0)
df = df.loc[:, prevalence >= threshold]`;
      }
      return `# Filter taxa present in >= ${params.minPrevalenceCount ?? 5} samples
prevalence = (df > 0).sum(axis=0)
df = df.loc[:, prevalence >= ${params.minPrevalenceCount ?? 5}]`;

    case 'variance_filter':
      return `# Variance Filter (threshold = ${params.minVariance ?? 0.0001})
# Removes features with low variance
df = df.loc[:, df.var() >= ${params.minVariance ?? 0.0001}]`;

    case 'zero_inflation':
      return `# Simple Pseudo-count Addition (ε = ${params.epsilon ?? 1e-6})
# Avoids zeros prior to log transforms
df = df + ${params.epsilon ?? 1e-6}`;

    case 'relative_abundance':
      return `# Relative Abundance (TSS normalization)
# Scale each sample to sum to 1.0 (proportion)
df = df.div(df.sum(axis=1), axis=0)`;

    case 'log10_transform':
      return `# Log10 Transform (pseudo_count = ${params.pseudo_count ?? 1.0})
# Compresses dynamic range and stabilizes variance
df = np.log10(df + ${params.pseudo_count ?? 1.0})`;

    case 'multiplicative_replacement':
      return `# Multiplicative Zero Replacement (δ = ${params.delta ?? 1e-6})
# Replaces zeros and scales non-zeros to preserve compositions sum
zeros = x == 0
num_zeros = zeros.sum(axis=-1, keepdims=True)
x[zeros] = ${params.delta ?? 1e-6}
x[~zeros] = x[~zeros] * (1 - num_zeros * ${params.delta ?? 1e-6})`;

    case 'clr_ilr':
      return `# Centered Log-Ratio (CLR) Transform
log_x = np.log(x)
clr_x = log_x - log_x.mean(axis=-1, keepdims=True)`;

    case 'alr_transform':
      return `# Additive Log-Ratio (ALR) Transform
# Denominator reference column: ${params.referenceCol || 'last column'}
ref_idx = df.columns.get_loc("${params.referenceCol || 'ReferenceCol'}")
alr_x = np.log(df.iloc[:, :ref_idx] / df.iloc[:, [ref_idx]])`;

    case 'ilr_transform':
      return `# Isometric Log-Ratio (ILR) Transform
# Projects compositions onto D-1 Helmert orthonormal basis
ilr_x = np.log(x) @ helmert_basis_matrix`;

    case 'batch_correction':
      return `# Batch Correction using pycombat
from combat.pycombat import pycombat
df_corrected = pycombat(df.T, batch_covariates).T`;

    case 'custom_filter': {
      const opMap: Record<string, string> = {
        '==': '==', '!=': '!=', '<': '<', '>': '>',
        '<=': '<=', '>=': '>=', 'contains': '.str.contains'
      };
      const op = String(params.operator || '==');
      const val = params.value ?? '';
      const valStr = isNaN(Number(val)) ? `"${val}"` : String(val) || '0';
      if (op === 'contains') {
        return `# Custom metadata row filter
df = df.loc[df["${params.column || 'column'}"].astype(str).str.contains(${valStr})]`;
      }
      return `# Custom metadata row filter
df = df.loc[df["${params.column || 'column'}"] ${opMap[op] || '=='} ${valStr}]`;
    }

    default:
      return `# Preprocessing execution step`;
  }
}
