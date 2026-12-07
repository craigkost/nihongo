"""Extract Japanese readings and English meanings from KANJIDIC2."""
import argparse
import gzip
import json
from pathlib import Path
from xml.etree import ElementTree

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path, help='EDRDG kanjidic2.xml.gz or kanjidic2.xml')
args = parser.parse_args()
output = Path(__file__).resolve().parent.parent / 'public/data/kanjidic.json'
opener = gzip.open if args.source.suffix == '.gz' else open
with opener(args.source, 'rb') as source:
    tree = ElementTree.parse(source).getroot()

entries = {}
for entry in tree.findall('character'):
    character = entry.findtext('literal')
    if not character:
        continue
    readings = entry.findall('./reading_meaning/rmgroup/reading')
    meanings = entry.findall('./reading_meaning/rmgroup/meaning')
    on = list(dict.fromkeys(el.text for el in readings if el.text and el.get('r_type') == 'ja_on'))
    kun = list(dict.fromkeys(el.text.replace('.', '') for el in readings if el.text and el.get('r_type') == 'ja_kun'))
    definitions = list(dict.fromkeys(el.text for el in meanings if el.text and el.get('m_lang', 'en') == 'en'))
    if on or kun or definitions:
        entries[character] = {'on': on, 'kun': kun, 'meanings': definitions}

output.write_text(json.dumps(entries, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(f'{len(entries):,} character entries; KANJIDIC2 date {tree.findtext("header/date_of_creation")}')
