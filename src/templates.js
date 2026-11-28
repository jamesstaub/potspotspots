// HTML templates. Plain template literals, no framework.
// Every page is a function (data, page) => html string.

// ---------- helpers ----------

import { withBase, siteOrigin } from '../lib/data.js';

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const money = (n) => (n == null ? '' : `$${Number(n).toFixed(0)}`);
const paras = (text) => String(text ?? '').split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('\n');
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isPlaceholder = (v) => !v || /^YOUR_/.test(v);
const absUrl = (base, src) => (/^https?:\/\//.test(src) ? src : `${base}${src}`);
// Largest available file for og:image / JSON-LD (`large` is set by lib/images.js).
const bigSrc = (image) => image.large || image.src;

function img(image, alt, { eager = false, sizes = '(min-width: 64rem) 33vw, (min-width: 40rem) 50vw, 100vw' } = {}) {
  if (!image) return `<div class="img-missing" aria-hidden="true"></div>`;
  const srcset = image.srcset ? ` srcset="${esc(image.srcset)}"` : '';
  return `<img src="${esc(image.src)}"${srcset} alt="${esc(alt)}" width="${image.width}" height="${image.height}" sizes="${sizes}" ${
    eager ? 'fetchpriority="high"' : 'loading="lazy"'
  } decoding="async">`;
}

const specs = (item) =>
  [item.dimensions, item.glaze, item.year].filter(Boolean).map((s) => `<span>${esc(s)}</span>`).join('');

// ---------- layout ----------

function layout(data, page, { body, jsonLd, title } = {}) {
  const { site, pages } = data;
  const base = siteOrigin(site);
  const fullTitle = title || (page.slug === 'index' ? page.page_title : `${page.page_title} | ${site.studio_name}`);
  const nav = pages
    .filter((p) => p.slug !== 'index')
    .map((p) => `<li><a href="${p.href}"${p.slug === page.slug ? ' aria-current="page"' : ''}>${esc(p.nav_label)}</a></li>`)
    .join('');
  const ogImage = page.hero ? absUrl(base, bigSrc(page.hero)) : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(page.meta_description)}">
<link rel="canonical" href="${esc(base + page.href)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(page.meta_description)}">
<meta property="og:url" content="${esc(base + page.href)}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">` : ''}
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="${withBase('/assets/favicon.svg')}" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600&display=swap">
<link rel="stylesheet" href="${withBase('/styles.css')}">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body data-page="${esc(page.slug)}">
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="wordmark" href="${withBase('/')}">${esc(site.studio_name)}</a>
    <button class="nav-toggle" aria-expanded="false" aria-controls="site-nav">Menu</button>
    <nav id="site-nav" aria-label="Main"><ul>${nav}</ul></nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <div>
      <p class="wordmark">${esc(site.studio_name)}</p>
      <p class="muted">${esc(site.pickup_location)}</p>
      ${site.studio_hours ? `<p class="muted">${esc(site.studio_hours)}</p>` : ''}
    </div>
    <ul class="footer-links">
      ${data.pageBySlug.custom && !data.pageBySlug.custom.closed ? `<li><a href="${data.pageBySlug.custom.href}">Contact the studio</a></li>` : ''}
      ${site.instagram_url ? `<li><a href="${esc(site.instagram_url)}" rel="noopener">Instagram</a></li>` : ''}
    </ul>
  </div>
  <div class="wrap"><p class="fine">© ${new Date().getFullYear()} ${esc(site.studio_name)}. Shipped by USPS or picked up at the studio.</p></div>
</footer>
<script>window.SITE = ${JSON.stringify({
    paypalClientId: isPlaceholder(site.paypal_client_id) ? null : site.paypal_client_id,
    formEndpoint: isPlaceholder(site.form_endpoint_url) ? null : site.form_endpoint_url,
  }).replace(/</g, '\\u003c')};</script>
<script src="${withBase('/main.js')}" defer></script>
</body>
</html>`;
}

const pageHead = (eyebrow, heading, intro) => `
<section class="page-head wrap narrow">
  ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
  <h1>${esc(heading)}</h1>
  ${intro ? `<p class="lede">${esc(intro)}</p>` : ''}
</section>`;

const closedNotice = (site) => `
<section class="wrap narrow"><div class="notice" role="status">${esc(site.closed_message || 'This page is currently closed.')}</div></section>`;

// ---------- pages ----------

export function homePage(data, page) {
  const { site, pages } = data;
  const tiles = pages
    .filter((p) => p.slug !== 'index')
    .map(
      (p, i) => `
    <li class="tile">
      <a href="${p.href}">
        <figure>${img(p.hero, '', { sizes: '(min-width: 64rem) 20vw, 50vw', eager: i < 2 })}</figure>
        <span class="tile-label">${esc(p.nav_label)}</span>
      </a>
    </li>`,
    )
    .join('');

  const body = `
<section class="hero">
  <figure class="hero-media">${img(page.hero, `${site.studio_name} stoneware`, { eager: true, sizes: '100vw' })}</figure>
  <div class="hero-text wrap narrow">
    <h1>${esc(site.studio_name)}</h1>
    <p class="lede">${esc(site.landing_statement)}</p>
  </div>
</section>
<section class="wrap" aria-label="Explore">
  <ul class="tiles">${tiles}</ul>
</section>`;

  return layout(data, page, {
    body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: site.studio_name,
      description: page.meta_description,
      url: siteOrigin(site) + withBase('/'),
      address: { '@type': 'PostalAddress', addressLocality: 'Portland', addressRegion: 'OR', addressCountry: 'US' },
    },
  });
}

export function shopPage(data, page) {
  const { site, items } = data;
  const categories = [...new Set(items.shop.map((i) => i.category).filter(Boolean))];
  const filters = ['All', ...categories]
    .map((c, i) => `<button type="button" class="chip" data-filter="${i === 0 ? '*' : slugify(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`)
    .join('');

  const canRequest = data.pageBySlug.custom && !data.pageBySlug.custom.closed;
  const cards = items.shop
    .map((item) => {
      const sold = item.status !== 'available';
      return `
    <li class="card" data-category="${slugify(item.category)}" id="${esc(item.id)}">
      <figure>${img(item.image, item.title)}${sold ? '<span class="badge">Sold</span>' : ''}</figure>
      <div class="card-body">
        <h2 class="card-title">${esc(item.title)}</h2>
        <p class="specs">${specs(item)}</p>
        <p class="desc">${esc(item.description)}</p>
        <div class="card-foot">
          <span class="price">${sold ? '<s>' + money(item.price) + '</s>' : money(item.price)}</span>
          ${
            sold
              ? canRequest ? `<a class="btn btn-quiet" href="${withBase('/custom.html')}?ref=${encodeURIComponent(item.id)}&title=${encodeURIComponent(item.title)}">Request similar</a>` : ''
              : `<button type="button" class="btn" data-buy='${esc(
                  JSON.stringify({ id: item.id, title: item.title, price: item.price, shipping: item.usps_shipping ?? 0, img: item.image?.src }),
                )}'>Purchase</button>`
          }
        </div>
      </div>
    </li>`;
    })
    .join('');

  const body = `
${pageHead('Shop', page.page_title, site.shop_intro)}
<section class="wrap">
  <div class="filters" role="group" aria-label="Filter by category">${filters}</div>
  <ul class="grid">${cards}</ul>
</section>

<dialog class="checkout" id="checkout" aria-labelledby="co-title">
  <form method="dialog" class="checkout-inner">
    <button class="close" value="cancel" aria-label="Close">×</button>
    <figure class="co-img"><img alt="" width="800" height="1000"></figure>
    <div class="co-body">
      <p class="eyebrow">Checkout</p>
      <h2 id="co-title"></h2>
      <fieldset class="ship">
        <legend>Delivery</legend>
        <label class="option"><input type="radio" name="delivery" value="usps" checked><span><strong>USPS Priority Mail</strong><small class="co-ship-cost"></small></span></label>
        <label class="option"><input type="radio" name="delivery" value="pickup"><span><strong>Studio pickup</strong><small>Free · ${esc(site.pickup_location)}</small></span></label>
      </fieldset>
      <dl class="totals">
        <div><dt>Item</dt><dd class="co-price"></dd></div>
        <div><dt>Shipping</dt><dd class="co-ship"></dd></div>
        <div class="total"><dt>Total</dt><dd class="co-total"></dd></div>
      </dl>
      <div id="paypal-buttons" class="paypal-slot"></div>
      <p class="fine">Payments are handled securely by PayPal. You don't need a PayPal account to pay by card.</p>
    </div>
  </form>
</dialog>`;

  return layout(data, page, {
    body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: items.shop.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'Product',
          name: item.title,
          sku: item.id,
          description: item.description,
          image: item.image ? absUrl(siteOrigin(site), bigSrc(item.image)) : undefined,
          offers: {
            '@type': 'Offer',
            price: item.price,
            priceCurrency: 'USD',
            availability: item.status === 'available' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
          },
        },
      })),
    },
  });
}

export function galleryPage(data, page) {
  const { site, items } = data;
  const cards = items.gallery
    .map(
      (item) => `
    <li class="card">
      <figure>${img(item.image, item.title)}</figure>
      <div class="card-body">
        <h2 class="card-title">${esc(item.title)}</h2>
        <p class="specs">${specs(item)}</p>
        <p class="desc">${esc(item.description)}</p>
        ${
          data.pageBySlug.custom && !data.pageBySlug.custom.closed
            ? `<a class="text-link" href="${withBase('/custom.html')}?ref=${encodeURIComponent(item.id)}&title=${encodeURIComponent(item.title)}">Inquire about a similar piece →</a>`
            : ''
        }
      </div>
    </li>`,
    )
    .join('');

  return layout(data, page, {
    body: `
${pageHead('Gallery', page.page_title, site.gallery_intro)}
<section class="wrap"><ul class="grid">${cards}</ul></section>`,
  });
}

function field(label, control, { hint, cls = '' } = {}) {
  return `<label class="field ${cls}"><span class="label">${esc(label)}</span>${control}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
}

const contactFields = () => `
  <label class="visually-hidden" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
  <div class="row">
    ${field('Name', '<input name="name" autocomplete="name" required>')}
    ${field('Email', '<input type="email" name="email" autocomplete="email" required>')}
  </div>
  <div class="row">
    ${field('Phone (optional)', '<input type="tel" name="phone" autocomplete="tel">')}
    ${field('Delivery', '<select name="delivery"><option value="usps">Ship by USPS</option><option value="pickup">Pick up at the studio</option></select>')}
  </div>`;

const formStatus = () => `<p class="form-status" role="status" aria-live="polite"></p>`;

export function urnsPage(data, page) {
  const { site, items } = data;
  const examples = items.urns
    .map(
      (item) => `
    <li class="card">
      <figure>${img(item.image, item.title)}</figure>
      <div class="card-body">
        <h3 class="card-title">${esc(item.title)}</h3>
        <p class="specs">${specs(item)}</p>
        <p class="desc">${esc(item.description)}</p>
        <p class="price">From ${money(item.price)}</p>
      </div>
    </li>`,
    )
    .join('');
  const sizeOptions = items.urns.map((i) => `<option>${esc(i.title)}</option>`).join('') + '<option>Not sure yet</option>';

  const form = page.closed
    ? closedNotice(site)
    : `
<section class="wrap narrow" id="urn-form">
  <h2>Begin</h2>
  <form class="form" data-form="urn" data-mode="consult" novalidate>
    <input type="hidden" name="form" value="urn">
    <fieldset class="mode-switch">
      <legend class="visually-hidden">What would you like to do?</legend>
      <label><input type="radio" name="mode" value="consult" checked><span>Request a consultation</span></label>
      <label><input type="radio" name="mode" value="order"><span>Place an order</span></label>
    </fieldset>
    <p class="mode-note consult-only">A no-obligation conversation by phone, video or at the studio. I'll reply within two days.</p>
    <p class="mode-note order-only">${esc(site.urn_deposit)}</p>
    ${contactFields()}
    <div class="row order-only">
      ${field('Size', `<select name="size">${sizeOptions}</select>`)}
      ${field('Glaze preference', '<input name="glaze" placeholder="e.g. Matte Sage, or describe a colour">')}
    </div>
    ${field('In memory of (optional)', '<input name="memorial_name">', { cls: 'order-only' })}
    ${field('Preferred times to talk', '<input name="availability" placeholder="e.g. weekday evenings">', { cls: 'consult-only' })}
    ${field('Anything you would like me to know', '<textarea name="message" rows="5"></textarea>')}
    <button class="btn btn-wide" type="submit"><span class="consult-only">Request consultation</span><span class="order-only">Send order request</span></button>
    ${formStatus()}
  </form>
</section>`;

  return layout(data, page, {
    body: `
${pageHead('Custom Urns', page.page_title, site.urns_intro)}
<section class="wrap narrow">
  <div class="callout">
    <p>${esc(site.urn_lead_time)}</p>
  </div>
  <h2>Choosing a size</h2>
  <p>A common guide is one cubic inch of capacity for each pound of body weight. Keepsake urns hold a small portion for sharing between family members.</p>
  <table class="sizes">
    <thead><tr><th scope="col">Size</th><th scope="col">Capacity</th><th scope="col">Suited to</th></tr></thead>
    <tbody>
      <tr><td>Keepsake</td><td>10–50 cu in</td><td>A shared portion</td></tr>
      <tr><td>Standard</td><td>180–220 cu in</td><td>One adult, up to about 200 lb</td></tr>
      <tr><td>Large</td><td>250–300 cu in</td><td>One adult, over 200 lb</td></tr>
      <tr><td>Companion</td><td>350–440 cu in</td><td>Two people together</td></tr>
    </tbody>
  </table>
</section>
<section class="wrap">
  <h2 class="section-title">Examples</h2>
  <ul class="grid">${examples}</ul>
</section>
${form}`,
  });
}

export function customPage(data, page) {
  const { site } = data;
  const form = page.closed
    ? closedNotice(site)
    : `
<section class="wrap narrow">
  <form class="form" data-form="custom" novalidate>
    <input type="hidden" name="form" value="custom">
    ${contactFields()}
    <div class="row">
      ${field('Type of piece', '<select name="piece_type"><option>Tableware set</option><option>Single vessel</option><option>Restaurant / hospitality</option><option>Architectural or large-scale</option><option>Something else</option></select>')}
      ${field('Quantity', '<input type="number" name="quantity" min="1" value="1">')}
    </div>
    <div class="row">
      ${field('Approximate dimensions', '<input name="dimensions" placeholder="e.g. 10&quot; tall">')}
      ${field('Glaze palette', '<input name="glaze" placeholder="e.g. celadon, ash, matte white">')}
    </div>
    <div class="row">
      ${field('Needed by (optional)', '<input type="date" name="needed_by">')}
      ${field('Budget (optional)', '<input name="budget" placeholder="e.g. $300–500">')}
    </div>
    ${field('References & notes', '<textarea name="message" rows="6" data-prefill="ref"></textarea>', { hint: 'Links to images, pieces from the gallery, or anything that helps.' })}
    <button class="btn btn-wide" type="submit">Send request</button>
    ${formStatus()}
  </form>
</section>`;

  return layout(data, page, {
    body: `
${pageHead('Custom Orders', page.page_title, site.custom_intro)}
${page.closed ? '' : `<section class="wrap narrow"><div class="callout"><p>${esc(site.custom_lead_time)}</p></div></section>`}
${form}`,
  });
}

export function aboutPage(data, page) {
  const { site, items } = data;
  const process = [...items.gallery, ...items.shop].slice(0, 3);
  return layout(data, page, {
    body: `
<section class="about-hero wrap">
  <figure>${img(page.hero, `Portrait of ${site.studio_name}`, { eager: true, sizes: '(min-width: 64rem) 45vw, 100vw' })}</figure>
  <div>
    <p class="eyebrow">About</p>
    <h1>${esc(site.about_heading || page.page_title)}</h1>
    <div class="prose">${paras(site.about_bio)}</div>
  </div>
</section>
<section class="wrap narrow">
  <h2>Process</h2>
  <div class="prose">${paras(site.about_process)}</div>
</section>
<section class="wrap">
  <ul class="strip">${process.map((i) => `<li><figure>${img(i.image, i.title)}</figure></li>`).join('')}</ul>
</section>
<section class="wrap narrow">
  <h2>Studio pickup</h2>
  <div class="callout">
    <p>${esc(site.pickup_location)}</p>
    ${site.studio_hours ? `<p class="muted">${esc(site.studio_hours)}</p>` : ''}
  </div>
</section>`,
  });
}

export function notFoundPage(data) {
  const page = { slug: '404', href: withBase('/404.html'), page_title: 'Page not found', meta_description: '' };
  return layout(data, page, {
    body: `${pageHead('', 'Page not found', 'This page may have moved or is no longer available.')}
<section class="wrap narrow"><a class="btn" href="${withBase('/')}">Back to home</a></section>`,
  });
}
