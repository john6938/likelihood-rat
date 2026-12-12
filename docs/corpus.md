# Corpora

## Built-in: Enron sent email

**Source.** CMU Enron Email Dataset, release of 7 May 2015 (https://www.cs.cmu.edu/~enron/; Klimt & Yang 2004). The corpus is public: it was released by the US Federal Energy Regulatory Commission. The raw tarball (`corpus-raw/enron_mail_20150507.tar.gz`, about 423 MB) is git-ignored. `public/corpus/enron.json` (5.4 MB, about 2 MB compressed) is built from it by `scripts/build_enron.py` (`npm run corpus`).

**Procedure.**
1. Read only each mailbox owner's sent folders: `sent`, `_sent_mail` and `sent_items`.
2. Keep only emails whose `From` address is the owner's, taken as the mailbox's most common sender. This drops mail sent from other accounts. In three mailboxes the most common sender is an assistant (see *Names and assistants* below).
3. Cut quoted and forwarded text at the first reply or forward marker, and drop emails under 5 words and exact duplicates.
4. Mask email addresses, URLs and phone numbers as `[EMAIL]`, `[URL]` and `[PHONE]`.
5. Record a display name for each author: the most common name in the `X-From` header of the emails kept, normalised to "First Last" (middle initials and notes in brackets removed). The mailbox name, such as `ward-k`, stays as the stable identifier that is saved in configurations and exports; the interface shows the name.
6. Join each author's emails in date order and cut them into consecutive 500-word documents. Keep authors with at least 4 documents. Cap at 20 documents, chosen evenly spaced in time.

**Result.** The builder read 125,683 emails and kept 67,269. It dropped:
- 23,538 duplicates;
- 25,506 emails that were too short;
- 9,370 emails not written by the owner.

That gives 120 authors and 1,843 documents. 28 authors had too little text. With the default 70/20/10 split and seed 20261211, the authors divide into 84 training, 24 calibration and 12 test authors.

**Names and assistants.** Because only the most common sender address in a mailbox is kept, the author is whoever actually sent the mail, which is not always the mailbox owner. Three mailboxes are written by assistants, and Likelihood-rat names them accordingly:
- `lay-k` is Rosalee Fleming, not Kenneth Lay;
- `skilling-j` is Sherri Sera, not Jeffrey Skilling;
- `whalley-l` is Liz Taylor.

**Known limitations.**
- **Register:** corporate email in American English, c. 1999–2002. Results do not transfer to other registers.
- **Topic:** the topic varies by author's job, such as trading, legal or regulatory work. Character and word n-grams pick this up as well as style. Decision 6 offers topic masking, and a rule flags this risk.
- **Quoted text:** some notices pasted into an email without a reply or forward marker remain as the sender's text.
- **Documents:** a 500-word document is several emails joined together, not a single message.
- **Test set:** 12 test authors make for wide uncertainty. Use the bootstrap intervals.

## Your own corpus

See the user guide for the accepted formats. Parsing happens in the browser (`src/corpus/upload.ts`):
- Text must be valid UTF-8; any other encoding is refused with a message.
- Files whose author cannot be determined are refused, with an explanation.
- `__MACOSX` folders, hidden files and `truth.txt` are ignored.
- Warnings are given when there are:
  - fewer than 20 authors;
  - authors with a single text;
  - texts under 200 words.

Limits: 50 MB in total, 5,000 files and 2 MB per file. Uploaded texts are kept only in memory. They are not saved with the configuration, and they are discarded when the tab closes or **Clear** is pressed.

## Simulated corpora

`src/engine/simulate.ts` draws:
- a population profile shaped like Zipf's law over *F* features;
- each author's profile from Dirichlet(α·p), where larger α makes authors more alike;
- each document's profile from Dirichlet(β·θ), where larger β makes an author's documents more alike;
- counts from Poisson(L·θ), where L is the document length.

All parameters and the seed are in the configuration. Simulated results describe the model's assumptions, not real language.
