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

with open(sys.argv[1], "w") as f:
    json.dump(out, f, indent=1)
print("wrote", sys.argv[1])
