# Kizami

A phone-first Japanese vocabulary and grammar trainer. Study readings, produce written forms, or answer aloud and swipe to grade. Progress is stored in IndexedDB on the device. Export a JSON backup from Settings to move it to another browser.

## Run locally

```sh
npm ci
npm run dev
```

Vite listens on the LAN. Open the network address shown by Vite from a phone on the same Wi-Fi. To test installation and offline use, run a production build and serve it over HTTPS or on localhost. Browsers require a secure context for service workers.

```sh
npm run build
npm exec vite preview -- --host
```

To test the project:

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an installed Chromium instead. The touch tests use Chromium's DevTools Protocol.

## Learning data

The app ships 8,032 vocabulary entries from [open-anki-jlpt-decks](https://github.com/jamsinclair/open-anki-jlpt-decks) (MIT), based on Jonathan Waller's JLPT lists. Stroke paths are adapted from [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel and contributors (CC BY-SA 3.0). JLPT levels are community estimates.

```sh
npm run data -- /path/to/open-anki-jlpt-decks/src
node scripts/build-kanji.mjs /path/to/kanjivg
```

The bundled grammar collection contains 175 original grammar points with two cloze exercises each across all five levels. It is a starter curriculum and does not yet cover the PRD's full grammar inventory.

## Example sentences

[Kizami's attributed example pairs](https://tatoeba.org/en/downloads) come from Tatoeba's Japanese indices and detailed Japanese and English sentence exports under CC BY 2.0 FR. Existing custom examples take priority. To regenerate, put `jpn_indices.tar.bz2`, `jpn_sentences_detailed.tsv.bz2`, and `eng_sentences_detailed.tsv.bz2` in an exports folder and run:

```sh
python3 scripts/import-tatoeba.py /path/to/exports
```

## Kanji

**Browse → Kanji** groups characters by the earliest level where they appear in Kizami’s JLPT words. Each character has its own drawing progress, included in browser backups. Readings and English meanings are adapted from EDRDG’s [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [data attribution](public/data/kanjidic-LICENSE.txt).

To regenerate the reading and meaning data from the official XML export:

```sh
python3 scripts/import-kanjidic.py /path/to/kanjidic2.xml.gz
```

## Daily vocabulary

In **Browse → Daily**, select **Add word** to look up an existing entry or create one with a reading and meaning. You can also select **Add to Daily** on a vocabulary card. Daily entries share the original word's schedule across decks. New Daily words come before new JLPT words within your daily limit, and **Study now** starts a word immediately. Browser backups include the words and memberships you add.

Kana-only vocabulary is included by default. You can change this under **Settings → Study**.

## Add a custom deck

Create a JSON draft with `name`, optional `description` and `source`, and `words`. Each word has `e` (dictionary form), `r` (kana), `m` (English meaning), and an optional `example` with `jp` and `en`.

```sh
npm run deck -- add /path/to/draft.json
npm run deck -- check
npm run deck -- list
npm run deck -- show <id>
npm run deck -- remove <id>
```

The CLI reuses matching vocabulary and keeps existing IDs stable. Enable the new deck in Browse to study its words before JLPT vocabulary.

## GitHub Pages

Enable GitHub Actions as the source under the repository's **Settings → Pages**, then run **Deploy Kizami to GitHub Pages** from the **Actions** tab. The workflow builds for the repository's Pages URL, tests the app, and uploads only the production build. Eligible GitHub plans can use a private source repository. For a personal repository, the Pages site is public.
