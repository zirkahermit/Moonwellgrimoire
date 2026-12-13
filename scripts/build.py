from pathlib import Path
from html import escape as h
import argparse, json, re
from seo import schema_script, PRIVATE_PATHS
from learning import programme_path, programme_page, academy_page, workshops_page
from sessions import sessions_page, sessions_teaser
from sales import gift_note, gifts_section, start_guide, recommended, book_sales, related_books, free_start, gifts_page, session_gifts_page

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
BOOKS = json.loads((ROOT / 'data/books.json').read_text())
DEITY_BUNDLES = json.loads((ROOT / 'data/deity-bundles.json').read_text())
CONFIG = json.loads((DIST / 'shop-config.json').read_text())
BRAND = json.loads((ROOT / 'data/brand.json').read_text())
MERCHANT = json.loads((ROOT / 'data/merchant.json').read_text())
TIKTOK = CONFIG['tiktokUrl']
SUBSTACK = CONFIG['substackUrl']
YOUTUBE = CONFIG['youtubeUrl']
EMAIL = BRAND['contactEmail']
parser = argparse.ArgumentParser()
parser.add_argument('--production', action='store_true')
PRODUCTION = parser.parse_args().production
ORIGIN = 'https://moonwellgrimoire.com' if PRODUCTION else 'https://moonwell-grimoire.stella-marrali.chatgpt.site'
ROBOTS = 'index,follow' if PRODUCTION else 'noindex,nofollow'
CONTENTS = json.loads((ROOT / 'data/book-contents.json').read_text())
ROUTES = []
PROGRAMMES = json.loads((ROOT / 'data/programmes.json').read_text())
SERVICES = json.loads((ROOT / 'data/services.json').read_text())
SESSION_CONFIG = json.loads((ROOT / 'data/session-config.json').read_text())
NOINDEX_PATHS = PRIVATE_PATHS | {'/404/'} | {programme_path(p) for p in PROGRAMMES}

MOON = '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="29" stroke="currentColor" stroke-width="1"/><path d="M39 9a23 23 0 1 0 16 32A24 24 0 0 1 39 9Z" fill="currentColor"/><circle cx="48" cy="16" r="1.6" fill="currentColor"/></svg>'
SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>'
BAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg>'
MENU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>'

def brand():
    return f'<a class="brand" href="/" aria-label="Moonwell Grimoire home">{MOON}<div class="brand-name">Moonwell<span>GRIMOIRE</span></div></a>'

def nav(current):
    links=[('library','LIBRARY'),('academy','ACADEMY'),('workshops','WORKSHOPS'),('sessions','SESSIONS')]
    items=''.join(f'<a href="/{slug}/"'+(' aria-current="page"' if current==slug else '')+f'>{label}</a>' for slug,label in links)
    return f'''<a href="#main" class="skip">Skip to content</a>
    <div class="announcement">{h(BRAND['positioning'])} · {h(BRAND['founderLabel'])}</div>
    <header class="site-header"><div class="container header-inner">{brand()}
    <nav class="nav" id="main-nav" aria-label="Main navigation">{items}</nav>
    <div class="header-actions"><button class="icon-button search-toggle" data-action="search" aria-label="Search the library">{SEARCH}</button>
    <button class="icon-button" data-action="bag" aria-label="Open book bag"><span class="bag-count" data-bag-count hidden>0</span>{BAG}</button>
    <button class="icon-button menu-button" data-action="menu" aria-label="Open navigation" aria-expanded="false" aria-controls="main-nav">{MENU}</button></div></div></header>'''

def footer():
    return f'''<footer class="site-footer"><div class="container"><div class="footer-main"><div class="footer-brand">{brand()}<p>{h(BRAND['positioning'])}<br>{h(BRAND['tagline'])}</p><a class="footer-email" href="mailto:{EMAIL}">{EMAIL}</a></div>
    <div><p class="footer-title">EXPLORE</p><div class="footer-links"><a href="/library/">Digital Library</a><a href="/academy/">Academy</a><a href="/workshops/">Practical Workshops</a><a href="/sessions/">Private Sessions</a><a href="/about/">Meet Zirka</a><a href="/contact/">Contact</a><a href="/my-library/">My books &amp; orders</a><a href="/practice-pages/">Free grimoire pages</a><a href="/gifts/">Gifts with your purchase</a></div></div>
    <div><p class="footer-title">KEEP IN TOUCH</p><div class="footer-links"><a href="{TIKTOK}" target="_blank" rel="noopener noreferrer">TikTok · @moonwellgrimoire</a><a href="{SUBSTACK}" target="_blank" rel="noopener noreferrer">Substack · @moonwellgrimoire</a><a href="{YOUTUBE}" target="_blank" rel="noopener noreferrer">YouTube · @MoonwellGrimoire</a><a href="/live/">Live sessions &amp; book offers</a></div></div></div>
    <div class="footer-bottom"><span>© 2026 Moonwell Grimoire. Founded by Zirka Hermit.</span><span><a href="/privacy/">Privacy &amp; browser storage</a> · <a href="/terms/">Purchase terms</a> · English digital editions</span></div></div></footer>'''

def modals():
    options=''.join(f'''<label class="bundle-option" data-collection="{b['collection']}"><input type="checkbox" name="bundle-book" value="{b['id']}"><img src="/assets/{b['cover']}" alt="" loading="lazy" width="1448" height="2048"><span>{h(b['title'])}</span></label>''' for b in BOOKS)
    return f'''<dialog id="bag-dialog" class="bag-dialog" aria-labelledby="bag-title"><div class="dialog-head"><h2 id="bag-title">Your book bag</h2><button class="icon-button close-icon" data-close aria-label="Close book bag">×</button></div><div class="bag-items" id="bag-items"></div><div class="bag-summary" id="bag-summary"></div></dialog>
    <dialog id="bundle-dialog" class="bundle-dialog" aria-labelledby="bundle-title"><div class="dialog-head"><h2 id="bundle-title">Choose your three books</h2><button class="icon-button close-icon" data-close aria-label="Close bundle selector">×</button></div><div class="dialog-body"><p class="bundle-instruction" id="bundle-instruction">Any three English PDF editions for <strong class="gold">€47.97</strong>. Pick the subjects you want to explore.</p><div class="bundle-options">{options}</div><div class="bundle-dialog-foot"><p class="bundle-progress" id="bundle-progress" aria-live="polite">0 of 3 books selected</p><button class="button" id="bundle-add" disabled>Add three-book bundle</button></div></div></dialog>
    <dialog id="search-dialog" class="search-dialog" aria-labelledby="search-title"><div class="dialog-head"><h2 id="search-title">Find your next book</h2><button class="icon-button close-icon" data-close aria-label="Close search">×</button></div><div class="dialog-body"><label class="sr-only" for="book-search">Search by title or subject</label><input id="book-search" class="search-input" type="search" placeholder="Try candles, herbs or rituals…" autocomplete="off"><div class="search-results" id="search-results" aria-live="polite"></div></div></dialog>
    <dialog id="preview-dialog" class="preview-dialog" aria-labelledby="preview-title"><div class="dialog-head"><h2 id="preview-title">Look inside</h2><button class="icon-button close-icon" data-close aria-label="Close book preview">×</button></div><img class="preview-image" id="preview-image" alt=""><div class="preview-controls"><button class="button secondary small" id="preview-prev">Previous</button><span id="preview-count" aria-live="polite"></span><button class="button secondary small" id="preview-next">Next</button></div><div class="preview-pdf"><a id="preview-pdf" class="text-link" href="/library/" target="_blank" rel="noopener">Open PDF for a closer look</a></div></dialog>
    <dialog id="checkout-dialog" class="checkout-dialog" aria-labelledby="checkout-title"><div class="dialog-head"><h2 id="checkout-title">Checkout is temporarily unavailable</h2><button class="icon-button close-icon" data-close aria-label="Close checkout notice">×</button></div><div class="dialog-body"><p>Your selected books are saved in this browser. Please try again shortly or contact us for help.</p><a class="button" href="mailto:{EMAIL}">Contact Moonwell Grimoire</a></div></dialog><div class="toast" id="toast" role="status" aria-live="polite"></div>'''

def layout(title, description, content, current='', path='/', image='/assets/brand/moonwell-social-card.png'):
    robots = 'noindex,nofollow' if path in NOINDEX_PATHS else ROBOTS
    structured = schema_script(title, description, path, ORIGIN, BOOKS, CONFIG.get('checkoutEnabled', False))
    body=nav(current)+f'<main id="main">{content}</main>'+footer()+modals()
    application_script = '<script src="/assets/app.mjs" type="module"></script>' if path not in {'/access/','/session-gifts/','/welcome-gifts/'} else ''
    body=re.sub(r'<button(?=[^>]*(?:data-add|data-preview|data-filter|data-action="(?:bag|search|bundle|complete)"))([^>]*)>',r'<button disabled\1>',body)
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#110c1c"><meta name="robots" content="{robots}"><title>{h(title)} | Moonwell Grimoire</title><meta name="description" content="{h(description,quote=True)}"><link rel="canonical" href="{ORIGIN}{path}"><meta property="og:title" content="{h(title,quote=True)} | Moonwell Grimoire"><meta property="og:description" content="{h(description,quote=True)}"><meta property="og:type" content="website"><meta property="og:image" content="{ORIGIN}{image}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/style.css"><link rel="stylesheet" href="/assets/brand.css"><link rel="stylesheet" href="/assets/commerce.css"><link rel="stylesheet" href="/assets/portal.css"><link rel="stylesheet" href="/assets/learning.css"><link rel="stylesheet" href="/assets/sessions.css"><link rel="stylesheet" href="/assets/sales.css"><meta property="og:url" content="{ORIGIN}{path}"><meta property="og:site_name" content="Moonwell Grimoire"><meta name="twitter:card" content="summary_large_image">{structured}{application_script}</head><body>{body}</body></html>'''

def euros(cents):
    return f"€{cents / 100:.2f}"

def book_card(b):
    return f'''<article class="book-card" data-book-card="{b['id']}" data-collection="{b['collection']}"><a class="book-cover" href="/books/{b['slug']}/" aria-label="Explore {h(b['title'],quote=True)}"><img src="/assets/{b['cover']}" alt="{h(b['title'],quote=True)} by Zirka Hermit, book cover" width="1448" height="2048" loading="lazy"></a><p class="book-category">{h(b['category'])}</p><h3><a href="/books/{b['slug']}/">{h(b['title'])}</a></h3><p class="book-format">English PDF · {b['pages']} pages</p><p class="book-card-purpose">{h(b['description'].split('. ')[0])}.</p><div class="card-bottom"><span class="price">{euros(b["priceCents"])}</span><button class="button small secondary" data-add="{b['id']}">Add book</button></div><a class="book-details" href="/books/{b['slug']}/">Discover the book</a></article>'''

def bundles():
    def art(ids):
        return '<div class="bundle-art" aria-hidden="true">'+''.join(f'<img src="/assets/{next(b for b in BOOKS if b["id"]==i)["cover"]}" alt="" width="1448" height="2048" loading="lazy">' for i in ids)+'</div>'
    return f'''<section class="bundle-section" id="bundles"><div class="container"><div class="section-head"><div><p class="eyebrow">THE FIVE PRACTICAL GUIDES</p><h2>Build your practical library.</h2></div><p>Keep the subjects that call to you together. Bundle prices apply automatically to your selection.</p></div><div class="bundle-grid">
    <article class="bundle">{art(['seven','beauty','candles'])}<div><p class="bundle-label">BUILD YOUR OWN COLLECTION</p><h3>Any three practical guides</h3><p>Choose three subjects. Receive three complete English PDF editions.</p><div class="bundle-price">€47.97</div><p class="bundle-saving">Save €11.94 · €59.91 bought separately</p><button class="button secondary" data-action="bundle">Choose your three</button></div></article>
    <article class="bundle featured">{art(['kitchen','seven','science'])}<div><p class="bundle-label">THE COMPLETE PRACTICAL COLLECTION</p><h3>All five practical guides</h3><p>Foundations, candles, cooking, beauty and rituals. All five practical guides in one purchase.</p><div class="bundle-price">€69.97</div><p class="bundle-saving">Save €29.88 · €99.85 bought separately</p><button class="button" data-action="complete">Add all five practical guides</button></div></article></div><p class="bundle-footnote">Each practical guide is €19.97. Choose three for €47.97 or all five for €69.97.</p></div></section>'''

def deity_bundles():
    suggestions=[]
    for bundle in DEITY_BUNDLES:
        covers=''.join(f'<img src="/assets/{next(b for b in BOOKS if b["id"]==book_id)["cover"]}" alt="" width="1448" height="2048" loading="lazy">' for book_id in bundle['books'])
        suggestions.append(f'<article class="deity-suggestion"><div class="deity-trio" aria-hidden="true">{covers}</div><h3>{h(bundle["title"])}</h3><p>{h(bundle["description"])}</p><p class="suggestion-price">€26.66 <span>for three complete PDFs</span></p><button class="button secondary small" data-action="bundle" data-collection="deities" data-suggested="{",".join(bundle["books"])}">Choose or change these three</button></article>')
    return f'''<section class="section deity-collection" id="returning-to-the-gods"><div class="container"><div class="section-head"><div><p class="eyebrow">RETURNING TO THE GODS · TEN ENGLISH VOLUMES</p><h2>Begin with the gods<br>you want to know.</h2></div><div><p>Read their stories, explore their symbols and bring what you learn into your own devotional practice. Each volume brings together Greek and Roman traditions, prayers and practical dedications.</p><p><strong class="gold">One PDF €11.11 · Any three €26.66</strong><br>Save 20% when you choose three. Payment is once; the PDFs are yours to keep.</p><button class="button" data-action="bundle" data-collection="deities">Choose your three volumes</button></div></div><p class="deity-intro">Start with one of these reading combinations, or choose any three of the ten volumes. You can change every suggestion before adding it to your bag.</p><div class="deity-suggestions">{''.join(suggestions)}</div><p class="bundle-footnote">Bundle savings apply automatically to each group of three distinct volumes from Returning to the Gods. Additional books are €11.11 each.</p></div></section>'''

def live_section():
    return f'''<section class="live-section" id="live"><div class="container live-layout"><div><p class="eyebrow">LIVE WITH ZIRKA · IN ENGLISH</p><h2>Come for the craft.<br>Bring your questions.</h2><p>Join me on TikTok for practical lessons, demonstrations and conversations about witchcraft. Get to know the work, ask about what you’re studying and spend some time with me.</p><a class="button" href="{TIKTOK}" target="_blank" rel="noopener noreferrer">Follow @moonwellgrimoire</a><div class="platforms"><a href="{TIKTOK}" target="_blank" rel="noopener noreferrer">TikTok</a><a href="{SUBSTACK}" target="_blank" rel="noopener noreferrer">Substack</a><a href="{YOUTUBE}" target="_blank" rel="noopener noreferrer">YouTube</a></div></div><div class="live-offer"><p class="eyebrow">DURING SELECTED LIVE SESSIONS</p><strong>Up to 50% off</strong><p>The code shared during a selected broadcast gives 10%, 30% or 50% off the regular individual prices of the five practical guides.</p><p class="live-note">Valid while that live session is running. Live offers apply to practical-guide orders as an alternative to their bundle savings. Returning to the Gods has its own three-volume offer.</p></div></div></section>'''

def philosophy_section():
    return '''<section class="section philosophy-section" id="philosophy"><div class="container philosophy-layout"><div><p class="eyebrow">THE MOONWELL GRIMOIRE PHILOSOPHY</p><h2>Body, Mind, Spirit.</h2><p class="philosophy-lead">The body supports the mind.<br>The mind prepares your spiritual practice.</p><p>Body is the foundation. Mind is at the centre. Spirit is above. This is the progression that guides our approach to learning and practice.</p></div><div class="philosophy-levels" role="img" aria-label="Body at the foundation, Mind at the centre, Spirit above"><div class="philosophy-level spirit"><strong>SPIRIT</strong><span>Spiritual practice</span></div><div class="philosophy-level mind"><strong>MIND</strong><span>Preparation</span></div><div class="philosophy-level body"><strong>BODY</strong><span>The foundation</span></div></div></div></section>'''

def author_plate():
    return '<figure class="author-photo"><img src="/assets/photos/grimoire-pov-v2.webp" srcset="/assets/photos/grimoire-pov-v2-640.webp 640w, /assets/photos/grimoire-pov-v2.webp 1280w" sizes="(max-width:650px) 90vw, 42vw" alt="Illustrative view from Zirka’s seat, writing in her grimoire with the window beyond the desk" width="1122" height="1402" loading="lazy"><figcaption>At the workbench · Study &amp; practice</figcaption></figure>'

def author_section():
    return f'''<section class="section" id="zirka"><div class="container author-layout">{author_plate()}<div class="author-copy"><p class="eyebrow">THE WITCH BEHIND THE BOOKS</p><h2>I’m Zirka.<br>Let’s put the knowledge to work.</h2><p>I am an eclectic witch. My practice began with the knowledge passed down in my Sicilian family and grew through years of reading, making, testing and keeping a record of the work.</p><p>I write about the subjects I study and practise: the ideas behind a ritual, the materials in your hands and the reasons for choosing one method over another. Moonwell Grimoire brings my books and teaching together in one place.</p><a class="text-link" href="/about/">Meet Zirka Hermit</a></div></div></section>'''

def newsletter():
    return f'''<section class="newsletter"><div class="container newsletter-layout"><div><p class="eyebrow">MOONWELL GRIMOIRE ON SUBSTACK</p><h2>Keep studying between live sessions.</h2><p>Join Zirka on Substack for Notes, articles and news from Moonwell Grimoire. Subscribe there to receive new posts by email, including announcements for books, lessons and practical workshops.</p></div><a href="{SUBSTACK}" class="button" target="_blank" rel="noopener noreferrer">Join on Substack</a></div></section>'''

FAQ=[
    ('Where should I start?', 'If you want a foundation for your practice, begin with The Science of Magic. For a craft project, choose The Witch’s Candle Craft. For devotional study, choose a deity you want to know. Every book page has a full contents list and three reading pages so you can check your choice.'),
    ('Which gifts come with my first purchase?', 'Your first paid Moonwell purchase unlocks three English PDFs: the 16-page Magical Calendar 2027, the 11-page Seven Chakra Workbook and the 15-page Grimoire Reference Sheets pack with 13 selected sheets, one per category. One welcome pack is assigned per customer across books, sessions and workshops, using the same payment email. Gifts cost €0 extra, including on discounted first purchases. The displayed gift values are publisher estimates, not previous selling prices.'),
    ('How do I receive and return to my welcome gifts?', 'After your first paid book order, the gifts appear beside your books. For a first paid Moonwell session, Cal.com opens the welcome-download page after booking. Your welcome pack remains available in My books & orders for later visits. Use the same payment email across purchase types. Keep the private invoice or booking link to restore access on another device. A newsletter subscription is optional.'),
    ('What format are the books?', 'The library contains fifteen complete PDF books in English: five practical guides and ten volumes in Returning to the Gods. Read them on a computer, tablet or phone with a PDF reader. Each purchase is a single payment, and you can keep your downloaded PDFs.'),
    ('How do the Returning to the Gods bundles work?', 'Choose any three distinct volumes from the ten-book collection for €26.66, saving 20% on the individual total of €33.33. A single volume is €11.11. The discount applies automatically to each group of three: six volumes are €53.32, and nine are €79.98. Suggested combinations can be changed before adding them to your bag.'),
    ('What are the practical-guide prices?', 'Each of the five practical guides is €19.97. Choose any three for €47.97 or all five for €69.97. The two collections have their own bundle prices; your bag calculates both when you order them together.'),
    ('What if I choose four books?', 'Four Returning to the Gods volumes cost €37.77: one three-volume bundle and one single volume. Four practical guides cost €67.94; adding the fifth practical guide costs €2.03 more, bringing that collection to €69.97.'),
    ('How does the live-session offer work?', 'During selected live sessions, Zirka may share LIVE10, LIVE30 or LIVE50 for the discount announced in that broadcast. These codes apply to orders containing only the five practical guides and replace their bundle savings. Returning to the Gods uses its own three-volume offer. Each live offer ends at the deadline shown.'),
    ('Can I enrol in the Academy or Workshops?', 'Both are in preparation. Each programme will be announced with its subject, format, dates and enrolment details. Follow Zirka on TikTok for the first announcements.'),
    ('How do I purchase and download my books?', 'Add your chosen books to your bag. Confirm immediate digital delivery and continue to secure Stripe checkout. After payment is confirmed, download your PDFs from the order page. Your Stripe invoice includes a private link for access on another device.')
]

def faq():
    items=''.join(f'<details><summary>{h(q)}</summary><p>{h(a)}</p></details>' for q,a in FAQ)
    return f'<section class="section" id="faq"><div class="container faq-layout"><div><p class="eyebrow">BEFORE YOU CHOOSE</p><h2>A few things<br>you may want to know.</h2></div><div class="faq-list">{items}</div></div></section>'

def home():
    fan_order=['seven','kitchen','science','candles','beauty']
    fan=''.join(f'<a class="hero-book" href="/books/{(b:=next(b for b in BOOKS if b["id"]==i))["slug"]}/" aria-label="Explore {h(b["title"],quote=True)}"><img src="/assets/{b["cover"]}" alt="{h(b["title"],quote=True)}" width="1448" height="2048" fetchpriority="high"></a>' for i in fan_order)
    cards=''.join(book_card(b) for b in BOOKS if b['collection']=='practical')
    return f'''<section class="hero"><div class="container hero-inner"><div class="hero-copy"><p class="eyebrow">{h(BRAND["founderLabel"])}</p><h1 class="brand-hero-name">{h(BRAND["name"])}</h1><h2 class="brand-positioning">{h(BRAND["positioning"])}</h2><p class="brand-tagline">{h(BRAND["tagline"])}</p><nav class="brand-pillars" aria-label="Explore Moonwell Grimoire"><a href="/library/">LIBRARY</a><span aria-hidden="true">·</span><a href="/academy/">ACADEMY</a><span aria-hidden="true">·</span><a href="/workshops/">WORKSHOPS</a></nav><p class="hero-purpose">Learn the reasons behind a ritual.<br>Bring the work into your own hands.</p><p>Choose your materials with care, prepare a working and keep a record of your practice. Begin with Zirka’s English books, then explore a craft or devotional subject that calls to you.</p><div class="buttons"><a class="button" href="/books/the-science-of-magic/">Start with The Science of Magic · €19.97</a><a class="text-link" href="#start-here">Help me choose a subject</a></div><p class="hero-note">Complete English PDFs · Single payment · Welcome gifts with your first purchase</p></div><div class="book-fan">{fan}<span class="fan-caption">Study the foundations. Put them into practice.</span></div></div></section>
    <div class="subjects"><div class="container subjects-inner"><span>Foundations of magic</span><span>Candle craft</span><span>Pagan cooking</span><span>Natural beauty</span><span>Everyday rituals</span></div></div>
    {recommended(BOOKS)}{start_guide(BOOKS)}{gifts_section()}
    <section class="section" id="library"><div class="container"><div class="section-head"><div><p class="eyebrow">FIVE PRACTICAL GUIDES · €19.97 EACH</p><h2>Choose what you’d like<br>to work on next.</h2></div><p>Read the complete contents and three actual pages before choosing. Each book gives you a subject to study and practical work to return to at your own pace.</p></div><div class="books-grid">{cards}</div><a class="text-link" href="/library/">Explore all fifteen English books</a></div></section>
    {bundles()}{deity_bundles()}{author_section()}
    <section class="section preview-section"><div class="container proof-layout"><div><p class="eyebrow">OPEN THE BOOK BEFORE YOU CHOOSE</p><h2>See what you’ll be studying.</h2><p>Every book page includes its full table of contents and three selected interior reading pages. Read the text, check the topics and decide whether it is the book you want beside your practice.</p><a class="button secondary" href="/library/">Look inside the books</a></div><div class="proof-facts"><p><strong>15</strong> Complete English PDF books</p><p><strong>3</strong> Reading pages from every book</p><p><strong>1</strong> Author: Zirka Hermit</p></div></div></section>
    {sessions_teaser(SERVICES,SESSION_CONFIG)}{philosophy_section()}<section class="section"><div class="container"><div class="section-head"><div><p class="eyebrow">BEYOND THE BOOKS</p><h2>We’ll study it.<br>Then we’ll make it.</h2></div><p>Two ways to continue learning with Zirka. The Academy and Practical Workshops are taking shape.</p></div><div class="learning-grid"><article class="learning-panel"><img class="learning-photo" src="/assets/photos/lake-and-trees.webp" alt="Trees framing the lake, photographed by Zirka" width="1200" height="800" loading="lazy"><span class="coming">Coming soon</span><h3>The Academy</h3><p>Spend time with a subject through masterclasses and complete courses, with room to ask your questions.</p><p class="topic-line">Masterclasses · Complete Courses</p><a class="text-link" href="/academy/">Explore the Academy</a></article><article class="learning-panel"><img class="learning-photo" src="/assets/photos/herbal-pov-v2.webp" alt="Illustrative scene of herbal preparation at the workbench" width="1536" height="1024" loading="lazy"><span class="coming">Coming soon</span><h3>Practical Workshops</h3><p>Set out your materials and work with your hands. Planned subjects include ritual candles, incense, witch’s ink and making your own grimoire.</p><p class="topic-line">Make · Prepare · Practise · Keep a record</p><a class="text-link" href="/workshops/">Explore the Workshops</a></article></div></div></section>{free_start()}{newsletter()}{live_section()}{faq()}'''

def library():
    filters='<button class="filter" data-filter="all" aria-pressed="true">All fifteen books</button><button class="filter" data-filter="deities" aria-pressed="false">Returning to the Gods</button><button class="filter" data-filter="practical" aria-pressed="false">Practical guides</button>'
    return f'<div class="container library-header"><p class="eyebrow">THE DIGITAL LIBRARY</p><h1>Choose your next subject.</h1><p>Explore the Greek and Roman gods, study the foundations of magic or work with candles, seasonal food and everyday rituals. Fifteen complete books, all in English.</p><p>Returning to the Gods: €11.11 each, any three €26.66. Practical guides: €19.97 each, with their own collection offers.</p></div>{start_guide(BOOKS)}<section class="section" style="padding-top:10px"><div class="container"><div class="filter-bar" role="group" aria-label="Filter books">{filters}</div><div class="books-grid">'+''.join(book_card(b) for b in BOOKS)+f'</div></div></section>{gifts_section()}{deity_bundles()}{bundles()}{faq()}'

def product(b):
    deity=b['collection']=='deities'
    bundle_note='Choose any three Returning to the Gods volumes for €26.66, saving 20%.' if deity else 'Choose any three practical guides for €47.97 or all five for €69.97.'
    banner_title='Choose the next two gods to explore.' if deity else 'Keep the five practical guides close.'
    banner_copy='Any three distinct volumes from Returning to the Gods for €26.66. Start from a suggested combination or make your own.' if deity else 'All five practical guides for €69.97, saving €29.88 compared with buying each one separately.'
    banner_button='<button class="button" data-action="bundle" data-collection="deities">Choose three · €26.66</button>' if deity else '<button class="button" data-action="complete">Add all five · €69.97</button>'
    inside=''.join(f'<li>{h(t)}</li>' for t in b['inside'])
    samples=''.join(f'<button data-preview="{b["id"]}" data-page="{i-1}" aria-label="Read sample page {i} from {h(b["title"],quote=True)}"><img src="/assets/previews/{b["id"]}/{i}.webp" alt="Interior reading page {i} from {h(b["title"],quote=True)}" width="500" height="750" loading="lazy"></button>' for i in range(1,4))
    return f'''<section class="product-hero"><div class="container"><p class="breadcrumb"><a href="/library/">Digital Library</a> / {h(b['category'])}</p><div class="product-layout"><div class="product-art"><img src="/assets/{b['cover']}" alt="{h(b['title'],quote=True)} by Zirka Hermit, front cover" width="1448" height="2048" fetchpriority="high"></div><div class="product-copy"><p class="eyebrow">{h(b['category'])} · BY ZIRKA HERMIT</p><h1>{h(b['title'])}</h1><p class="description">{h(b['description'])}</p><div class="product-meta"><span>Complete PDF edition</span><span>English</span><span>{b['pages']} pages</span></div><div class="product-price">{euros(b["priceCents"])}</div><div class="product-actions"><button class="button" data-add="{b['id']}" data-open-bag>Get the PDF · {euros(b["priceCents"])}</button><button class="button secondary" data-preview="{b['id']}">Read 3 pages</button></div><button class="contents-trigger" data-preview="{b['id']}" data-preview-type="contents">View the complete contents</button><p class="product-subnote">{bundle_note} Single payment. Download and keep your PDF.</p>{gift_note()}</div></div></div></section>
    {book_sales(b)}<section class="section preview-section"><div class="container product-content"><div><p class="eyebrow">EVERY SUBJECT IN THE BOOK</p><h2>{h(b['tagline'])}</h2><ul class="content-list">{inside}</ul><div class="contents-card"><h3>The complete table of contents</h3><p>Browse every chapter in the original book layout, or expand the full text below.</p><div class="buttons"><button class="button secondary small" data-preview="{b['id']}" data-preview-type="contents">Browse the full contents</button><a class="text-link" href="/assets/contents/{b['id']}/contents.pdf" target="_blank" rel="noopener">Open contents PDF</a></div><details class="contents-details"><summary>Read the complete contents as text</summary><div class="contents-text">{h(CONTENTS[b['id']])}</div></details></div></div><div><p class="eyebrow">THREE PAGES TO READ</p><h3>{h(b['sample_title'])}</h3><p class="sample-page-label">{h(b['sample_pages_label'])} from the complete book</p><div class="inside-strip">{samples}</div><a class="sample-download" href="/assets/previews/{b['id']}/sample.pdf" target="_blank" rel="noopener">Open the three-page reading sample</a></div></div></section>{gifts_section()}{related_books(b,BOOKS,book_card)}<section class="section"><div class="container"><div class="collection-banner"><div><h3>{banner_title}</h3><p>{banner_copy}</p></div>{banner_button}</div></div></section>{faq()}'''

def academy():
    return academy_page(PROGRAMMES, philosophy_section(), live_section(), newsletter())

def workshops():
    return workshops_page(PROGRAMMES, live_section())

def about():
    return f'''<section class="section"><div class="container author-layout">{author_plate()}<div class="author-copy"><p class="eyebrow">MEET THE FOUNDER</p><h1>I’m Zirka Hermit.</h1><p>I am an eclectic witch, an author and a teacher. My Sicilian grandmother practised magic; my great-aunt was known as a healer. The knowledge I received from my family became the beginning of my own study and practice.</p><p>For more than twenty years, I have studied traditions, folklore, religions and historical texts, and kept working with the things that can be made, observed, recorded and reconsidered.</p><p>In my books, I explain the reasoning beside the gesture: why a material is chosen, what a tradition says about it and how a practice is put together.</p></div></div></section><section class="section preview-section"><div class="container prose"><p class="eyebrow">WHY MOONWELL GRIMOIRE</p><h2>A home for the books.<br>A place to keep learning.</h2><p>Moonwell Grimoire brings together my English-language books and the teaching that will grow around them. You can begin with a single subject, collect the library or join me for a live conversation.</p><p>The Academy and Workshops are in preparation. The library brings together five practical guides and Returning to the Gods, a collection of ten volumes on Greek and Roman deities. Begin with the foundations, a craft you want to practise or a deity you want to study.</p><a class="button" href="/library/">Find your first book</a></div></section>{live_section()}'''

def contact():
    return f'''<section class="container page-heading prose"><p class="eyebrow">GET IN TOUCH</p><h1>Contact Moonwell Grimoire</h1><p>For questions about the books, private sessions, Academy or Workshops, write to <a class="text-link" href="mailto:{EMAIL}">{EMAIL}</a>.</p><a class="button" href="mailto:{EMAIL}">Email Moonwell Grimoire</a><h2>Find Moonwell Grimoire</h2><p>Join the English TikTok account at <a class="text-link" href="{TIKTOK}" target="_blank" rel="noopener noreferrer">@moonwellgrimoire</a>, with Zirka Hermit as the profile name.</p><p>For articles, Notes and newsletter updates, join <a class="text-link" href="{SUBSTACK}" target="_blank" rel="noopener noreferrer">@moonwellgrimoire on Substack</a>.</p><p>Find the YouTube channel at <a class="text-link" href="{YOUTUBE}" target="_blank" rel="noopener noreferrer">@MoonwellGrimoire</a>.</p></section>'''

def order():
    return f'''<section class="container page-heading prose"><p class="eyebrow">YOUR ORDER</p><h1>Your books</h1><p id="order-status" role="status" aria-live="polite">Checking your order…</p><ul id="order-downloads" class="content-list"></ul><section id="order-gifts" hidden><h2>Your welcome gifts</h2><p>Unlocked with your first Moonwell purchase at €0 extra. Keep and print them for personal use.</p><ul id="order-gift-downloads" class="content-list"></ul></section><p id="order-gift-message" hidden></p><div id="order-documents"></div><button class="button" id="order-refresh">Check payment status</button><p>For help with your purchase, write to <a class="text-link" href="mailto:{EMAIL}">{EMAIL}</a>.</p><a class="text-link" href="/library/">Return to the library</a></section><script type="module" src="/assets/order.mjs"></script>'''

def legal_page(filename):
    values = {
        'LEGAL_NAME': MERCHANT['legalName'], 'ORGANISATION_NUMBER': MERCHANT['organisationNumber'],
        'EMAIL': MERCHANT['email'], 'TERMS_VERSION': MERCHANT['termsVersion'],
    }
    content = (ROOT / 'content' / filename).read_text()
    for key, value in values.items():
        content = content.replace('{{' + key + '}}', h(value, quote=True))
    return content

def privacy():
    return legal_page('privacy.html')

def terms():
    return legal_page('purchase-terms.html')

def access():
    return f'''<section class="container page-heading prose"><p class="eyebrow">YOUR PRIVATE LIBRARY</p><h1>Returning to your books.</h1><p id="access-status" role="status" aria-live="polite">Checking your private book-access link…</p><p>For help, write to <a class="text-link" href="mailto:{EMAIL}">{EMAIL}</a>.</p></section><script type="module" src="/assets/access.mjs"></script>'''

def my_library():
    return '''<section class="container page-heading portal-heading"><p class="eyebrow">YOUR PERSONAL READING SPACE</p><h1>Your books &amp; orders.</h1><p>Keep the orders available in this browser together. On a new device, recover each purchase with the private book-access link included on its Stripe invoice.</p><p id="library-status" role="status" aria-live="polite">Checking your books…</p><button class="button secondary" id="library-refresh">Refresh my books</button><section id="welcome-gift-panel" class="portal-panel" hidden><h2>Your welcome pack</h2><p>Unlocked with your first Moonwell purchase. Download the same PDFs again whenever you need them.</p><ul id="welcome-gift-downloads" class="content-list"></ul></section><div id="my-orders"></div><button class="button secondary" id="library-more" hidden>Load earlier orders</button><section class="portal-panel"><h2>Bring an order to this device.</h2><p>Copy the private book-access link from your invoice and paste it below. Keep it private.</p><form id="restore-form" class="portal-form"><label for="private-link">Private book-access link<textarea id="private-link" required autocomplete="off" spellcheck="false"></textarea></label><button class="button" id="restore-order" type="submit">Recover my order</button></form></section></section><script type="module" src="/assets/library.mjs"></script>'''

def admin():
    return '''<section class="container page-heading portal-heading"><p class="eyebrow">PRIVATE · OWNER ACCESS</p><h1>Your Moonwell shop.</h1><p id="admin-status" role="status" aria-live="polite">Loading your shop…</p><div class="portal-actions"><label for="report-days">Report period</label><select id="report-days"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option></select><button class="button secondary small" id="admin-refresh">Refresh</button></div><div id="admin-output" hidden><div class="portal-stats"><div class="portal-stat">Paid orders<strong id="paid-orders">0</strong></div><div class="portal-stat">Paid total after refunds<strong id="paid-revenue">€0.00</strong></div><div class="portal-stat">Average paid order<strong id="order-average">€0.00</strong></div><div class="portal-stat">Refunded amount<strong id="refunded-revenue">€0.00</strong></div></div><section class="portal-panel"><h2>Live promotion control</h2><div id="current-promotion"></div><form id="live-form" class="portal-form"><label for="live-name">Session name<input id="live-name" maxlength="100" required placeholder="Candle craft live"></label><label for="live-percent">Live discount<select id="live-percent"><option value="10">LIVE10 · 10%</option><option value="30">LIVE30 · 30%</option><option value="50">LIVE50 · 50%</option></select></label><label for="live-minutes">Maximum duration in minutes<input type="number" id="live-minutes" min="1" max="240" value="60" required></label><p class="portal-note">The code applies to orders containing only the five practical guides and replaces their bundle pricing. Returning to the Gods keeps its separate three-volume offer. End the offer here when the broadcast ends. At the maximum duration, new promotional checkouts stop immediately; a background check runs every minute to close unpaid promotional sessions in batches. The dashboard confirms closure only after Stripe has closed the open sessions.</p><button class="button" id="promotion-start" type="submit">Start live offer</button></form></section><section class="portal-panel"><h2>Live session history</h2><div class="portal-table"><table><thead><tr><th>Session</th><th>Code</th><th>Started</th><th>Status</th><th>Paid orders</th><th>Paid total</th></tr></thead><tbody id="promotion-history"></tbody></table></div></section><section class="portal-panel"><h2>Recent orders</h2><p>Only the shop’s order references, book selections and payment states are shown here.</p><div class="portal-table"><table><thead><tr><th>Order</th><th>Date</th><th>Books</th><th>Status</th><th>Total</th><th>Offer</th></tr></thead><tbody id="recent-orders"></tbody></table></div></section></div></section><script type="module" src="/assets/admin.mjs"></script>'''

def save(path,title,description,body,current='',image='/assets/brand/moonwell-social-card.png'):
    ROUTES.append(path)
    target=DIST/path.strip('/')/'index.html' if path!='/' else DIST/'index.html'
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(layout(title,description,body,current,path,image),encoding='utf-8')

save('/',BRAND['positioning'],BRAND['tagline']+'. Library, Academy and Workshops. Founded by Zirka Hermit.',home())
save('/library/','The Digital Library','Explore fifteen English PDF books by Zirka Hermit. Returning to the Gods: €11.11 each or any three for €26.66. Five practical guides from €19.97.',library(),'library')
for b in BOOKS:
    save('/books/'+b['slug']+'/',b['title'],b['description'],product(b),'library','/assets/'+b['cover'])
save('/academy/','The Academy','Masterclasses and complete courses with Zirka Hermit. Subtle anatomy, meditation, shadow work, magic, tarot and the Wheel of the Year.',academy(),'academy')
save('/workshops/','Practical Workshops','Planned workshops on candles, incense, spell jars, grimoires, ink, ritual oils, amulets and beauty.',workshops(),'workshops')
save('/sessions/','Private Readings & Spiritual Sessions','Book a private online hour with Zirka Hermit. Tarot, astrology, Reiki, meditation, ritual work and more. Choose one service: 60 minutes, €49, in English.',sessions_page(SERVICES, SESSION_CONFIG, EMAIL),'sessions','/assets/sessions/tarot.webp')
save('/live/','Live with Zirka','Join Zirka Hermit on TikTok @moonwellgrimoire for English live sessions. Selected broadcasts include a live-only digital book offer.',live_section()+faq(),'live')
save('/about/','Meet Zirka Hermit','Meet Zirka Hermit, eclectic witch, author, teacher and founder of Moonwell Grimoire.',about()+philosophy_section(),'about')
save('/contact/','Contact Moonwell Grimoire',f'Email {EMAIL} and find Moonwell Grimoire on TikTok, Substack and YouTube.',contact())
save('/privacy/','Privacy & browser storage','How Moonwell Grimoire handles browsing, purchases, invoices and private book access.',privacy())
save('/terms/','Purchase terms','Product, payment, digital delivery and consumer-rights information for your purchase.',terms())
save('/newsletter/','Moonwell Grimoire on Substack','Join Zirka Hermit on Substack @moonwellgrimoire for Notes, articles and newsletter updates in English.',newsletter()+live_section())
for p in PROGRAMMES:
    save(programme_path(p),p['title'],p['summary'],programme_page(p,BOOKS,EMAIL,SUBSTACK),p['section'])
save('/practice-pages/','Free printable grimoire pages','Six free printable pages for your witchcraft study notes, working records, materials and weekly review.',(ROOT/'content/practice-pages.html').read_text())
save('/gifts/','Your included PDF gifts','Your first Moonwell purchase unlocks the Magical Calendar 2027, Seven Chakra Workbook and 13 grimoire reference sheets in English, once per customer.',gifts_page(SESSION_CONFIG['bookingUrl']))
save('/welcome-gifts/','Your welcome gifts','Private downloads unlocked by your first paid Moonwell purchase.',session_gifts_page(EMAIL))
save('/session-gifts/','Your session gifts','Private downloads for your paid Moonwell session.',session_gifts_page(EMAIL))
save('/my-library/','Your books & orders','Return to your purchased PDF books and order history.',my_library())
save('/admin/','Private shop dashboard','Private Moonwell Grimoire shop administration.',admin())
save('/order/','Your order','Check your payment and download your purchased English PDF books.',order())
save('/access/','Your private books','Restore access to your purchased books using your private invoice link.',access())
(DIST/'catalog.json').write_text(json.dumps([{**{k:v for k,v in b.items() if k not in ['source','source_id','preview_pages','contents_pages']},'contentsCount':len(b['contents_pages'])} for b in BOOKS],ensure_ascii=False),encoding='utf-8')
(DIST/'favicon.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#110c1c"/><path d="M39 9a23 23 0 1 0 16 32A24 24 0 0 1 39 9Z" fill="#dbc089"/></svg>')
(DIST/'404.html').write_text(layout('Page not found','Return to the Moonwell Grimoire library.','<section class="container page-heading"><p class="eyebrow">THE LIBRARY</p><h1>Let’s find your way back.</h1><p>Explore the books or return to the homepage.</p><a class="button" href="/library/">Explore the library</a></section>',path='/404/'))
(DIST/'robots.txt').write_text('User-agent: *\n'+('Allow: /\nDisallow: /order/\nDisallow: /access/\nDisallow: /my-library/\nDisallow: /admin/\nDisallow: /session-gifts/\nDisallow: /welcome-gifts/\nSitemap: '+ORIGIN+'/sitemap.xml\n' if PRODUCTION else 'Disallow: /\n'))
(DIST/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>'+ORIGIN+path+'</loc></url>' for path in ROUTES if path not in NOINDEX_PATHS)+'</urlset>')
print(f'Built {len(ROUTES)} pages, complete contents, sitemap and a custom 404 page.')
