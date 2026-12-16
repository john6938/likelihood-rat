/**
 * Bibliography, formatted in APA 7th edition style.
 *
 * Every entry was checked by the project lead against the original publication
 * (reference list.docx, 15 December 2026). A new entry should be added with
 * `checked: false` until it has been checked; the interface shows unchecked
 * entries as "to verify". DOIs and page ranges were looked up in Crossref.
 * Add entries here and cite them by key; in prose, write "Surname (year)",
 * "Surname & Surname year" or "Surname et al. year" and the citation is linked.
 */
export type RefKind = 'article' | 'book' | 'chapter' | 'report' | 'placeholder';

export interface Reference {
  key: string;
  kind: RefKind;
  /** [surname, initials]; a group author has empty initials. */
  authors: [string, string][];
  year: number | string;
  title: string;
  /** Journal (article) or the book / proceedings title (chapter). */
  source?: string;
  volume?: string;
  issue?: string;
  /** Page range, or an article number. */
  pages?: string;
  edition?: string;
  /** Book series, printed after the title (e.g. "Elements in Forensic Linguistics"). */
  series?: string;
  publisher?: string;
  doi?: string;
  /** Link to the work when it has no DOI. */
  url?: string;
  /** A freely available copy (preprint or publisher open access), shown beside the DOI. */
  free?: string;
  /** Text printed at the end of the reference, after the publisher (e.g. a reprint). */
  addendum?: string;
  /** Name used in in-text citations when it differs (e.g. a group author's abbreviation). */
  cite?: string;
  note?: string;
  checked: boolean;
}

type In = Omit<Reference, 'checked' | 'authors'> & { authors: string; checked?: boolean };

/** "Surname, I. I.; Surname, I." -> [[surname, initials], ...]. A name without a comma is a group author. */
const parseAuthors = (s: string): [string, string][] => s.split(';').map((a) => {
  const [sur, ini = ''] = a.split(',').map((x) => x.trim());
  return [sur, ini];
});
const R = (r: In): Reference => ({ checked: true, ...r, authors: parseAuthors(r.authors) });

export const REFERENCES: Record<string, Reference> = Object.fromEntries([
  R({ key: 'aitken2004', kind: 'article', authors: 'Aitken, C. G. G.; Lucy, D.', year: 2004, title: 'Evaluation of trace evidence in the form of multivariate data', source: 'Journal of the Royal Statistical Society: Series C (Applied Statistics)', volume: '53', issue: '1', pages: '109–122', doi: '10.1046/j.0035-9254.2003.05271.x' }),
  R({ key: 'aitken2004book', kind: 'book', authors: 'Aitken, C. G. G.; Taroni, F.', year: 2004, title: 'Statistics and the evaluation of evidence for forensic scientists', edition: '2nd', publisher: 'Wiley', doi: '10.1002/0470011238' }),
  R({ key: 'bolck2015', kind: 'article', authors: 'Bolck, A.; Ni, H.; Lopatka, M.', year: 2015, title: 'Evaluating score- and feature-based likelihood ratio models for multivariate continuous data: Applied to forensic MDMA comparison', source: 'Law, Probability and Risk', volume: '14', issue: '3', pages: '243–266', doi: '10.1093/lpr/mgv009' }),
  R({ key: 'brummer2006', kind: 'article', authors: 'Brümmer, N.; du Preez, J.', year: 2006, title: 'Application-independent evaluation of speaker detection', source: 'Computer Speech & Language', volume: '20', issue: '2–3', pages: '230–275', doi: '10.1016/j.csl.2005.08.001' }),
  R({ key: 'burrows2002', kind: 'article', authors: 'Burrows, J.', year: 2002, title: '‘Delta’: A measure of stylistic difference and a guide to likely authorship', source: 'Literary and Linguistic Computing', volume: '17', issue: '3', pages: '267–287', doi: '10.1093/llc/17.3.267' }),
  R({ key: 'carne2020', kind: 'chapter', authors: 'Carne, M.; Ishihara, S.', year: 2020, title: 'Feature-based forensic text comparison using a Poisson model for likelihood ratio estimation', source: 'Proceedings of the 18th Annual Workshop of the Australasian Language Technology Association', pages: '32–42', publisher: 'Australasian Language Technology Association', url: 'https://aclanthology.org/2020.alta-1.4/' }),
  R({ key: 'chen1999', kind: 'article', authors: 'Chen, S. F.; Goodman, J.', year: 1999, title: 'An empirical study of smoothing techniques for language modeling', source: 'Computer Speech & Language', volume: '13', issue: '4', pages: '359–394', doi: '10.1006/csla.1999.0128', checked: false }),
  R({ key: 'enfsi2015', kind: 'report', authors: 'European Network of Forensic Science Institutes', cite: 'ENFSI', year: 2015, title: 'ENFSI guideline for evaluative reporting in forensic science', url: 'https://enfsi.eu/docfile/enfsi-guideline-for-evaluative-reporting-in-forensic-science/' }),
  R({ key: 'evett1998', kind: 'article', authors: 'Evett, I. W.', year: 1998, title: 'Towards a uniform framework for reporting opinions in forensic science casework', source: 'Science & Justice', volume: '38', issue: '3', pages: '198–202', doi: '10.1016/S1355-0306(98)72105-7' }),
  R({ key: 'evert2017', kind: 'article', authors: 'Evert, S.; Proisl, T.; Jannidis, F.; Reger, I.; Pielström, S.; Schöch, C.; Vitt, T.', year: 2017, title: 'Understanding and explaining Delta measures for authorship attribution', source: 'Digital Scholarship in the Humanities', volume: '32', issue: 'Suppl. 2', pages: 'ii4–ii16', doi: '10.1093/llc/fqx023' }),
  R({ key: 'fawcett2006', kind: 'article', authors: 'Fawcett, T.', year: 2006, title: 'An introduction to ROC analysis', source: 'Pattern Recognition Letters', volume: '27', issue: '8', pages: '861–874', doi: '10.1016/j.patrec.2005.10.010' }),
  R({ key: 'grant2022', kind: 'book', authors: 'Grant, T.', year: 2022, title: 'The idea of progress in forensic authorship analysis', publisher: 'Cambridge University Press', doi: '10.1017/9781108974714', series: 'Elements in Forensic Linguistics' }),
  R({ key: 'halvani2021', kind: 'chapter', authors: 'Halvani, O.; Graner, L.', year: 2021, title: 'POSNoise: An effective countermeasure against topic biases in authorship analysis', source: 'Proceedings of the 16th International Conference on Availability, Reliability and Security (ARES 2021)', pages: 'Article 47', publisher: 'Association for Computing Machinery', doi: '10.1145/3465481.3470050', checked: false }),
  R({ key: 'ishihara2014', kind: 'article', authors: 'Ishihara, S.', year: 2014, title: 'A likelihood ratio-based evaluation of strength of authorship attribution evidence in SMS messages using N-grams', source: 'International Journal of Speech, Language and the Law', volume: '21', issue: '1', pages: '23–49', doi: '10.1558/ijsll.v21i1.23' }),
  R({ key: 'ishihara2017', kind: 'article', authors: 'Ishihara, S.', year: 2017, title: 'Strength of linguistic text evidence: A fused forensic text comparison system', source: 'Forensic Science International', volume: '278', pages: '184–197', doi: '10.1016/j.forsciint.2017.06.040' }),
  R({ key: 'ishihara2021', kind: 'article', authors: 'Ishihara, S.', year: 2021, title: 'Score-based likelihood ratios for linguistic text evidence with a bag-of-words model', source: 'Forensic Science International', volume: '327', pages: 'Article 110980', doi: '10.1016/j.forsciint.2021.110980' }),
  R({ key: 'klimt2004', kind: 'chapter', authors: 'Klimt, B.; Yang, Y.', year: 2004, title: 'The Enron corpus: A new dataset for email classification research', source: 'Machine learning: ECML 2004 (Lecture Notes in Computer Science, Vol. 3201)', pages: '217–226', publisher: 'Springer', doi: '10.1007/978-3-540-30115-8_22' }),
  R({ key: 'kneser1995', kind: 'chapter', authors: 'Kneser, R.; Ney, H.', year: 1995, title: 'Improved backing-off for M-gram language modeling', source: '1995 International Conference on Acoustics, Speech, and Signal Processing (ICASSP-95)', volume: '1', pages: '181–184', publisher: 'IEEE', doi: '10.1109/ICASSP.1995.479394', checked: false }),
  R({ key: 'madsen2005', kind: 'chapter', authors: 'Madsen, R. E.; Kauchak, D.; Elkan, C.', year: 2005, title: 'Modeling word burstiness using the Dirichlet distribution', source: 'Proceedings of the 22nd International Conference on Machine Learning (ICML 2005)', pages: '545–552', publisher: 'Association for Computing Machinery', doi: '10.1145/1102351.1102420', checked: false }),
  R({ key: 'marquis2016', kind: 'article', authors: 'Marquis, R.; Biedermann, A.; Cadola, L.; Champod, C.; Gueissaz, L.; Massonnet, G.; Mazzella, W. D.; Taroni, F.; Hicks, T.', year: 2016, title: 'Discussion on how to implement a verbal scale in a forensic laboratory: Benefits, pitfalls and suggestions to avoid misunderstandings', source: 'Science & Justice', volume: '56', issue: '5', pages: '364–370', doi: '10.1016/j.scijus.2016.05.009' }),
  R({ key: 'martin1997', kind: 'chapter', authors: 'Martin, A.; Doddington, G.; Kamm, T.; Ordowski, M.; Przybocki, M.', year: 1997, title: 'The DET curve in assessment of detection task performance', source: 'Proceedings of the 5th European Conference on Speech Communication and Technology (Eurospeech 1997)', pages: '1895–1898', publisher: 'ISCA', doi: '10.21437/Eurospeech.1997-504' }),
  R({ key: 'martire2013', kind: 'article', authors: 'Martire, K. A.; Kemp, R. I.; Watkins, I.; Sayle, M. A.; Newell, B. R.', year: 2013, title: 'The expression and interpretation of uncertain forensic science evidence: Verbal equivalence, evidence strength, and the weak evidence effect', source: 'Law and Human Behavior', volume: '37', issue: '3', pages: '197–207', doi: '10.1037/lhb0000027' }),
  R({ key: 'meuwly2017', kind: 'article', authors: 'Meuwly, D.; Ramos, D.; Haraksim, R.', year: 2017, title: 'A guideline for the validation of likelihood ratio methods used for forensic evidence evaluation', source: 'Forensic Science International', volume: '276', pages: '142–153', doi: '10.1016/j.forsciint.2016.03.048' }),
  R({ key: 'minka2000', kind: 'report', authors: 'Minka, T. P.', year: 2000, title: 'Estimating a Dirichlet distribution', publisher: 'Massachusetts Institute of Technology', url: 'https://tminka.github.io/papers/dirichlet/', checked: false }),
  R({ key: 'morrison2011', kind: 'article', authors: 'Morrison, G. S.', year: 2011, title: 'Measuring the validity and reliability of forensic likelihood-ratio systems', source: 'Science & Justice', volume: '51', issue: '3', pages: '91–98', doi: '10.1016/j.scijus.2011.03.002' }),
  R({ key: 'morrison2013', kind: 'article', authors: 'Morrison, G. S.', year: 2013, title: 'Tutorial on logistic-regression calibration and fusion: Converting a score to a likelihood ratio', source: 'Australian Journal of Forensic Sciences', volume: '45', issue: '2', pages: '173–197', doi: '10.1080/00450618.2012.733025' }),
  R({ key: 'morrison2016', kind: 'article', authors: 'Morrison, G. S.; Enzinger, E.', year: 2016, title: 'What should a forensic practitioner’s likelihood ratio be?', source: 'Science & Justice', volume: '56', issue: '5', pages: '374–379', doi: '10.1016/j.scijus.2016.05.007' }),
  R({ key: 'morrison2018', kind: 'article', authors: 'Morrison, G. S.; Enzinger, E.', year: 2018, title: 'Score based procedures for the calculation of forensic likelihood ratios – Scores should take account of both similarity and typicality', source: 'Science & Justice', volume: '58', issue: '1', pages: '47–58', doi: '10.1016/j.scijus.2017.06.005' }),
  R({ key: 'morrison2021', kind: 'article', authors: 'Morrison, G. S.; Enzinger, E.; Hughes, V.; Jessen, M.; Meuwly, D.; Neumann, C.; Planting, S.; Thompson, W. C.; van der Vloed, D.; Ypma, R. J. F.; Zhang, C.; Anonymous, A.; Anonymous, B.', year: 2021, title: 'Consensus on validation of forensic voice comparison', source: 'Science & Justice', volume: '61', issue: '3', pages: '299–309', doi: '10.1016/j.scijus.2021.02.002' }),
  R({ key: 'morrison2025', kind: 'article', authors: 'Morrison, G. S.; Bali, A. S.; Martire, K. A.; Grady, R. H.; Thompson, W. C.', year: 2025, title: 'What is the best way to present likelihood ratios? A review of past research and recommendations for future research', source: 'Science & Justice', volume: '65', issue: '6', pages: 'Article 101342', doi: '10.1016/j.scijus.2025.101342' }),
  R({ key: 'mosteller1964', kind: 'book', authors: 'Mosteller, F.; Wallace, D. L.', year: 1964, title: 'Inference and disputed authorship: The Federalist', publisher: 'Addison-Wesley' }),
  R({ key: 'nini2023', kind: 'book', authors: 'Nini, A.', year: 2023, title: 'A theory of linguistic individuality for authorship analysis', publisher: 'Cambridge University Press', doi: '10.1017/9781108974851', series: 'Elements in Forensic Linguistics' }),
  R({ key: 'nini2024', kind: 'article', authors: 'Nini, A.; Halvani, O.; Graner, L.; Titze, S.; Gherardi, V.; Ishihara, S.', year: 2026, title: 'Grammar as a behavioral biometric: Using cognitively motivated grammar models for authorship verification', source: 'Humanities and Social Sciences Communications', volume: '13', pages: 'Article 455', doi: '10.1057/s41599-025-06340-3', free: 'https://arxiv.org/abs/2403.08462', note: 'First circulated in 2024 as the arXiv preprint “Authorship verification based on the likelihood ratio of grammar models” (arXiv:2403.08462).' }),
  R({ key: 'robertson2016', kind: 'book', authors: 'Robertson, B.; Vignaux, G. A.; Berger, C. E. H.', year: 2016, title: 'Interpreting evidence: Evaluating forensic science in the courtroom', edition: '2nd', publisher: 'Wiley', doi: '10.1002/9781118492475' }),
  R({ key: 'salton1988', kind: 'article', authors: 'Salton, G.; Buckley, C.', year: 1988, title: 'Term-weighting approaches in automatic text retrieval', source: 'Information Processing & Management', volume: '24', issue: '5', pages: '513–523', doi: '10.1016/0306-4573(88)90021-0' }),
  R({ key: 'silverman1986', kind: 'book', authors: 'Silverman, B. W.', year: 1986, title: 'Density estimation for statistics and data analysis', publisher: 'Chapman and Hall', addendum: 'Reprinted by Routledge in 2018 (https://doi.org/10.1201/9781315140919).' }),
  R({ key: 'stamatatos2009', kind: 'article', authors: 'Stamatatos, E.', year: 2009, title: 'A survey of modern authorship attribution methods', source: 'Journal of the American Society for Information Science and Technology', volume: '60', issue: '3', pages: '538–556', doi: '10.1002/asi.21001' }),
  R({ key: 'stamatatos2017', kind: 'chapter', authors: 'Stamatatos, E.', year: 2017, title: 'Authorship attribution using text distortion', source: 'Proceedings of the 15th Conference of the European Chapter of the Association for Computational Linguistics: Volume 1, Long Papers', pages: '1138–1149', publisher: 'Association for Computational Linguistics', doi: '10.18653/v1/E17-1107' }),
  R({ key: 'thompson1987', kind: 'article', authors: 'Thompson, W. C.; Schumann, E. L.', year: 1987, title: 'Interpretation of statistical evidence in criminal trials: The prosecutor’s fallacy and the defense attorney’s fallacy', source: 'Law and Human Behavior', volume: '11', issue: '3', pages: '167–187', doi: '10.1007/BF01044641' }),
  R({ key: 'tippett1968', kind: 'article', authors: 'Tippett, C. F.; Emerson, V. J.; Fereday, M. J.; Lawton, F.; Richardson, A.; Jones, L. T.; Lampert, S. M.', year: 1968, title: 'The evidential value of the comparison of paint flakes from sources other than vehicles', source: 'Journal of the Forensic Science Society', volume: '8', issue: '2–3', pages: '61–65', doi: '10.1016/S0015-7368(68)70442-4' }),
  R({ key: 'zadrozny2002', kind: 'chapter', authors: 'Zadrozny, B.; Elkan, C.', year: 2002, title: 'Transforming classifier scores into accurate multiclass probability estimates', source: 'Proceedings of the Eighth ACM SIGKDD International Conference on Knowledge Discovery and Data Mining', pages: '694–699', publisher: 'Association for Computing Machinery', doi: '10.1145/775047.775151' }),
].map((r) => [r.key, r]));

/* ---------------------------------------------------------------- APA 7 ---- */

const person = ([sur, ini]: [string, string]) => (ini ? `${sur}, ${ini}` : sur);

/** APA reference-list author element: up to 20 names, "&" before the last. */
export function apaAuthors(r: Reference): string {
  const a = r.authors.map(person);
  if (a.length === 1) return a[0];
  if (a.length <= 20) return `${a.slice(0, -1).join(', ')}, & ${a[a.length - 1]}`;
  return `${a.slice(0, 19).join(', ')}, … ${a[a.length - 1]}`;
}

/** APA in-text citation, narrative form without the year: "Ishihara", "Carne & Ishihara", "Nini et al.". */
export function citeNames(r: Reference): string {
  if (r.cite) return r.cite;
  const s = r.authors.map(([sur]) => sur);
  return s.length === 1 ? s[0] : s.length === 2 ? `${s[0]} & ${s[1]}` : `${s[0]} et al.`;
}
export const citeShort = (r: Reference) => `${citeNames(r)} (${r.year})`;

export const doiUrl = (r: Reference) => (r.doi ? `https://doi.org/${r.doi}` : undefined);
/** The main link to the work: its DOI, else its URL. */
export const refLink = (r: Reference) => doiUrl(r) ?? r.url;

/** One run of text in a reference; `i` marks italics. */
export interface Seg { t: string; i?: boolean }

const pagesText = (p: string) => (p.startsWith('Article') ? p : `pp. ${p}`);
const end = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);

/** The reference as APA 7 segments (without the link). */
export function apaSegments(r: Reference): Seg[] {
  const out: Seg[] = [{ t: `${end(apaAuthors(r))} (${r.year}). ` }];
  const ed = r.edition ? ` (${r.edition} ed.)` : '';
  switch (r.kind) {
    case 'article': {
      out.push({ t: `${end(r.title)} ` }, { t: `${r.source}, ${r.volume ?? ''}`.replace(/, $/, ''), i: true });
      out.push({ t: `${r.issue ? `(${r.issue})` : ''}${r.pages ? `, ${r.pages.replace(/^Article /, 'Article ')}` : ''}.` });
      break;
    }
    case 'book':
      out.push({ t: r.title, i: true }, { t: `${ed}.${r.series ? ` ${end(r.series)}` : ''} ${r.publisher ? end(r.publisher) : ''}`.trimEnd() });
      break;
    case 'chapter':
      out.push({ t: `${end(r.title)} In ` }, { t: r.source ?? '', i: true }, { t: `${r.pages ? ` (${pagesText(r.pages)})` : ''}.${r.publisher ? ` ${end(r.publisher)}` : ''}` });
      break;
    case 'report':
      out.push({ t: r.title, i: true }, { t: '.' });
      break;
    default:
      out.push({ t: r.title, i: true }, { t: '.' });
  }
  if (r.addendum) out.push({ t: ` ${r.addendum}` });
  return out;
}

/** Plain-text (or Markdown) APA reference, with the DOI or URL. */
export function formatReference(r: Reference, style: 'text' | 'markdown' = 'text'): string {
  const body = apaSegments(r).map((s) => (s.i && style === 'markdown' ? `*${s.t}*` : s.t)).join('');
  const link = refLink(r);
  return link ? `${body} ${link}` : body;
}

/* ------------------------------------------------------ citations in prose ---- */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Finds author–year citations in running text, as written in the knowledge base:
 * "Ishihara (2017)", "Ishihara 2021", "Carne & Ishihara (2020)", "Brümmer & du Preez 2006",
 * "Morrison et al. 2021", "Mosteller and Wallace (1964)". Only works in REFERENCES match.
 * Returns matches with the reference key, in text order.
 */
export function findCitations(text: string): { start: number; end: number; key: string }[] {
  const out: { start: number; end: number; key: string }[] = [];
  for (const r of Object.values(REFERENCES)) {
    if (typeof r.year !== 'number') continue;
    const s = r.cite ? [esc(r.cite)] : r.authors.map(([sur]) => esc(sur));
    const names = s.length === 1 ? s[0] : s.length === 2 ? `${s[0]}\\s+(?:&|and)\\s+${s[1]}` : `${s[0]}\\s+et\\s+al\\.`;
    // The year the work is cited by in the text: the published year, or the key's year (preprint cited earlier).
    const years = [...new Set([String(r.year), r.key.match(/\d{4}/)?.[0]].filter(Boolean))].join('|');
    const re = new RegExp(`(?<![\\p{L}])${names},?\\s+(?:\\((?:${years})\\)|(?:${years}))(?![\\d])`, 'gu');
    for (const m of text.matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length, key: r.key });
  }
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  return out.filter((m, i) => i === 0 || m.start >= out[i - 1].end);
}
