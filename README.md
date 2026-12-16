# Likelihood-rat

**Likelihood-<ins>rat</ins>io for authorship analysis**

Likelihood-rat is a browser-based educational and research environment for constructing, exploring, comparing and executing likelihood-ratio (LR) systems for forensic authorship analysis. It is built around twelve methodological decisions in four stages:
- Conceptualisation;
- Representation;
- Computation;
- Evaluation.

It shows every system from eight synchronised perspectives: Decision, Pipeline, Linguistic, Mathematical, Statistical, Evaluation, Forensic and Implementation.

- **Runs entirely in your browser.** No texts or configurations are sent to a server.
- **Three data modes, never mixed:** illustrative examples, simulated data, and empirical results on real texts. The built-in corpus is the Enron sent-email corpus: 120 authors and 1,843 documents of 500 words. You can also upload your own corpus.
- **Executable methods** are implemented and tested against NumPy, SciPy and scikit-learn:
  - features: character and word n-grams, function words, punctuation, part-of-speech n-grams (tagged in the browser by winkNLP);
  - representations: counts, relative frequencies, binary, TF-IDF, z-scores;
  - models: feature-based Poisson, Dirichlet-multinomial and MVKD (multivariate kernel density) models, and LambdaG (grammar models, after Nini et al. 2024); cosine, Euclidean and Manhattan scores;
  - calibration and fusion: logistic regression, KDE, Gaussian;
  - metrics: Cllr, Cllr min, EER, Tippett, DET and ROC, with author-level bootstrap intervals.
- **Presets** after Ishihara (2021), Carne & Ishihara (2020) and Nini et al. (2024), plus conventional and deliberately problematic systems.
- **Compatibility rules** flag invalid or questionable choices. Compatibility is not validity.

Live: https://jb11.org/likelihood-rat/

A teaching and research tool. Not validated for casework.

## Documentation

- [User guide](docs/user-guide.md)
- [Developer guide](docs/developer-guide.md)
- [Configuration format](docs/configuration.md)
- [Knowledge base](docs/knowledge-base.md) and [rules](docs/rules.md) (generated from the source)
- [Corpora](docs/corpus.md)
- [How accuracy is evaluated](docs/evaluation.md) (verification of the software, validation of the systems, measured results)
- [Design decisions](docs/design-decisions.md)
- [Limitations and outstanding tasks](docs/limitations.md)
- [Install and deploy](docs/deploy.md)
- [Technology stack](docs/tech-stack.md) (for describing the software in publications)

## Quick start

```
npm install
npm run dev
npm test
npm run build
```
