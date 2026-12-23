"""產生後台查重音用的字典檔 public/accents/（平常不用執行，要更新字典時才跑）。

資料來自兩份開放授權的日文辭典，都是 PyPI 套件裡的 sys.dic：
  - unidic-lite：UniDic，重音可靠，但幾乎沒有「図書館」這類複合詞
  - pyopenjtalk-plus：Open JTalk 的辭典，補上 UniDic 沒有的詞，準確度較低，所以標上「?」

用法：
  pip download --no-deps --no-binary :all: --no-build-isolation unidic-lite   # 解開 tar.gz
  pip download --no-deps pyopenjtalk-plus                                     # 解開 whl（zip）
  python3 scripts/build-accents.py <unidic_lite/dicdir> <pyopenjtalk/dictionary> <pyopenjtalk-plus 的 LICENSE.md>

輸出：依讀音的第一個假名分檔，檔名是它的 Unicode 編號（お → 304a.txt）。
一行一個讀音，後面接寫法和重音，用 Tab 分開；有好幾種重音時用逗號：
  おおみそか<Tab>大晦日<Tab>3<Tab>大みそか<Tab>3
"""
import csv
import re
import shutil
import struct
import sys
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'public' / 'accents'
POS = {'名詞', '代名詞', '動詞', '形容詞', '形状詞', '副詞', '連体詞', '接続詞', '感動詞'}
READING = re.compile(r'^[ぁ-ゖー]{1,12}$')
KANJI = re.compile(r'[一-龥々]')


def to_hiragana(text):
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in text)


def features(path):
    """MeCab 的 sys.dic：標頭 72 bytes，接著雙陣列、詞條，最後是用 NUL 分開的 CSV 特徵。"""
    data = path.read_bytes()
    header = struct.unpack('<10I', data[:40])
    double_array, tokens, size = header[6:9]
    start = 72 + double_array + tokens
    return csv.reader(line for line in data[start:start + size].decode('utf-8').split('\0') if line)


def add(entries, word, reading, accents):
    reading = to_hiragana(reading)
    if not READING.match(reading) or '\t' in word:
        return
    known = entries[(reading, word)]
    known.extend(a for a in accents if a.isdigit() and int(a) <= len(reading) and a not in known)


def read_unidic(path):
    entries = defaultdict(list)
    for f in features(path):
        dictionary_form = len(f) > 23 and f[8] == f[10] and (f[5] == '*' or f[5].startswith('終止形-一般'))
        if dictionary_form and f[0] in POS and not f[4].startswith('文語') and f[2] != '人名':
            add(entries, f[8], f[17], f[23].split(','))
    return entries


def read_openjtalk(path):
    entries = defaultdict(list)
    for f in features(path):
        # 重音欄是「重音/拍數」；有冒號的是好幾個詞連在一起
        if len(f) > 9 and f[0] in POS and f[1] != '固有名詞' and f[5] in ('*', '基本形') and re.match(r'^\d+/\d+$', f[9]):
            add(entries, f[6], f[7], [f[9].split('/')[0]])
    return entries


def main(unidic_dir, openjtalk_dir, openjtalk_license):
    unidic = read_unidic(Path(unidic_dir) / 'sys.dic')
    openjtalk = read_openjtalk(Path(openjtalk_dir) / 'sys.dic')

    lines = defaultdict(lambda: defaultdict(list))
    for (reading, word), accents in sorted(unidic.items()):
        if accents:
            lines[reading[0]][reading] += [word, ','.join(accents)]
    extra = 0
    for (reading, word), accents in sorted(openjtalk.items()):
        if accents and KANJI.search(word) and not unidic.get((reading, word)):
            lines[reading[0]][reading] += [word, '?' + ','.join(accents)]
            extra += 1

    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    for kana, readings in lines.items():
        text = ''.join('\t'.join([reading, *words]) + '\n' for reading, words in sorted(readings.items()))
        (OUT / f'{ord(kana):x}.txt').write_text(text, encoding='utf-8')
    notices = [
        '這個資料夾的重音資料整理自 UniDic（unidic-lite）與 Open JTalk 辭典（pyopenjtalk-plus），以下是它們的授權聲明。',
        (Path(unidic_dir) / 'BSD').read_text(encoding='utf-8'),
        (Path(openjtalk_dir) / 'COPYING').read_text(encoding='utf-8'),
        Path(openjtalk_license).read_text(encoding='utf-8'),
    ]
    (OUT / 'LICENSE.txt').write_text('\n\n----------------------------------------\n\n'.join(notices), encoding='utf-8')
    print(f'UniDic {len(unidic)} 筆，Open JTalk 補充 {extra} 筆，{len(lines)} 個檔案')


if __name__ == '__main__':
    main(*sys.argv[1:4])
