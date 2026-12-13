"""English session catalogue and links to the dedicated paid Cal.com event."""
from html import escape as h
from urllib.parse import urlencode
from sales import gift_note, gifts_section


def booking_url(config, service=None):
    query = {config['serviceField']: service} if service else {}
    return 'https://moonwellgrimoire.com/book-session/' + ('?' + urlencode(query) if query else '')


def image(service, eager=False, sizes='(max-width:650px) 100vw, (max-width:1000px) 50vw, 33vw'):
    slug = service['id']
    return f'<img src="/assets/sessions/{slug}.webp" srcset="/assets/sessions/{slug}-480.webp 480w, /assets/sessions/{slug}.webp 960w" sizes="{sizes}" alt="{h(service["imageAlt"], quote=True)}" width="960" height="640" ' + ('fetchpriority="high"' if eager else 'loading="lazy"') + '>'


def booking_link(config, service=None, label='Choose a time', css='button'):
    return f'<a class="{css}" href="{h(booking_url(config, service), quote=True)}">{h(label)}</a>'


def booking_page():
    return '''<section class="container page-heading prose"><p class="eyebrow">YOUR PRIVATE HOUR WITH ZIRKA</p><h1>Choose a time<br>for your session.</h1><p>60 minutes · €49 · In English · Google Meet. Choose one reading, guided practice or ritual focus for the hour.</p><p>Your first paid Moonwell purchase unlocks three English PDF welcome gifts. Use the same payment email for books and bookings. After your payment is verified, your welcome-download page opens automatically.</p><p id="booking-status" role="status" aria-live="polite">Loading the booking calendar…</p><button class="button secondary small" id="booking-gift-check" hidden>Check payment and open my gifts</button><p class="session-small">View the <a class="text-link" href="/terms/#private-sessions">session terms</a> and <a class="text-link" href="/privacy/#session-bookings">booking privacy information</a>.</p></section><section class="container booking-calendar-section" aria-label="Session booking calendar"><div id="moonwell-cal-inline" class="booking-calendar"></div><p class="session-small">If the calendar does not load, <a class="text-link" id="booking-external" href="https://cal.com/zirka-hermit/moonwell-private-session" target="_blank" rel="noopener noreferrer">open the Cal.com booking page<span class="sr-only"> in a new tab</span></a>. Keep the private link from your confirmation to restore your welcome pack at <a class="text-link" href="/welcome-gifts/">Your welcome gifts</a>.</p><noscript><p>JavaScript is needed for the embedded calendar. Use the Cal.com link above to choose a time and pay.</p></noscript></section><script type="module" src="/assets/booking.mjs"></script>'''


def sessions_teaser(services, config):
    tarot = next(s for s in services if s['id'] == 'tarot')
    return f'''<section class="section session-teaser" id="private-sessions"><div class="container session-teaser-layout"><div class="session-teaser-art">{image(tarot, sizes='(max-width:650px) 100vw, 45vw')}</div><div><p class="eyebrow">ONE TO ONE WITH ZIRKA · IN ENGLISH</p><h2>A question to explore.<br>An hour for you.</h2><p>Book a private reading, a guided spiritual practice or a ritual session. Choose the focus that speaks to what you need today, and we’ll work with it together.</p><p class="session-price-line"><strong>60 minutes · €49</strong><span>Online on Google Meet · One service per session</span></p>{gift_note()}<div class="buttons"><a class="button" href="/sessions/">Explore the private sessions</a>{booking_link(config, label='See available times', css='text-link')}</div></div></div></section>'''


def service_card(service, config):
    return f'''<article class="session-card" id="{service['id']}">{image(service)}<div class="session-card-copy"><h3>{h(service['title'])}</h3><p>{h(service['description'])}</p><details class="session-preparation"><summary>How to prepare</summary><p>{h(service['preparation'])}</p></details><div class="session-card-bottom"><span>60 min · €49</span>{booking_link(config, service['bookingValue'], 'Book this session', 'button secondary small')}</div></div></article>'''


def sessions_page(services, config, email):
    tarot = next(s for s in services if s['id'] == 'tarot')
    groups = []
    for group, eyebrow, title, intro in [
        ('readings', 'CARDS, CHARTS & SPIRITUAL EXPLORATION', 'Bring the question that matters to you.', 'Choose the way you want to explore it. Each reading gives us an hour to focus on your questions and talk through what comes up.'),
        ('wellbeing', 'GUIDED PRACTICE & QUIET ATTENTION', 'Make time to settle into the practice.', 'Choose a session centred on reflection, relaxation or body awareness. We’ll begin with a conversation and work at a pace that feels comfortable for you.')
    ]:
        cards = ''.join(service_card(s, config) for s in services if s['group'] == group)
        groups.append(f'<section class="section session-group" id="{group}"><div class="container"><div class="section-head"><div><p class="eyebrow">{eyebrow}</p><h2>{title}</h2></div><p>{intro}</p></div><div class="session-grid">{cards}</div></div></section>')
    rituals = next(s for s in services if s['id'] == 'rituals')
    options = ''.join(f'<article class="ritual-option"><h3>{h(o["title"])}</h3><p>{h(o["description"])}</p>{booking_link(config,o["bookingValue"],"Book this focus · €49","text-link")}</article>' for o in rituals['options'])
    return f'''<section class="session-hero"><div class="container session-hero-layout"><div><p class="eyebrow">PRIVATE SESSIONS WITH ZIRKA HERMIT</p><h1>Bring what’s<br>on your mind.</h1><p class="session-lead">A reading to explore your questions. A guided practice to slow down. A ritual to work with a personal intention.</p><p>Choose one service for a private hour with me. We’ll meet online, in English, and spend that time on the focus you’ve chosen.</p><p class="session-price-line"><strong>60 minutes · €49</strong><span>One payment · Google Meet · Adults 18+</span></p>{gift_note()}<div class="buttons"><a class="button" href="#readings">Choose your session</a>{booking_link(config, label='See available times', css='button secondary')}</div></div><figure class="session-hero-art">{image(tarot, eager=True, sizes='(max-width:650px) 100vw, 45vw')}<figcaption>One hour. Your chosen focus.</figcaption></figure></div></section>
    <nav class="session-jump container" aria-label="Session categories"><a href="#readings">Readings</a><a href="#wellbeing">Wellbeing &amp; spiritual practice</a><a href="#ritual-work">Ritual work</a><a href="#booking-details">How to book</a></nav>
    {''.join(groups)}
    <section class="section session-rituals" id="ritual-work"><div class="container"><div class="session-ritual-intro"><div>{image(rituals, sizes='(max-width:650px) 100vw, 45vw')}</div><div><p class="eyebrow">A WORKING WITH A CLEAR INTENTION</p><h2>Ritual work.</h2><p>{h(rituals['description'])}</p><p>{h(rituals['preparation'])}</p><p class="session-price-line"><strong>One focus · 60 minutes · €49</strong></p></div></div><div class="ritual-options">{options}</div><p class="session-small">Rituals and divination are spiritual practices. We’ll work with your own intentions and choices; individual experiences and outcomes vary.</p></div></section>
    <section class="section" id="booking-details"><div class="container session-booking-layout"><div><p class="eyebrow">FROM YOUR CHOICE TO OUR CONVERSATION</p><h2>Your session,<br>step by step.</h2><ol class="session-steps"><li><strong>Choose your focus.</strong><span>Select a reading, guided practice or ritual. Each booking covers one chosen service.</span></li><li><strong>Pick a time in the calendar.</strong><span>The Cal.com calendar on Moonwell shows the available times in your selected time zone. Your service is filled in from the button you choose, and you can change it before booking.</span></li><li><strong>Pay €49 to confirm.</strong><span>Payment is collected through Stripe when you book. Your confirmation email includes the session details and joining information. Your first Moonwell purchase unlocks a complimentary three-PDF welcome pack, once per customer across books, sessions and workshops. See the gift-delivery details below.</span></li><li><strong>Meet me online.</strong><span>Bring your question, a notebook if you like, and a quiet place where we can speak on Google Meet.</span></li></ol></div><aside class="session-booking-note"><h3>A little preparation helps.</h3><p>For a birth chart, share your birth date, time if known, and town and country. For Matrix of Destiny, share your birth date. For numerology, include your full birth name and birth date.</p><p>For guided practices, choose a comfortable place to sit or lie down. You can pause, change position or finish an exercise whenever you wish.</p><p>The calendar follows my working schedule, with {config['minimumNoticeDays']} days’ notice for preparation.</p>{booking_link(config, label='Choose a time · €49')}<p class="session-small">Read the <a class="text-link" href="/terms/#private-sessions">session terms</a> and <a class="text-link" href="/privacy/#session-bookings">booking privacy information</a>.</p></aside></div></section>
    {gifts_section()}<section class="section session-scope"><div class="container"><p>These sessions are for personal reflection, spiritual practice and relaxation. Readings use symbolic and spiritual frameworks. For health concerns, seek advice from a qualified healthcare professional.</p><p>Questions before you choose? Write to <a class="text-link" href="mailto:{email}">{email}</a>.</p><p class="session-small">The images on this page are illustrative, created for Moonwell Grimoire.</p></div></section>'''
