# Kanji Learning — stroke order, meanings, on/kun, Pinyin and Hán Việt

A small static website for looking up the **2,136 Jōyō kanji**. For each kanji it shows:

- **Stroke order**: stroke count, radical, components, a numbered stroke-order diagram with an animation, step-by-step frames, and the English name of each stroke type.
- **English meanings**.
- **Readings compared side by side**: on'yomi (katakana + romaji), kun'yomi (hiragana + romaji, okurigana greyed), Mandarin **Hanyu Pinyin** with tone marks, and Sino-Vietnamese **Hán Việt**.
- **Common words**: 3–5 example words from JMdict priority entries, with kana, romaji and English.

Search by an English word (`mountain`, `to eat`, `water`), kanji, romaji (`gaku`), kana, pinyin, or Hán Việt. An English word shows the Japanese word, kana, and romaji from the Jōyō kanji glosses and the common JMdict words bundled with each kanji (about 9,700 words, not the whole dictionary). Each kanji in the result opens that kanji. Japanese input is unchanged. **Write** opens a handwriting pad (mouse, touch, or pen). Suggestions appear after each stroke and are not searched until you press Enter or Search. Tapping a suggestion adds that kanji to the box and clears the pad.

Handwriting runs in the browser. `hw.js` and `data/hw.bin` load the first time you open the pad. Shapes come from KanjiVG. Matching is stroke-order free and tolerates a few extra or missing strokes, following [KanjiCanvas](https://github.com/asdfjkl/kanjicanvas) © Dominik Klein (MIT).

Each kanji page has a **Components and structure** section: a coloured diagram, where each part sits, a decomposition tree, and — only when [Kanjium](https://github.com/mifunetoshiro/kanjium) (CC BY-SA 4.0) marks a phono-semantic compound — meaning and sound labels plus a sound family. Every part is a link to `#part/…` (for example `#part/言`), with the Jōyō kanji that contain it and common JMdict words. Structure files (`data/comp/`) load with the kanji; the part page (`data/part/`) loads when you open that link. Radical names come from Kanjium’s Kangxi table. Which kanji contain a part also uses [KRADFILE/RADKFILE](https://www.edrdg.org/krad/kradinf.html) (EDRDG, CC BY-SA). The Ask tab answers “what are the parts of 語” and “which kanji share 言” from the same files.

The **Ask** tab answers plain-English questions from the same dictionary (“fancy word for think”, “kanji related to water”, “reading sui”, “what does 語 mean”). It does not call a server or a language model. The thread is saved in this browser under `kanjiLookup.ask.v1` (separate from history and favorites) and can be cleared.

Speaker buttons next to each on'yomi, each kun'yomi, and each example sentence use the browser’s own speech synthesis (`ja-JP` when a Japanese voice is installed). They are omitted if the browser has no speech API.

Example sentences (1–2 per kanji, with furigana) load when you open a kanji or an Ask card (`data/ex/<codepoint>.json`), so they are not part of the first download. Most come from the Tanaka corpus; a few rare kanji have a short draft tagged “generated”.

Your **history** (one row per kanji, with the last time you opened it and how many times), **favorites** (★), **groups**, and quiz misses are stored together in this browser under `kanjiLookup.v1`. Nothing is dropped when the list grows. **Sign in with Google** keeps that library in your own Drive app data folder (`drive.appdata` only; there is no app server). This browser remembers that sign-in until you tap Sign out. Sync merges and is safe to repeat: each device keeps its own lookup count, and removals travel as tombstones. The transfer link, QR code, and JSON file are still there if you do not sign in. The **Quiz** tab deals 10 questions from your history and favorites.

Plain HTML, CSS and vanilla JavaScript. No build step, no frameworks. Light and dark themes, works on phones. Installed from Chrome (menu, Install app) it opens in its own window; a service worker keeps the app shell available offline and still checks the network first so updates show up on the next load.

Visits are counted with [GoatCounter](https://www.goatcounter.com/) (`kanji-lookup.goatcounter.com`) without cookies or personal data. Page views are the kanji (`/k/水`) or component (`/part/言`). Search text and Ask questions are never sent. Open the site once with `?me=1` to mark this browser as the owner (`localStorage` key `kanjiLookup.me`); those visits are prefixed `/me/` so they stay separate in the dashboard. `?me=0` turns that off.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly from disk will not work, because the data files are loaded with `fetch`.)

## Publish on GitHub Pages

Push this folder to the root of a repository, then in **Settings → Pages** choose *Deploy from a branch*, branch `main`, folder `/ (root)`. The site will be at `https://<username>.github.io/<repo>/`. A deep link to a kanji looks like `…/#学`.

## Files

| Path | What |
|---|---|
| `index.html`, `style.css`, `app.js` | The app |
| `data/kanji.json` | 2,136 entries: meanings, readings, pinyin, Hán Việt, radical, components, grade, old JLPT level, frequency, example words |
| `data/strokes/<hex>.json` | KanjiVG stroke paths and stroke types, one file per kanji (file name = Unicode code point in 5-digit hex) |
| `hw.js`, `data/hw.bin` | Handwriting pad and compact KanjiVG shapes, loaded only when Write is opened |
| `data/comp/<hex>.json` | Component tree, layout and sound/meaning labels for one kanji, loaded with the detail view |
| `data/part/<hex>.json` | One component’s page (`#part/…`): Jōyō kanji that contain it and common words |
| `data/ex/<hex>.json` | 1–2 example sentences, loaded on demand. `t` = Tanaka corpus, `g` = generated draft |

## Data notes and gaps

- Coverage: all 2,136 Jōyō kanji (KANJIDIC2 grades 1–6 and 8). Order of the default list = KANJIDIC2 newspaper frequency.
- JLPT levels in KANJIDIC2 are the **old** 4-level system (shown as "JLPT old 4 (≈N5)" etc.).
- Hán Việt: present for all 2,136. For 剝 and 𠮟 (missing in KANJIDIC2) the readings were taken from the KANJIDIC2 entries of their standard variants 剥 and 叱; the page says so.
- Pinyin: missing for 6 kokuji (Japanese-made characters with no Chinese reading): 込 枠 栃 峠 塀 匂. 𠮟 uses the pinyin of 叱.
- Kun'yomi: 359 kanji have none (on'yomi only), which is normal.
- Examples: priority (common) JMdict words are used first; when fewer than 3 exist, less common JMdict words fill in and are tagged "less common". 4 kanji have fewer than 3 examples (雰 劾 摯 朕).
- Hán Việt for some kokuji (e.g. 込 liêu, 匂 cái) is as given in KANJIDIC2.
- Stroke counts: 9 kanji (葛 賭 謎 牙 餅 餌 僅 遡 遜) are drawn by KanjiVG in a glyph form whose stroke count differs by one from KANJIDIC2's Jōyō count; the page notes this under the diagram.
- Romaji is generated in the browser from the kana (Hepburn-style, long vowels written as typed, e.g. がっこう → gakkou).

## Credits and licences

- **KANJIDIC2** and **JMdict** — © Electronic Dictionary Research and Development Group (EDRDG), used under the [EDRDG licence](https://www.edrdg.org/edrdg/licence.html), Creative Commons Attribution-ShareAlike 4.0. <https://www.edrdg.org/wiki/index.php/KANJIDIC_Project>, <https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project>
- **KanjiVG** — © Ulrich Apel and contributors, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). <https://kanjivg.tagaini.net>
- **Tanaka corpus / Tatoeba example sentences** — © Tanaka Yasuhito and Tatoeba contributors, [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/). <https://tatoeba.org>. The indexed B-line supplies furigana; where a word has no B-line reading, the reading is taken from the JMdict headword.
- Data files in `data/` are derived from the above (fields selected, pinyin converted to tone marks, Hán Việt lower-cased) and are shared under the same licences. See `LICENSE`.
