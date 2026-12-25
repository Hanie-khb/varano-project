'use strict';
/* Server-side SEO: per-page <head> (title, description, canonical, Open Graph), JSON-LD structured data
   (schema.org Product + AggregateOffer + shipping/return details, Store + aggregateRating), static fallback
   body content, /sitemap.xml and /robots.txt. The SPA still renders on top of this on the client.
   Prices: the database stores toman; schema.org wants a currency code, so IRR = toman x 10. */
const SITE = 'ورانو';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ld = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
const irr = t => String(Math.round(t) * 10);
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const fa = n => Number(n).toLocaleString('fa-IR');

function createSeo({ q, cfg }) {
  const base = req => cfg.siteUrl || `${/^https/i.test(req.headers['x-forwarded-proto'] || '') ? 'https' : 'http'}://${String(req.headers.host || 'localhost').replace(/[^\w.:-]/g, '')}`;

  function productData(id) {
    const p = q("SELECT * FROM products WHERE id=? AND status='active'").get(id);
    if (!p) return null;
    const offers = q(`SELECT o.*,s.name shop,s.return_days,s.id sid FROM offers o JOIN shops s ON s.id=o.shop_id
      WHERE o.product_id=? AND o.in_stock=1 AND s.status='active' ORDER BY o.price+o.ship_cost`).all(id);
    if (!offers.length) return null;
    const r = q("SELECT COUNT(*) n, AVG(rating) a FROM reviews WHERE product_id=? AND status='published' AND flagged=0").get(id);
    const cat = q('SELECT name FROM categories WHERE id=?').get(p.category_id);
    return { p, offers, r, cat: cat && cat.name };
  }
  function shopData(id) {
    const s = q("SELECT * FROM shops WHERE id=? AND status='active'").get(id);
    if (!s) return null;
    const r = q("SELECT COUNT(*) n, AVG(rating) a FROM reviews WHERE shop_id=? AND status='published' AND flagged=0").get(id);
    const n = q("SELECT COUNT(*) n FROM offers WHERE shop_id=? AND in_stock=1").get(id).n;
    return { s, r, n };
  }

  function productPage(url, d, img) {
    const { p, offers, r } = d, low = offers[0].price + offers[0].ship_cost, high = offers[offers.length - 1].price + offers[offers.length - 1].ship_cost;
    const specs = JSON.parse(p.specs || '[]');
    const j = {
      '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.id, url,
      ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}), ...(d.cat ? { category: d.cat } : {}),
      ...(img ? { image: [img] } : {}), ...(specs.length ? { description: specs.join('، ') } : {}),
      ...(r.n ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(r.a.toFixed(2)), reviewCount: r.n, bestRating: 5, worstRating: 1 } } : {}),
      offers: {
        '@type': 'AggregateOffer', priceCurrency: 'IRR', lowPrice: irr(Math.min(...offers.map(o => o.price))), highPrice: irr(Math.max(...offers.map(o => o.price))), offerCount: offers.length,
        offers: offers.map(o => ({
          '@type': 'Offer', priceCurrency: 'IRR', price: irr(o.price), availability: 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name: o.shop },
          shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: irr(o.ship_cost), currency: 'IRR' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IR' },
            deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: Math.max(0, o.days - 1), maxValue: o.days, unitCode: 'DAY' } } },
          hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'IR', returnPolicyCategory: o.return_days > 0 ? 'https://schema.org/MerchantReturnFiniteReturnWindow' : 'https://schema.org/MerchantReturnNotPermitted', ...(o.return_days > 0 ? { merchantReturnDays: o.return_days } : {}) },
        })),
      },
    };
    const title = `${clip(p.short_name || p.name, 60)} | مقایسه قیمت و فروشگاه‌ها | ${SITE}`;
    const desc = clip(`قیمت ${p.name} در ${fa(offers.length)} فروشگاه: از ${fa(low)} تا ${fa(high)} تومان با هزینه ارسال، همراه با رضایت واقعی خریداران.`, 160);
    const body = `<article><h1>${esc(p.name)}</h1><p>${esc(desc)}</p>${specs.length ? `<ul>${specs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <h2>قیمت در فروشگاه‌ها</h2><ul>${offers.map(o => `<li>${esc(o.shop)}: ${fa(o.price + o.ship_cost)} تومان با ارسال، تحویل ${fa(o.days)} روز</li>`).join('')}</ul></article>`;
    return { title, desc, jsonld: j, body, og: { type: 'product', image: img } };
  }
  function shopPage(url, d) {
    const { s, r, n } = d;
    const j = { '@context': 'https://schema.org', '@type': 'Store', name: s.name, url, ...(s.website_url ? { sameAs: [s.website_url] } : {}), ...(s.tagline ? { description: s.tagline } : {}),
      ...(s.city ? { address: { '@type': 'PostalAddress', addressLocality: s.city, addressCountry: 'IR' } } : {}),
      ...(r.n ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(r.a.toFixed(2)), reviewCount: r.n, bestRating: 5, worstRating: 1 } } : {}) };
    const title = `${clip(s.name, 50)} | نظر خریداران و قیمت‌ها | ${SITE}`;
    const desc = clip(`${s.name}${s.city ? ' (' + s.city + ')' : ''}${s.tagline ? ' — ' + s.tagline : ''}. ${r.n ? fa(r.n) + ' نظر تأییدشده، ' : ''}${fa(n)} کالا با قیمت و هزینه ارسال شفاف.`, 160);
    return { title, desc, jsonld: j, body: `<article><h1>${esc(s.name)}</h1><p>${esc(desc)}</p></article>`, og: { type: 'website' } };
  }

  /* Returns {status, html} for SPA routes that deserve their own head, else null. */
  function page(req, html, p) {
    const origin = base(req);
    let m, data = null, status = 200, url = origin + p, noindex = false;
    if ((m = /^\/product\/([\w-]+)\/?$/.exec(p))) {
      const d = productData(m[1]); url = `${origin}/product/${m[1]}`;
      if (d) data = productPage(url, d, d.p.image_url ? origin + d.p.image_url : null); else status = 404;
    } else if ((m = /^\/shop\/([\w-]+)\/?$/.exec(p))) {
      const d = shopData(m[1]); url = `${origin}/shop/${m[1]}`;
      if (d) data = shopPage(url, d); else status = 404;
    } else if (/^\/review\/[\w-]+\/?$/.test(p)) noindex = true;
    else return null;
    if (status === 404) noindex = true;
    let out = html;
    if (data) {
      out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(data.title)}</title>`)
        .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(data.desc)}">`)
        .replace(/<meta property="og:[^>]*>\s*/g, '');
      const head = `<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="${SITE}"><meta property="og:locale" content="fa_IR"><meta property="og:type" content="${data.og.type}">
<meta property="og:title" content="${esc(data.title)}"><meta property="og:description" content="${esc(data.desc)}"><meta property="og:url" content="${esc(url)}">${data.og.image ? `<meta property="og:image" content="${esc(data.og.image)}">` : ''}
<script type="application/ld+json">${ld(data.jsonld)}</script>`;
      out = out.replace('</head>', head + '\n</head>').replace('<div id="app"></div>', `<div id="app">${data.body}</div>`);
    }
    if (noindex) out = out.replace('</head>', '<meta name="robots" content="noindex,nofollow">\n</head>');
    return { status, html: out };
  }

  function sitemap(req) {
    const o = base(req), x = [];
    const add = (loc, last) => x.push(`<url><loc>${esc(o + loc)}</loc>${last ? `<lastmod>${last}</lastmod>` : ''}</url>`);
    add('/'); add('/search'); add('/shops'); add('/compare'); add('/about'); add('/terms'); add('/privacy'); add('/contact');
    const snap = {}; q('SELECT product_id,MAX(date) d FROM price_snapshots GROUP BY product_id').all().forEach(r => snap[r.product_id] = r.d);
    q(`SELECT p.id FROM products p WHERE p.status='active' AND EXISTS (SELECT 1 FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.product_id=p.id AND o.in_stock=1 AND s.status='active') ORDER BY p.rowid`).all().forEach(r => add('/product/' + r.id, snap[r.id]));
    q("SELECT id FROM shops WHERE status='active' ORDER BY rowid").all().forEach(r => add('/shop/' + r.id));
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${x.join('\n')}\n</urlset>\n`;
  }
  const robots = req => `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /review/\nDisallow: /uploads/\n\nSitemap: ${base(req)}/sitemap.xml\n`;
  return { page, sitemap, robots };
}
module.exports = { createSeo };
