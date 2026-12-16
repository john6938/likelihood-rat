/** Implementation view: algorithms, real source code, data structures and intermediate results. */
import { select, state } from '../app/store';
import { DECISION_BY_ID } from '../kb/decisions';
import { first, has, param } from '../kb/params';
import { LANES, type PNode } from '../pipeline/generate';
import { download, fmt, fmtInt, h } from '../ui/dom';
import { modeBadge } from '../ui/charts';
import type { ViewCtx } from './context';
import calibrateSrc from '../compute/calibrate.ts?raw';
import metricsSrc from '../compute/metrics.ts?raw';
import dirichletSrc from '../compute/dirichlet.ts?raw';
import lambdagSrc from '../compute/lambdag.ts?raw';
import mvkdSrc from '../compute/mvkd.ts?raw';
import poissonSrc from '../compute/poisson.ts?raw';
import representSrc from '../compute/represent.ts?raw';
import scoreSrc from '../compute/score.ts?raw';
import textSrc from '../compute/text.ts?raw';
import engineSrc from '../engine/experiment.ts?raw';

export const SOURCES: Record<string, { file: string; src: string; tests: string }> = {
  text: { file: 'src/compute/text.ts', src: textSrc, tests: 'tests/compute.test.ts › text features' },
  represent: { file: 'src/compute/represent.ts', src: representSrc, tests: 'tests/compute.test.ts › representations (TF-IDF vs scikit-learn)' },
  score: { file: 'src/compute/score.ts', src: scoreSrc, tests: 'tests/compute.test.ts › distances (vs numpy)' },
  poisson: { file: 'src/compute/poisson.ts', src: poissonSrc, tests: 'tests/compute.test.ts › Poisson LR (vs scipy)' },
  dm: { file: 'src/compute/dirichlet.ts', src: dirichletSrc, tests: 'tests/featuremodels.test.ts › Dirichlet-multinomial (vs scipy.stats.dirichlet_multinomial)' },
  mvkd: { file: 'src/compute/mvkd.ts', src: mvkdSrc, tests: 'tests/featuremodels.test.ts › MVKD (vs the factored formula of Aitken & Lucy 2004)' },
  lambdag: { file: 'src/compute/lambdag.ts', src: lambdagSrc, tests: 'tests/lambdag.test.ts › Kneser-Ney grammar models and λG (vs a Python transcription of the paper’s equations)' },
  calibrate: { file: 'src/compute/calibrate.ts', src: calibrateSrc, tests: 'tests/compute.test.ts › logistic regression (vs scikit-learn), KDE and Gaussian (vs scipy), PAV' },
  metrics: { file: 'src/compute/metrics.ts', src: metricsSrc, tests: 'tests/compute.test.ts › Cllr, Cllr min, EER, AUC (vs numpy/scikit-learn)' },
  engine: { file: 'src/engine/experiment.ts', src: engineSrc, tests: 'tests/engine.test.ts › split, pairs, Enron and simulation runs, reproducibility' },
};

/** The part of a source file that defines a given function (from its doc comment to the end of the function). */
function excerpt(src: string, names: string[]): string {
  const out: string[] = [];
  for (const n of names) {
    const i = src.search(new RegExp(`export (?:function|const) ${n}\\b`));
    if (i < 0) continue;
    const docStart = src.lastIndexOf('/**', i), docEnd = src.lastIndexOf('*/', i);
    const start = docStart >= 0 && docEnd > docStart && src.slice(docEnd, i).trim().length <= 2 ? docStart : i;
    const nextExport = src.indexOf('\nexport ', i + 10), nextDoc = src.indexOf('\n/**', i + 10);
    const ends = [nextExport, nextDoc].filter((x) => x > 0);
    out.push(src.slice(start, ends.length ? Math.min(...ends) : undefined).trim());
  }
  return out.join('\n\n');
}

const FUNCS: Record<string, string[]> = {
  features: ['extractFeatures'], confound: ['distortText', 'truncateWords'], repr: ['buildVocabulary', 'fitTransform', 'applyTransform'],
  bg: ['fitPoissonBackground'], fmodel: ['poissonLnLR'], score: ['cosine', 'euclidean', 'manhattan'],
  fit: ['fitLogistic', 'fitKde', 'fitGaussian'], lr: ['logisticLnLR', 'kdeLnLR', 'gaussianLnLR'], metrics: ['cllr', 'minCllr', 'eer', 'tippett'],
  corpus: ['splitAuthors', 'makePairs'],
  'dm:bg': ['fitDirichletMultinomial'], 'dm:fmodel': ['dmLnLR'], 'mvkd:bg': ['fitMvkd'], 'mvkd:fmodel': ['mvkdLnLR'],
  'lambdag:bg': ['fitNgram', 'referenceModels', 'sampleSentences'], 'lambdag:fmodel': ['lnProb', 'scoreLambdaG'],
};

export function renderImplementation(c: ViewCtx): HTMLElement {
  const sel = state.selection;
  const node: PNode | undefined = sel?.kind === 'node' ? c.pipeline.nodes.find((n) => n.id === sel.id) : c.pipeline.nodes.find((n) => sel?.kind === 'decision' && n.decisions.includes(sel.id)) ?? c.pipeline.nodes.find((n) => n.id === 'cal:fit') ?? c.pipeline.nodes[0];
  const step = node ? (node.id.includes(':') ? node.id.split(':')[1] : node.id) : '';
  const src = node?.code ? SOURCES[node.code] : undefined;
  const code = src ? excerpt(src.src, FUNCS[`${node?.code}:${step}`] ?? FUNCS[step] ?? []) : '';
  const runnable = node && node.status === 'executable';

  return h('div', { class: 'view view-impl' },
    h('div', { class: 'view-toolbar' }, h('p', { class: 'muted small' }, 'How the configured methods are realised in code. Select a component in the Pipeline view, or here:'), modeBadge(c.cfg.data.mode)),
    h('div', { class: 'impl-picker' }, c.pipeline.nodes.filter((n) => n.lane !== 'case' || n.id === 'case:report').map((n) =>
      h('button', { class: `chip ${node?.id === n.id ? 'on' : ''}`, 'aria-pressed': String(node?.id === n.id), onclick: () => select({ kind: 'node', id: n.id }) }, `${LANES.find((l) => l.id === n.lane)!.label}: ${n.label}`))),
    node ? h('section', { class: 'card' },
      h('div', { class: 'formula-head' }, h('h3', null, node.label), h('span', { class: `impl impl-${runnable ? 'executable' : node.status === 'simulated' ? 'simulated' : 'described'}` }, runnable ? 'Executable · tested' : node.status === 'simulated' ? 'Simulation only' : node.status === 'missing' ? 'Not chosen' : 'Described only — no implementation')),
      h('p', null, node.description),
      h('h4', null, 'Algorithm (pseudocode)'), h('pre', { class: 'code' }, node.pseudocode || '—'),
      h('dl', { class: 'kv' }, h('dt', null, 'Input'), h('dd', null, node.inType ?? '—'), h('dt', null, 'Output'), h('dd', null, node.outType),
        h('dt', null, 'Parameters'), h('dd', null, Object.entries(node.params).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k} = ${v}`).join('; ') || 'defaults')),
      code && runnable ? [h('h4', null, 'Source (the code that runs)'), h('p', { class: 'small muted' }, `${src!.file} · verified in ${src!.tests}`), h('pre', { class: 'code code-src' }, code)]
        : h('p', { class: 'small muted' }, node.status === 'described' ? 'This method is described in the knowledge base only. Likelihood-rat has no implementation of it, so the system cannot be executed.' : 'No source excerpt for this component.')) : null,
    h('section', { class: 'card' },
      h('div', { class: 'formula-head' }, h('h3', null, 'The whole configuration as a Python sketch'), h('span', { class: 'impl impl-described', 'data-tip': 'Written for reading, not tested. The tested implementation is the TypeScript shown above.' }, 'Illustrative code · not tested')),
      h('pre', { class: 'code' }, pythonSketch(c)),
      h('button', { class: 'mini-btn', onclick: () => download('likelihood-rat-sketch.py', pythonSketch(c), 'text/x-python') }, 'Download .py')),
    intermediate(c),
    h('details', { class: 'card' }, h('summary', null, 'Configuration data structure (JSON)'), h('pre', { class: 'code' }, JSON.stringify(c.cfg, null, 2))),
    h('section', { class: 'card' }, h('h3', null, 'Computational dependencies'),
      h('ul', { class: 'small' },
        h('li', null, 'Everything runs in your browser (TypeScript compiled by Vite). No server, no external services; texts never leave the machine.'),
        h('li', null, 'Libraries: KaTeX (equations), fflate (reading zip uploads). All statistics are implemented in Likelihood-rat and tested against NumPy, SciPy and scikit-learn reference values.'),
        h('li', null, 'Experiments run in a Web Worker so the interface stays responsive.'))));
}

function intermediate(c: ViewCtx): HTMLElement {
  const r = c.r;
  if (!r) return h('section', { class: 'card' }, h('h3', null, 'Intermediate results'), h('p', { class: 'small muted' }, 'None yet: the system has not been run.'));
  const cal = r.calibration;
  return h('section', { class: `card ${c.current ? '' : 'is-stale'}` },
    h('h3', null, 'Intermediate results', c.current ? '' : ' (out of date)'),
    h('dl', { class: 'kv' },
      h('dt', null, 'Run'), h('dd', null, `${new Date(r.created).toLocaleString('en-GB')} · ${r.timingMs} ms · seed ${r.seed} · ${r.mode}`),
      h('dt', null, 'Vocabulary'), h('dd', null, `${fmtInt(r.vocab.keys.length)} features: ${r.vocab.keys.slice(0, 12).join('  ')}${r.vocab.keys.length > 12 ? ' …' : ''}`),
      h('dt', null, 'Representation'), h('dd', null, r.transform.kind, r.transform.idf ? ` · idf range ${fmt(Math.min(...r.transform.idf), 2)}–${fmt(Math.max(...r.transform.idf), 2)}` : '', r.transform.sd ? ` · fitted on ${r.docsPerSet.train} training documents` : ''),
      h('dt', null, 'Calibration'), h('dd', null, cal.logistic ? `a = ${fmt(cal.logistic.a, 4)}, b = [${cal.logistic.b.map((b) => fmt(b, 4)).join(', ')}] (${cal.logistic.iterations} Newton iterations${cal.logistic.converged ? '' : ', not converged'})`
        : cal.kde ? `bandwidths h_SA = ${fmt(cal.kde.hSS, 4)}, h_DA = ${fmt(cal.kde.hDS, 4)}` : cal.gaussian ? `SA N(${fmt(cal.gaussian.mSS, 3)}, ${fmt(cal.gaussian.sSS, 3)}), DA N(${fmt(cal.gaussian.mDS, 3)}, ${fmt(cal.gaussian.sDS, 3)})` : 'none (direct)'),
      h('dt', null, 'Calibration pairs'), h('dd', null, `${fmtInt(cal.inSS.length)} same-author, ${fmtInt(cal.inDS.length)} different-author`),
      h('dt', null, 'Test pairs'), h('dd', null, `${fmtInt(r.summary.nSS)} same-author, ${fmtInt(r.summary.nDS)} different-author`),
      r.warnings.length ? [h('dt', null, 'Warnings'), h('dd', null, r.warnings.join(' '))] : null),
    h('button', { class: 'mini-btn', onclick: () => download('likelihood-rat-results.json', JSON.stringify({ configuration: c.cfg, result: { ...r, population: undefined } }, null, 2)) }, 'Download results (JSON)'));
}

/** A readable Python sketch of the configured pipeline (illustrative, not executed or tested). */
export function pythonSketch(c: ViewCtx): string {
  const cfg = c.cfg, a = first(cfg, 'architecture'), rep = first(cfg, 'representation'), est = first(cfg, 'estimation');
  const sf = cfg.decisions.modelling.selected.find((m) => ['cosine', 'euclidean', 'manhattan'].includes(m));
  const feats = cfg.decisions.features.selected.map((f) => DECISION_BY_ID.features.options.find((o) => o.id === f)?.name).join(', ');
  const L: string[] = [
    '# Likelihood-rat: illustrative sketch of the configured LR system (not tested).',
    `# Configuration: ${cfg.meta.name}`,
    `# Features: ${feats || '—'} · representation: ${rep ?? '—'} · architecture: ${a ?? '—'} · LR estimation: ${est ?? '—'}`,
    'import numpy as np',
    'from sklearn.linear_model import LogisticRegression',
    '',
    `rng = np.random.default_rng(${cfg.data.seed})`,
    `train, cal, test = split_authors(authors, ${JSON.stringify(cfg.data.split)}, rng)   # author-disjoint`,
  ];
  if (has(cfg, 'confounding', 'topic-masking')) L.push(`keep = top_words(texts(train), k=${param(cfg, 'confounding', 'keep')})`, 'mask = lambda t: distort(t, keep)   # Stamatatos (2017) DV-MA');
  L.push(`vocab = top_features(train, k=${param(cfg, 'features', 'topK')})   # chosen on TRAINING texts only`,
    `X = {s: counts(docs(s), vocab) for s in (train, cal, test)}`);
  if (rep === 'zscore') L.push('m, sd = rel(X[train]).mean(0), rel(X[train]).std(0)', 'V = {s: (rel(X[s]) - m) / sd for s in X}');
  else if (rep === 'tfidf') L.push('idf = np.log((1 + N) / (1 + df(X[train]))) + 1', 'V = {s: rel(X[s]) * idf for s in X}');
  else L.push(`V = {s: ${rep === 'relative' ? 'rel(X[s])' : rep === 'binary' ? '(X[s] > 0) * 1.0' : 'X[s]'} for s in X}`);
  if ((a === 'feature' || a === 'hybrid') && has(cfg, 'modelling', 'lambdag')) L.push(
    `N, r = ${param(cfg, 'modelling', 'lambdag.n')}, ${param(cfg, 'modelling', 'lambdag.r')}   # LambdaG (Nini et al. 2024)`,
    `noise = lambda t: sentences(posnoise(t${param(cfg, 'modelling', 'lambdag.noise') === 'plain' ? ', tagger=None' : ', tagger=wink'}))`,
    'pool = [s for t in texts(train) for s in noise(t)]   # reference sentences',
    'def lambda_g(q, k):',
    '    G_A = kneser_ney(noise(k), N, D=0.75)',
    '    refs = [kneser_ney(sample(pool, len(noise(k))), N, D=0.75) for _ in range(r)]',
    '    return sum(np.log(G_A.p(t, ctx)) - np.mean([np.log(G.p(t, ctx)) for G in refs]) for t, ctx in tokens(noise(q), N))');
  else if ((a === 'feature' || a === 'hybrid') && has(cfg, 'modelling', 'dirichlet-multinomial')) L.push(
    'from scipy.stats import dirichlet_multinomial as DM',
    'cats = lambda x, t: np.append(x[t], units(x, t) - x[t].sum())   # one feature type, plus an “other” bin',
    'alpha = {t: fit_precision(X[train], t) * pooled_proportions(X[train], t) for t in types}   # s·μ, s by maximum likelihood',
    `def dm_lnlr(q, k, c=${param(cfg, 'modelling', 'dm.c')}):`,
    '    return sum(DM.logpmf(cats(q, t), alpha[t] + c * cats(k, t), cats(q, t).sum()) - DM.logpmf(cats(q, t), alpha[t], cats(q, t).sum()) for t in types)');
  else if ((a === 'feature' || a === 'hybrid') && has(cfg, 'modelling', 'mvkd')) L.push(
    `p = ${param(cfg, 'modelling', 'mvkd.p')}   # MVKD (Aitken & Lucy 2004) on the p most frequent features`,
    'top = np.argsort(-rel(X[train]).mean(0), kind="stable")[:p]',
    'U, C, means, h = mvkd_fit(V[train][:, top], author[train])   # within/between covariance, author means, bandwidth',
    'from scipy.stats import multivariate_normal as N',
    'def mvkd_lnlr(yk, nk, yq, nq=1):',
    '    Dk, Dq, B = U / nk, U / nq, h * h * C',
    '    J = np.block([[Dk + B, B], [B, Dq + B]])',
    '    num = np.mean([N.pdf(np.r_[yk, yq], np.r_[m, m], J) for m in means])',
    '    den = np.mean([N.pdf(yk, m, Dk + B) for m in means]) * np.mean([N.pdf(yq, m, Dq + B) for m in means])',
    '    return np.log(num / den)');
  else if (a === 'feature' || a === 'hybrid') L.push('mu = (X[train].sum(0) + 0.5) / (units(train).sum(0) + 1)', `def poisson_lnlr(q, nq, k, nk, c=${param(cfg, 'modelling', 'poisson.c')}):`, '    lam = (k + c * mu) / (nk + c)', '    return np.sum(q * np.log(lam / mu) - nq * (lam - mu))');
  if (sf) L.push(`score = ${sf === 'cosine' ? 'lambda x, y: x @ y / (np.linalg.norm(x) * np.linalg.norm(y))' : sf === 'euclidean' ? 'lambda x, y: np.linalg.norm(x - y)' : 'lambda x, y: np.abs(x - y).sum()'}`);
  L.push('ss_cal, ds_cal = pairs(cal)   # all same-author pairs; sampled different-author pairs');
  if (est === 'logistic' || est === 'fusion') L.push("cal_model = LogisticRegression(alpha=0.0, class_weight='balanced').fit(inputs(ss_cal, ds_cal), labels)", 'ln_lr = lambda x: cal_model.decision_function(x)   # = ln LR with equal class weights');
  else if (est === 'kde') L.push('from scipy.stats import gaussian_kde', 'f_ss, f_ds = gaussian_kde(in_ss), gaussian_kde(in_ds)', 'ln_lr = lambda x: np.log(f_ss(x)) - np.log(f_ds(x))');
  else if (est === 'gaussian') L.push('from scipy.stats import norm', 'ln_lr = lambda x: norm.logpdf(x, *fit(in_ss)) - norm.logpdf(x, *fit(in_ds))');
  else L.push('ln_lr = lambda x: x   # direct: uncalibrated');
  L.push('llr_ss, llr_ds = ln_lr(inputs(pairs(test))) / np.log(10)', 'cllr = 0.5 * (np.mean(np.log2(1 + 10 ** -llr_ss)) + np.mean(np.log2(1 + 10 ** llr_ds)))');
  return L.join('\n');
}
