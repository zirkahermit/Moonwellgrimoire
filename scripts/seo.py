"""Public structured data. Private seller details never belong in this graph."""
import json

PRIVATE_PATHS = {'/redeem/', '/gift-card/order/', '/gift-card/access/', '/admin/', '/my-library/', '/order/', '/access/', '/session-gifts/', '/welcome-gifts/', '/book-session/'}

def schema_script(title, description, path, origin, books, checkout_enabled):
    if path in PRIVATE_PATHS or path == '/404/':
        return ''
    organisation = {'@type': 'Organization', '@id': origin+'/#organization',
                    'name': 'Moonwell Grimoire', 'url': origin+'/',
                    'logo': origin+'/assets/brand/moonwell-logo-engraved.png',
                    'email': 'contact@zirkahermit.com',
                    'sameAs': ['https://www.tiktok.com/@moonwellgrimoire',
                               'https://substack.com/@moonwellgrimoire',
                               'https://www.youtube.com/@MoonwellGrimoire']}
    website = {'@type': 'WebSite', '@id': origin+'/#website',
               'name': 'Moonwell Grimoire', 'url': origin+'/', 'inLanguage': 'en',
               'publisher': {'@id': origin+'/#organization'}}
    page = {'@type': 'WebPage', '@id': origin+path+'#webpage', 'url': origin+path,
            'name': title, 'description': description, 'inLanguage': 'en',
            'isPartOf': {'@id': origin+'/#website'}}
    graph = [organisation, website, page]
    book = next((b for b in books if path == '/books/'+b['slug']+'/'), None)
    if book:
        graph.append({'@type': ['Book', 'Product'], '@id': origin+path+'#book',
                      'name': book['title'], 'description': book['description'],
                      'url': origin+path, 'image': origin+'/assets/'+book['cover'],
                      'author': {'@type': 'Person', 'name': 'Zirka Hermit', 'url': origin+'/about/'},
                      'bookFormat': 'https://schema.org/EBook', 'encodingFormat': 'application/pdf',
                      'inLanguage': 'en', 'numberOfPages': book['pages'],
                      'sku': 'moonwell-'+book['id']+'-pdf-en',
                      'brand': {'@type': 'Brand', 'name': 'Moonwell Grimoire'},
                      'offers': {'@type': 'Offer', 'url': origin+path, 'price': f'{book.get("priceCents",1997)/100:.2f}',
                                 'priceCurrency': 'EUR',
                                 'availability': 'https://schema.org/'+('InStock' if checkout_enabled else 'OutOfStock'),
                                 'seller': {'@id': origin+'/#organization'}}})
        page['mainEntity'] = {'@id': origin+path+'#book'}
    if path != '/':
        crumbs = [('Home', '/')]
        if book:
            crumbs.append(('Digital Library', '/library/'))
        elif path.startswith('/academy/') and path != '/academy/':
            crumbs.append(('Academy', '/academy/'))
        elif path.startswith('/workshops/') and path != '/workshops/':
            crumbs.append(('Workshops', '/workshops/'))
        crumbs.append((title, path))
        breadcrumb = {'@type': 'BreadcrumbList', '@id': origin+path+'#breadcrumb',
                      'itemListElement': [{'@type':'ListItem', 'position':i, 'name':name, 'item':origin+url}
                                          for i,(name,url) in enumerate(crumbs, 1)]}
        graph.append(breadcrumb)
        page['breadcrumb'] = {'@id': breadcrumb['@id']}
    value = json.dumps({'@context':'https://schema.org','@graph':graph},ensure_ascii=False).replace('<', '\\u003c')
    return '<script type="application/ld+json">'+value+'</script>'
