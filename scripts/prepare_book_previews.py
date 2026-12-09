"""Export only the approved excerpts and full contents; keep paid PDFs outside Git."""
from argparse import ArgumentParser
from pathlib import Path
import json
import re

import fitz
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def prepare(source_dir):
    books = json.loads((ROOT / 'data/books.json').read_text())
    contents_text = {}
    for book in books:
        source = fitz.open(source_dir / book['source'])
        if len(book['preview_pages']) != 3:
            raise ValueError('A reading sample must contain exactly three pages')
        if set(book['preview_pages']) & set(book['contents_pages']):
            raise ValueError('Reading samples must be separate from the contents')
        for folder, key, filename in [('previews', 'preview_pages', 'sample.pdf'),
                                      ('contents', 'contents_pages', 'contents.pdf')]:
            output = ROOT / 'dist/assets' / folder / book['id']
            output.mkdir(parents=True, exist_ok=True)
            extract = fitz.open()
            for number, index in enumerate(book[key], 1):
                if index < 0 or index >= len(source):
                    raise ValueError(f'{book["id"]}: invalid PDF page {index}')
                extract.insert_pdf(source, from_page=index, to_page=index, links=False)
                pix = source[index].get_pixmap(matrix=fitz.Matrix(1.7, 1.7), alpha=False)
                image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
                image.save(output / f'{number}.webp', quality=88, method=6)
            extract.set_metadata({'title': f'{book["title"]} - {folder}', 'author': 'Zirka Hermit'})
            extract.save(output / filename, garbage=4, deflate=True)
            extract.close()
        text = '\n\n'.join(source[i].get_text(sort=True) for i in book['contents_pages'])
        contents_text[book['id']] = re.sub(r'(?:\s*\.){3,}\s*', ' ', text).strip()
        source.close()
        print(f'{book["id"]}: 3 interior pages; {len(book["contents_pages"])} complete contents pages')
    (ROOT / 'data/book-contents.json').write_text(
        json.dumps(contents_text, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', required=True, type=Path)
    prepare(parser.parse_args().source_dir.resolve())
