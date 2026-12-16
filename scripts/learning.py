from html import escape as h
from urllib.parse import quote

def programme_path(p):
    return '/'+p['section']+'/'+p['id']+'/'

def overview(p):
    return f'<article class="programme-card"><p class="eyebrow">{h(p["format"])}</p><h3><a href="{programme_path(p)}">{h(p["title"])}</a></h3><p>{h(p["summary"])}</p><a class="text-link" href="{programme_path(p)}">See the planned lessons and a related book</a></article>'

def academy_page(programmes, philosophy, live, newsletter):
    masters=''.join(overview(p) for p in programmes if p['format']=='Masterclass')
    courses=''.join(overview(p) for p in programmes if p['format']=='Complete Course')
    return f'''<section class="container page-heading"><p class="eyebrow">LEARN ANCIENT ARTS · GROW SPIRITUALLY · PRACTISE MAGICK</p><h1>The Academy</h1><p>Prepare a ritual, study the cards or develop a regular spiritual practice with guidance from Zirka Hermit. The masterclasses and courses below are in preparation. Choose the subject you want to learn, then begin with a related book while the programme is being prepared.</p><span class="coming">In preparation</span><div class="buttons"><a class="button" href="/library/">Choose my book and start studying</a><a class="text-link" href="/newsletter/">Follow opening announcements</a></div><div class="academy-topics"><h2>Masterclasses</h2><div class="programme-grid">{masters}</div></div><div class="academy-topics"><h2>Complete Courses</h2><div class="programme-grid">{courses}</div></div><div class="academy-topics"><h2>Practical Workshops</h2><p>Bring the study to your workbench with projects in candles, incense, ink, oils, amulets and grimoire making.</p><a class="text-link" href="/workshops/">Explore the Workshops</a></div></section>{philosophy}{live}{newsletter}'''

def workshops_page(programmes, live):
    rows=''.join(overview(p) for p in programmes if p['section']=='workshops')
    return f'''<section class="container page-heading"><p class="eyebrow">PRACTISE MAGICK</p><h1>Practical Workshops</h1><p>Make ritual candles, blend incense or build the grimoire you want to work with. See the planned workshops below. Each project will include its materials, format, dates and price before enrolment opens. You can begin candle craft now with the complete English book.</p><span class="coming">In preparation</span><div class="buttons"><a class="button" href="/books/the-witchs-candle-craft/">Get The Witch’s Candle Craft · €19.97</a><a class="text-link" href="/newsletter/">Follow workshop announcements</a></div><figure class="workshop-photo"><img src="/assets/photos/herbal-pov-v2.webp" srcset="/assets/photos/herbal-pov-v2-640.webp 640w, /assets/photos/herbal-pov-v2.webp 1280w" sizes="(max-width:650px) 90vw, 75vw" alt="Illustrative workshop scene: Zirka’s hands preparing herbs at the workbench" width="1536" height="1024" loading="lazy"></figure><div class="programme-grid">{rows}</div></section>{live}'''

def programme_page(p, books, email, substack):
    focus=''.join('<li>'+h(item)+'</li>' for item in p['focus'])
    b=next(b for b in books if b['id']==p['book'])
    subject=quote('Moonwell programme: '+p['title'],safe='')
    contact='mailto:'+email+'?subject='+subject
    # Signup buttons are introduced only after the real form has been designed and tested.
    announcements=f'<a class="button secondary" href="{substack}" target="_blank" rel="noopener noreferrer">Follow programme announcements</a>'
    if p.get('formUrl'):
        raise ValueError('A programme form must be verified before its signup URL is enabled')
    return f'''<section class="container page-heading programme-page"><p class="breadcrumb"><a href="/{p["section"]}/">{'Academy' if p['section']=='academy' else 'Workshops'}</a> / {h(p['format'])}</p><p class="eyebrow">{h(p['format'])} · WITH ZIRKA HERMIT</p><h1>{h(p['title'])}</h1><p class="programme-summary">{h(p['summary'])}</p><span class="coming">In preparation</span><div class="programme-body"><section><h2>The planned focus</h2><p>{h(p['intro'])}</p><ul class="content-list">{focus}</ul></section><aside class="programme-notice"><h2>Before enrolment opens</h2><p>The programme is being prepared. Its final content, format, materials, dates and price will be announced before enrolment opens.</p><p>For now, follow Moonwell’s announcements or write with a question about this subject.</p>{announcements}<p><a class="text-link" href="{contact}">Ask about this programme</a></p></aside></div><section class="programme-reading"><p class="eyebrow">BEGIN YOUR STUDY TODAY</p><h2>Begin now with<br>a related book.</h2><p>Read the full contents and three actual pages of <em>{h(b['title'])}</em> to choose what you want to study now. The complete English PDF is €{b['priceCents']/100:.2f}, yours to download and keep after one payment. Your first paid purchase also includes the three welcome PDFs.</p><div class="buttons"><a class="button" href="/books/{b['slug']}/">Look inside {h(b['title'])}</a><button class="button secondary" data-add="{b['id']}" data-open-bag>Get the complete PDF · €{b['priceCents']/100:.2f}</button></div></section><p><a class="text-link" href="/{p["section"]}/">Return to {'the Academy' if p['section']=='academy' else 'the Workshops'}</a></p></section>'''
