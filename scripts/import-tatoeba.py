"""Build example pairs from Tatoeba's Japanese indices and detailed language exports."""
import argparse
import bz2
import json
import re
import tarfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'public/data'
APPROVED = {
    '切符|きっぷ': (142091, 272479),
    '間に合う|まにあう': (225775, 63113),
    'そろそろ|そろそろ': (204462, 41704),
    'アイスクリーム|アイスクリーム': (234693, 72069),
    '立ち寄る|たちよる': (111920, 291758),
}
INDEX_TOKEN = re.compile(r'^([^({\[~]+)(?:\(([^)]+)\))?(?:\[\d+\])?(?:\{([^}]+)\})?~?$')
STOP = set('a an the to of be in on at or and for with as by it do from one some someone something'.split())
IRREGULAR = dict(zip('ate eaten bought brought caught came drove eaten fell found gave gone got had heard held kept knew left lost made met paid read ran ran said saw seen sent spoke spoken stood took taken taught thought told went won wrote written'.split(),
                     'eat eat buy bring catch come drive eat fall find give go get have hear hold keep know leave lose make meet pay read run run say see see send speak speak stand take take teach think tell go win write write'.split()))


def forms(text):
    return [re.sub(r'\s+', '', s) for part in re.split(r'[;；,，、]', text)
            if (s := re.sub(r'\([^)]*\)|（[^）]*）|[～〜]', '', part).strip())]


def japanese(text):
    return unicodedata.normalize('NFKC', text).translate({
        value: value - 0x60 for value in range(0x30A1, 0x30F7)
    })


def stems(token):
    roots = {IRREGULAR.get(token, token)}
    for ending in ('ing', 'ed', 'es', 's'):
        if token.endswith(ending) and len(token) > len(ending) + 2:
            root = token[:-len(ending)]
            roots.update((root, root + 'e'))
            if len(root) > 3 and root[-1] == root[-2]:
                roots.add(root[:-1])
            if root.endswith('i'):
                roots.add(root[:-1] + 'y')
    return roots


def english(text):
    return [stems(token) for token in re.findall('[a-z]+', text.lower()) if token not in STOP and len(token) >= 3]


def score(glosses, translation):
    translated = set().union(*english(translation))
    # Each sense must provide a meaningful English match, with stronger
    # preference for the complete wording of phrases.
    return max((len(gloss) for gloss in glosses if all(token & translated for token in gloss)), default=0)


def load_sentences(folder, language, ids):
    path = folder / f'{language}_sentences_detailed.tsv.bz2'
    with bz2.open(path, 'rt', encoding='utf8') as rows:
        for line in rows:
            fields = line.rstrip('\r\n').split('\t')
            if len(fields) >= 4 and (sentence_id := int(fields[0])) in ids:
                yield sentence_id, (fields[2], '' if fields[3] in (r'\N', 'NULL') else fields[3])


def import_examples(folder):
    words = {}
    levels = {}
    for level in range(5, 0, -1):
        for word in json.loads((DATA / f'vocab-n{level}.json').read_text()):
            words[word['id']] = word
            levels[word['id']] = level
    for word in json.loads((DATA / 'words-custom.json').read_text()):
        words.setdefault(word['id'], word)
    existing = {entry['id'] for deck in json.loads((DATA / 'decks.json').read_text())['decks']
                for entry in deck['entries'] if entry.get('example')}
    by_head = defaultdict(dict)
    for word_id, word in words.items():
        for head in forms(word['e']):
            by_head[head][word_id] = set(map(japanese, forms(word['r'])))
    wanted = {}
    for word_id, word in words.items():
        if word_id in existing:
            continue
        wanted[word_id] = [parts for sense in re.split(r'[,;/]', re.sub(r'\([^)]*\)', '', word['m']))
                           if (parts := english(sense))]
    approved = {key: value for key, value in APPROVED.items() if key in wanted}
    candidates = defaultdict(set)
    with tarfile.open(folder / 'jpn_indices.tar.bz2') as archive:
        with archive.extractfile('jpn_indices.csv') as rows:
            for row in rows:
                jp, en, text = row.decode('utf8').rstrip('\r\n').split('\t', 2)
                pair = int(jp), int(en)
                for token in text.split():
                    match = INDEX_TOKEN.fullmatch(token)
                    if not match:
                        continue
                    head, reading, surface = match.groups()
                    if head not in by_head:
                        continue
                    matches = by_head[head]
                    if reading:
                        matches = {key: readings for key, readings in matches.items() if japanese(reading) in readings}
                    if len(matches) != 1:
                        continue
                    key = next(iter(matches))
                    if key not in wanted or (key in approved and approved[key] != pair):
                        continue
                    candidates[key].add((*pair, surface or head))
    jp_ids = {jp for rows in candidates.values() for jp, _, _ in rows}
    en_ids = {en for rows in candidates.values() for _, en, _ in rows}
    # Detailed exports include contributor names for attribution.
    japanese_rows = dict(load_sentences(folder, 'jpn', jp_ids))
    english_rows = dict(load_sentences(folder, 'eng', en_ids))
    output = {}
    for key, rows in candidates.items():
        best = None
        for jp_id, en_id, surface in rows:
            if jp_id not in japanese_rows or en_id not in english_rows:
                continue
            jp, jp_author = japanese_rows[jp_id]
            en, en_author = english_rows[en_id]
            if jp.count(surface) != 1 or not (7 <= len(jp) <= 38 and 12 <= len(en) <= 105):
                continue
            strength = score(wanted[key], en)
            if not strength and key not in approved:
                continue
            rank = (-strength, abs(len(jp) - 17), abs(len(en) - 38), jp_id, en_id, surface)
            if best is None or rank < best[0]:
                best = (rank, {'jp': jp, 'en': en, 'match': surface,
                               'source': {'jpId': jp_id, 'jpAuthor': jp_author, 'enId': en_id, 'enAuthor': en_author}})
        if best:
            output[key] = best[1]
    missing = approved.keys() - output.keys()
    if missing:
        raise ValueError(f'Approved examples missing from exports: {sorted(missing)}')
    print(f'{len(output):,} examples for {len(wanted):,} words without examples')
    print(dict(sorted(Counter(levels.get(key, 0) for key in output).items())))
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('exports', type=Path, help='Folder with jpn_indices.tar.bz2 and both detailed sentence exports')
    args = parser.parse_args()
    examples = import_examples(args.exports)
    (DATA / 'tatoeba-examples.json').write_text(json.dumps(examples, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + '\n')
