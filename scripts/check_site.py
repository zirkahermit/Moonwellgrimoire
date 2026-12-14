from pathlib import Path
from html.parser import HTMLParser
from html import unescape
from urllib.parse import urlparse, unquote
import json

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
errors=[]
merchant=json.loads((ROOT/'data/merchant.json').read_text())
private_seller_fields=[merchant['legalName'],merchant['legalName'].split(' - ')[0],merchant['organisationNumber']]
for asset in DIST.rglob('*'):
    if asset.is_file() and asset.suffix in {'.html','.json','.js','.mjs','.xml','.txt','.svg','.css'}:
        text=unescape(asset.read_text()).casefold()
        if any(value and value.casefold() in text for value in private_seller_fields):
            errors.append(f'{asset}: private seller identity in public assets')
class Links(HTMLParser):
    def __init__(self,path):
        super().__init__(); self.path=path
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag=='img' and 'alt' not in attrs: errors.append(f'{self.path}: image without alt')
        for key in ['href','src']:
            value=attrs.get(key,'')
            if not value.startswith('/') or value.startswith('//'):continue
            parsed=urlparse(value);target=DIST/unquote(parsed.path.lstrip('/'))
            if parsed.path.endswith('/'):target=target/'index.html'
            if not target.exists():errors.append(f'{self.path}: missing local target {value}')
for path in DIST.rglob('*.html'):
    text=path.read_text();Links(path).feed(text)
    if '<html lang="en">' not in text:errors.append(f'{path}: missing English language')
    if '—' in text:errors.append(f'{path}: em dash in copy')
    if '€49.97' in text or '€24.97' in text:errors.append(f'{path}: stale prices')
books=json.loads((ROOT/'data/books.json').read_text())
for b in books:
    if (DIST/b['source']).exists() or (DIST/'assets'/b['source']).exists():errors.append('Full paid book exposed')
    import fitz
    sample=fitz.open(DIST/'assets/previews'/b['id']/'sample.pdf')
    if len(sample)!=3:errors.append(f'{b["id"]}: wrong sample length')
    contents=fitz.open(DIST/'assets/contents'/b['id']/'contents.pdf')
    if len(contents)!=len(b['contents_pages']):errors.append(f'{b["id"]}: incomplete table of contents')
    if set(b['preview_pages']) & set(b['contents_pages']):errors.append(f'{b["id"]}: contents used as reading sample')
    for kind,count in [('previews',3),('contents',len(contents))]:
        for page in range(1,count+1):
            if not (DIST/f'assets/{kind}'/b['id']/f'{page}.webp').is_file():errors.append(f'{b["id"]}: missing {kind} image {page}')
allowed_pdfs={DIST/f'assets/{kind}'/b['id']/name for b in books for kind,name in [('previews','sample.pdf'),('contents','contents.pdf')]}
free_pdf=DIST/'assets/free/Moonwell-Grimoire-Practice-Pages.pdf'
allowed_pdfs.add(free_pdf)
if not free_pdf.is_file():
    errors.append('Missing free practice PDF')
else:
    free=fitz.open(free_pdf)
    if len(free)!=6:errors.append('Free practice PDF must have six pages')
    headings=['Begin with one subject.','Your study record.','Prepare the working.','Record what happened.','Know your materials.','Return to the week.']
    for i,page in enumerate(free):
        if i<6 and headings[i] not in page.get_text():errors.append(f'Free practice PDF: missing heading on page {i+1}')
        if 'moonwellgrimoire.com' not in page.get_text():errors.append(f'Free practice PDF: missing footer on page {i+1}')
        for block in page.get_text('blocks'):
            if not page.rect.contains(fitz.Rect(block[:4])):errors.append(f'Free practice PDF: clipped text on page {i+1}')
for path in DIST.rglob('*.pdf'):
    if path not in allowed_pdfs:errors.append(f'Unexpected public PDF: {path}')
catalog=json.loads((DIST/'catalog.json').read_text())
for b in catalog:
    if any(k in b for k in ['source','source_id','preview_pages','contents_pages']):errors.append('Private source metadata exposed in public catalog')
config=json.loads((DIST/'shop-config.json').read_text())
if config['livePromotion'] is not None:errors.append('A live promotion must remain inactive before an event')
if config['substackUrl']!='https://substack.com/@moonwellgrimoire':errors.append('Substack must use the user-confirmed English profile')
if config['youtubeUrl']!='https://www.youtube.com/@MoonwellGrimoire':errors.append('YouTube must use the user-confirmed channel')
import zipfile
asset_root=DIST/'assets/brand'
expected_pngs={"moonwell-logo-engraved.png":[1254,1254],"moonwell-icon-engraved.png":[1254,1254]}
for name,dimensions in expected_pngs.items():
    pix=fitz.Pixmap(asset_root/name)
    if [pix.width,pix.height]!=dimensions:errors.append(f'Wrong brand export dimensions: {name}')
if (asset_root/'moonwell-youtube-banner.png').stat().st_size>6_000_000:errors.append('YouTube banner exceeds 6 MB')
with zipfile.ZipFile(asset_root/'Moonwell-Grimoire-Brand-Kit.zip') as archive:
    if archive.testzip() is not None:errors.append('Corrupt brand archive')
    if set(archive.namelist())!={'README.txt','moonwell-logo-engraved.png','moonwell-logo-engraved.webp','moonwell-icon-engraved.png','moonwell-icon-engraved.webp'}:errors.append('Unexpected brand archive contents')
    for name in archive.namelist():
        if '/' in name or '..' in name:errors.append('Unsafe archive path')
        elif name!='README.txt' and archive.read(name)!=(asset_root/name).read_bytes():errors.append(f'Brand archive differs from asset: {name}')
for path in asset_root.glob('*.svg'):
    value=path.read_text()
    if '<script' in value or '<text' in value or 'href=' in value or 'url(http' in value:errors.append(f'External or non-outlined vector content: {path.name}')
if errors:raise SystemExit('\n'.join(errors))
print('All HTML links, images, English-language pages, prices, inactive promotion and protected paid PDFs checked.')
