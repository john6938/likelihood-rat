"""Independent reference values for Likelihood-rat's computational tests.

Run with a Python that has numpy, scipy and scikit-learn:
    ~/.venvs/hood-rat-ref/bin/python scripts/reference_values.py tests/reference/values.json

Each value is computed with library code (scipy, scikit-learn) or a direct
numpy transcription of the published formula, never by porting Likelihood-rat's
TypeScript. The tests in tests/compute.test.ts compare against this file.
"""
import json
import sys

import numpy as np
from scipy import stats
from sklearn.feature_extraction.text import TfidfTransformer
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, roc_curve

rng = np.random.default_rng(20261211)
out = {}

# --- distances
x = rng.random(12); y = rng.random(12)
out["distance"] = {
    "x": x.tolist(), "y": y.tolist(),
    "cosine": float(x @ y / np.linalg.norm(x) / np.linalg.norm(y)),
    "euclidean": float(np.linalg.norm(x - y)),
    "manhattan": float(np.abs(x - y).sum()),
}

# --- TF-IDF idf (smooth_idf=True): idf = ln((1+N)/(1+df)) + 1
counts = rng.poisson(1.2, size=(7, 9)).astype(float)
t = TfidfTransformer(norm=None, smooth_idf=True).fit(counts)
out["idf"] = {"counts": counts.tolist(), "idf": t.idf_.tolist()}

# --- prior-weighted logistic regression (class_weight='balanced' == equal class weights; no penalty)
ss = rng.normal(1.0, 1.0, 60); ds = rng.normal(-0.5, 1.2, 140)
X = np.concatenate([ss, ds])[:, None]; Y = np.concatenate([np.ones(60), np.zeros(140)])
lr = LogisticRegression(alpha=0.0, class_weight="balanced", tol=1e-12, max_iter=10000).fit(X, Y)
out["logistic"] = {"ss": ss.tolist(), "ds": ds.tolist(), "a": float(lr.intercept_[0]), "b": float(lr.coef_[0][0])}

# --- two-input fusion
X2 = np.column_stack([np.concatenate([ss, ds]), np.concatenate([rng.normal(0.8, 1, 60), rng.normal(0, 1, 140)])])
lr2 = LogisticRegression(alpha=0.0, class_weight="balanced", tol=1e-12, max_iter=10000).fit(X2, Y)
out["fusion"] = {"x": X2.tolist(), "y": Y.tolist(), "a": float(lr2.intercept_[0]), "b": lr2.coef_[0].tolist()}

# --- Gaussian KDE (Scott's rule) and Gaussian densities
grid = np.linspace(-3, 4, 9)
kss, kds = stats.gaussian_kde(ss), stats.gaussian_kde(ds)
out["kde"] = {"grid": grid.tolist(), "lnLR": (np.log(kss(grid)) - np.log(kds(grid))).tolist()}
out["gauss"] = {"grid": grid.tolist(), "lnLR": (stats.norm.logpdf(grid, ss.mean(), ss.std(ddof=1)) - stats.norm.logpdf(grid, ds.mean(), ds.std(ddof=1))).tolist()}

# --- metrics on log10 LRs
lss = rng.normal(1.2, 1.0, 50); lds = rng.normal(-1.0, 1.3, 200)
def cllr(a, b):
    return 0.5 * (np.mean(np.log2(1 + 10.0 ** -a)) + np.mean(np.log2(1 + 10.0 ** b)))
scores = np.concatenate([lss, lds]); labels = np.concatenate([np.ones(50), np.zeros(200)])
post = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(scores, labels).predict(scores)
prior = 50 / 200
with np.errstate(divide="ignore"):
    llr = np.log10(post / (1 - post)) - np.log10(prior)
fpr, tpr, _ = roc_curve(labels, scores, drop_intermediate=False)
fnr = 1 - tpr
i = np.where(fnr - fpr <= 0)[0][0]
da, db = fnr[i - 1] - fpr[i - 1], fnr[i] - fpr[i]
eer = fpr[i - 1] + da / (da - db) * (fpr[i] - fpr[i - 1])
out["metrics"] = {
    "ss": lss.tolist(), "ds": lds.tolist(), "cllr": float(cllr(lss, lds)),
    "minCllr": float(cllr(llr[:50], llr[50:])), "eer": float(eer), "auc": float(roc_auc_score(labels, scores)),
    "pav": post.tolist(),
}

# --- Poisson LR (direct sum of scipy log-pmfs)
mu = rng.uniform(0.002, 0.05, 15); q = rng.poisson(30 * mu * 20); k = rng.poisson(30 * mu * 20)
qn = np.full(15, 600.0); kn = np.full(15, 600.0); c = 100.0
lam = (k + c * mu) / (kn + c)
lnlr = float(np.sum(stats.poisson.logpmf(q, qn * lam) - stats.poisson.logpmf(q, qn * mu)))
out["poisson"] = {"mu": mu.tolist(), "q": q.tolist(), "k": k.tolist(), "units": 600.0, "c": c, "lnLR": lnlr}

# --- LambdaG: interpolated Kneser-Ney n-gram models (Nini et al. 2024, Eqs. 1-4 and 15-19), a direct
# transcription with explicit n-gram counts; constant discount D = 0.75; N <BOS> tokens before each
# sentence and one <EOS> after; the lowest order is interpolated with 1 / (|T| + 1).
def kn_model(sentences, N, V):
    BOS, EOS = V, V + 1
    raw = {}
    for s in sentences:
        seq = [BOS] * N + list(s) + [EOS]
        for k in range(N, len(seq)):
            for n in range(1, N + 1):
                g = tuple(seq[k - n + 1:k + 1])
                raw[g] = raw.get(g, 0) + 1
    left = {}  # distinct tokens seen before each n-gram (n < N)
    for g in raw:
        if len(g) >= 2:
            left.setdefault(g[1:], set()).add(g[0])
    def c_kn(g):
        return raw.get(g, 0) if len(g) == N else len(left.get(g, ()))
    conts = {}  # context -> {token: c_KN}
    for g in raw:
        ctx = g[:-1]
        conts.setdefault(ctx, {})[g[-1]] = c_kn(g)
    return {"N": N, "V": V, "conts": conts}

def kn_prob(m, ctx, t):
    D = 0.75
    if len(ctx) == 0:
        lower = 1.0 / (m["V"] + 1)
    else:
        lower = kn_prob(m, ctx[1:], t)
    c = m["conts"].get(tuple(ctx))
    if not c:  # c(g) = 0: alpha = 0, gamma = 1
        return lower
    tot = sum(c.values())
    alpha = max(c.get(t, 0) - D, 0) / tot
    gamma = D * sum(1 for v in c.values() if v > 0) / tot
    return alpha + gamma * lower

def token_lnprobs(m, s):
    N, V = m["N"], m["V"]
    seq = [V] * N + list(s) + [V + 1]
    return [float(np.log(kn_prob(m, tuple(seq[k - N + 1:k]), seq[k]))) for k in range(N, len(seq))]

def rand_sents(n, V, lo=1, hi=12):
    return [rng.integers(0, V, size=rng.integers(lo, hi)).tolist() for _ in range(n)]

out["lambdag"] = []
for N, V in [(1, 6), (3, 8), (10, 5)]:
    author = rand_sents(14, V); refs = [rand_sents(14, V) for _ in range(4)]; q = rand_sents(6, V)
    ma, mr = kn_model(author, N, V), [kn_model(r, N, V) for r in refs]
    terms = [[a - np.mean(b) for a, *b in zip(token_lnprobs(ma, s), *[token_lnprobs(g, s) for g in mr])] for s in q]
    out["lambdag"].append({
        "N": N, "V": V, "author": author, "refs": refs, "q": q,
        "authorLnProb": float(sum(sum(token_lnprobs(ma, s)) for s in q)),
        "terms": [[float(x) for x in t] for t in terms],
        "lambdaG": float(sum(sum(t) for t in terms)),
        # every next-token distribution of a model must sum to 1 over T* (the vocabulary and <EOS>)
        "sumCheck": float(sum(kn_prob(ma, tuple(author[0][:N - 1][::-1][:0]) if N == 1 else tuple(([V] * N + author[0])[-(N - 1):]), t) for t in range(V + 2) if t != V)),
    })

# --- Dirichlet-multinomial: scipy.stats.dirichlet_multinomial; the precision s (mean fixed to the pooled
# proportions + 0.5) maximises the likelihood, found with scipy.optimize.minimize_scalar.
from scipy.optimize import minimize_scalar
from scipy.special import gammaln
types = ["a"] * 3 + ["b"] * 2
groups = {"a": [0, 1, 2], "b": [3, 4]}
true_alpha = {"a": np.array([4.0, 2.0, 1.0, 13.0]), "b": np.array([1.5, 3.0, 6.0])}
units = {"a": 200, "b": 150}
dm_rows, dm_den = [], []
for _ in range(30):
    r, d = np.zeros(5), np.zeros(5)
    for t, idx in groups.items():
        x = rng.multinomial(units[t], rng.dirichlet(true_alpha[t]))
        r[idx] = x[:-1]; d[idx] = units[t]
    dm_rows.append(r); dm_den.append(d)
def cats(r, d, idx):
    x = r[idx]
    return np.append(x, d[idx[0]] - x.sum())
fit = {}
for t, idx in groups.items():
    X = np.array([cats(r, d, idx) for r, d in zip(dm_rows, dm_den)])
    mu = (X.sum(0) + 0.5) / (X.sum() + 0.5 * X.shape[1])
    nll = lambda u: -sum(stats.dirichlet_multinomial.logpmf(x, np.exp(u) * mu, x.sum()) for x in X)
    u = minimize_scalar(nll, bounds=(-5, 15), method="bounded", options={"xatol": 1e-10}).x
    fit[t] = (mu, float(np.exp(u)))
qr, qd = dm_rows[0], dm_den[0]; kr, kd = dm_rows[1], dm_den[1]; c_w = 0.7
lnlr = 0.0
for t, idx in groups.items():
    mu, s_t = fit[t]; q = cats(qr, qd, idx); k = cats(kr, kd, idx)
    lnlr += stats.dirichlet_multinomial.logpmf(q, s_t * mu + c_w * k, q.sum()) - stats.dirichlet_multinomial.logpmf(q, s_t * mu, q.sum())
out["dm"] = {"rows": [r.tolist() for r in dm_rows], "denom": [d.tolist() for d in dm_den], "types": types,
             "s": {t: fit[t][1] for t in groups}, "c": c_w, "lnLR": float(lnlr),
             "gammaln": {"x": [0.1, 0.5, 1.0, 2.5, 7.3, 123.4, 5000.5], "y": gammaln([0.1, 0.5, 1.0, 2.5, 7.3, 123.4, 5000.5]).tolist()}}

# --- MVKD (Aitken & Lucy 2004): estimates as defined in the paper, and the LR in its factored form
# (a normal density of the difference times a kernel density at the precision-weighted mean), with SciPy densities.
mv_p, mv_X, mv_a = 3, [], []
for a in range(15):
    mu_a = rng.normal(0, 1.0, mv_p)
    for _ in range(int(rng.integers(4, 8))):
        mv_X.append(mu_a + rng.normal(0, 0.6, mv_p)); mv_a.append(a)
mv_X = np.array(mv_X); mv_a = np.array(mv_a)
ids = np.unique(mv_a); m_auth = len(ids); N = len(mv_X)
means = np.array([mv_X[mv_a == a].mean(0) for a in ids])
Sw = sum(np.outer(x - means[np.where(ids == a)[0][0]], x - means[np.where(ids == a)[0][0]]) for x, a in zip(mv_X, mv_a))
Sstar = sum(np.outer(mu - means.mean(0), mu - means.mean(0)) for mu in means)
U = Sw / (N - m_auth)
C = Sstar / (m_auth - 1) - Sw / ((N / m_auth) * (N - m_auth))
if np.any(np.linalg.eigvalsh(C) <= 0):
    C = Sstar / (m_auth - 1)
h = (4 / (m_auth * (2 * mv_p + 1))) ** (1 / (mv_p + 4))
def mvkd_lr(y1, n1, y2, n2):
    D1, D2 = U / n1, U / n2
    W = np.linalg.inv(np.linalg.inv(D1) + np.linalg.inv(D2))
    ystar = W @ (np.linalg.solve(D1, y1) + np.linalg.solve(D2, y2))
    num = stats.multivariate_normal.pdf(y1 - y2, np.zeros(mv_p), D1 + D2) * np.mean([stats.multivariate_normal.pdf(ystar, mu, W + h * h * C) for mu in means])
    den = np.prod([np.mean([stats.multivariate_normal.pdf(y, mu, D + h * h * C) for mu in means]) for y, D in ((y1, D1), (y2, D2))])
    return float(np.log(num / den))
y_same = mv_X[mv_a == 0]; y_other = mv_X[mv_a == 1]
out["mvkd"] = {"X": mv_X.tolist(), "authors": mv_a.tolist(), "U": U.tolist(), "C": C.tolist(), "h": h,
               "cases": [
                   {"yk": y_same[1].tolist(), "nk": 1, "yq": y_same[0].tolist(), "nq": 1, "lnLR": mvkd_lr(y_same[1], 1, y_same[0], 1)},
                   {"yk": y_other[0].tolist(), "nk": 1, "yq": y_same[0].tolist(), "nq": 1, "lnLR": mvkd_lr(y_other[0], 1, y_same[0], 1)},
                   {"yk": y_same[1:].mean(0).tolist(), "nk": len(y_same) - 1, "yq": y_same[0].tolist(), "nq": 1, "lnLR": mvkd_lr(y_same[1:].mean(0), len(y_same) - 1, y_same[0], 1)},
                   {"yk": [0.3, -1.2, 2.0], "nk": 2, "yq": [0.1, -0.4, 1.1], "nq": 3, "lnLR": mvkd_lr(np.array([0.3, -1.2, 2.0]), 2, np.array([0.1, -0.4, 1.1]), 3)},
               ]}

with open(sys.argv[1], "w") as f:
    json.dump(out, f, indent=1)
print("wrote", sys.argv[1])
