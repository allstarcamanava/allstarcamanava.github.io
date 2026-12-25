---
layout: default
title: Partners
permalink: /partners/
---

<section class="page-hero">
  <div class="container">
    <p class="eyebrow">Our Partners</p>
    <h1>Partners</h1>
    <p class="page-intro">
      We are grateful to the organizations and individuals who support
      the Rotary E-Club of All Star CAMANAVA in creating meaningful
      service and community impact. Support them, and you support our projects too.
    </p>
    <div class="partners-hero-cta">
      <a href="mailto:recallstarcamanava@gmail.com?subject=Partnership%20inquiry" class="btn btn-solid">Become a partner <span aria-hidden="true">→</span></a>
    </div>
  </div>
</section>

<style>
  .partners-hero-cta { margin-top: 22px; }
  .visually-hidden { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .partners-tools { display: flex; flex-wrap: wrap; gap: 14px 18px; align-items: center; margin-bottom: 28px; }
  .partners-search input { width: 300px; max-width: 100%; padding: 12px 18px; border: 1px solid var(--line); border-radius: 999px; font: inherit; background: #fff; }
  .partners-search input:focus { outline: 3px solid var(--gold); outline-offset: 2px; border-color: #049393; }
  .partners-filters { display: flex; flex-wrap: wrap; gap: 8px; }
  .partners-chip { font: inherit; font-size: .88rem; font-weight: 600; padding: 8px 16px; border-radius: 999px; border: 0; cursor: pointer; color: #037a7a;
    background: linear-gradient(180deg,#fff 0%,#f1fbfb 60%,#e3f4f4 100%); box-shadow: inset 0 2px 0 #fff, 0 0 0 1.5px #9fdede; transition: transform .15s ease; }
  .partners-chip:hover { transform: translateY(-1px); box-shadow: inset 0 2px 0 #fff, 0 0 0 1.5px #00cccc; }
  .partners-chip.is-active { color: #fff; background: radial-gradient(120% 90% at 50% 0%, #4fe3e3 0%, rgba(79,227,227,0) 55%), linear-gradient(180deg, #0fb9b9 0%, #049393 60%, #037a7a 100%); box-shadow: inset 0 2px 0 rgba(255,255,255,.55), inset 0 -3px 0 rgba(0,0,0,.16); }
  .partners-chip:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }
  .partners-grid-v2 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
  .partner-card-v2 { display: flex; flex-direction: column; background: #fff; border: 1px solid var(--line); border-radius: 18px; overflow: hidden; transition: transform .25s ease, box-shadow .25s ease, border-color .25s ease; }
  .partner-card-v2:hover { transform: translateY(-4px); border-color: #00cccc; box-shadow: 0 18px 34px -18px rgba(0,80,80,.4); }
  .partner-card-v2[hidden] { display: none; }
  .partner-v2-media { display: flex; align-items: center; justify-content: center; height: 200px; background: linear-gradient(180deg,#f6fbfb,#e8f5f5); border-bottom: 1px solid var(--line); }
  .partner-v2-media img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .partner-v2-body { display: flex; flex-direction: column; gap: 10px; padding: 20px 22px 22px; flex: 1; }
  .partner-v2-cat { font-size: .72rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #037a7a; }
  .partner-v2-body h2 { font-size: 1.15rem; line-height: 1.25; margin: 0; }
  .partner-v2-body h2 a { color: inherit; text-decoration: none; }
  .partner-v2-body h2 a:hover { color: #037a7a; }
  .partner-v2-tagline { margin: 0; color: #4C6C6E; font-size: .95rem; line-height: 1.5; }
  .partner-v2-body .partner-roles { margin: 0; }
  .partner-v2-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 6px; }
  .partner-v2-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px; border-radius: 999px; font-size: .85rem; font-weight: 600; color: #037a7a; text-decoration: none;
    background: linear-gradient(180deg,#fff 0%,#f1fbfb 60%,#e3f4f4 100%); box-shadow: inset 0 2px 0 #fff, 0 0 0 1.5px #9fdede; transition: transform .15s ease, box-shadow .15s ease; }
  .partner-v2-btn svg { width: 15px; height: 15px; fill: currentColor; }
  .partner-v2-btn:hover { transform: translateY(-1px); color: #025f5f; background: linear-gradient(180deg,#e9fbfb 0%,#c9f0f0 60%,#ade6e6 100%); box-shadow: inset 0 2px 0 rgba(255,255,255,.8), 0 0 0 1.5px #00cccc; }
  .partner-v2-btn:focus-visible, .partner-v2-body a:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }
  .partner-v2-body .partner-link { font-weight: 700; color: #037a7a; text-decoration: none; }
  .partners-none { margin: 20px 0 0; color: #4C6C6E; }
  .partners-join { margin-top: 48px; display: flex; align-items: center; justify-content: space-between; gap: 22px; flex-wrap: wrap; padding: 30px 32px; border-radius: 20px; background: linear-gradient(135deg,#037a7a,#049393 55%,#0fb9b9); color: #fff; }
  .partners-join h2 { color: #fff; margin: 0 0 6px; }
  .partners-join p { margin: 0; color: #e6fbfb; max-width: 620px; }
  .partners-join .btn.btn-solid { box-shadow: inset 0 2px 0 rgba(255,255,255,.55), inset 0 -4px 0 rgba(0,0,0,.16), 0 0 0 2px rgba(255,255,255,.85), 0 8px 18px -6px rgba(0,40,40,.45); }
  @media (max-width: 960px) { .partners-grid-v2 { grid-template-columns: repeat(2, 1fr); } }
  @media (max-width: 640px) { .partners-grid-v2 { grid-template-columns: 1fr; } .partner-v2-media { height: 180px; } .partners-search input { width: 100%; } .partners-search { flex: 1 1 100%; } }
  @media (prefers-reduced-motion: reduce) { .partner-card-v2, .partners-chip, .partner-v2-btn { transition: none; } .partner-card-v2:hover { transform: none; } }
</style>

<section class="partners-section">
  <div class="container">

    {% if site.partners and site.partners.size > 0 %}

      {% assign sorted_partners = site.partners | sort: "order" %}
      {% assign partner_cats = sorted_partners | map: "category" | compact | uniq | sort %}

      <div class="partners-tools">
        <label class="partners-search">
          <span class="visually-hidden">Search partners</span>
          <input type="search" id="partnerSearch" placeholder="Search partners or services…" autocomplete="off">
        </label>
        <div class="partners-filters" role="group" aria-label="Filter by category">
          <button type="button" class="partners-chip is-active" data-cat="">All</button>
          {% for cat in partner_cats %}
            <button type="button" class="partners-chip" data-cat="{{ cat | escape }}">{{ cat }}</button>
          {% endfor %}
        </div>
      </div>

      <div class="partners-grid partners-grid-v2" id="partnersGrid">

        {% for partner in sorted_partners %}
          {% capture search_text %}{{ partner.partner_name }} {{ partner.tagline }} {{ partner.category }} {{ partner.description }}{% endcapture %}
          <article class="partner-card-v2" data-cat="{{ partner.category | escape }}" data-search="{{ search_text | downcase | strip_newlines | escape }}">

            <a href="{{ partner.url | relative_url }}" class="partner-v2-media" tabindex="-1" aria-hidden="true">
              {% if partner.logo and partner.logo != "" %}
                <img src="{% if partner.logo contains '://' %}{{ partner.logo }}{% else %}{{ partner.logo | relative_url }}{% endif %}" alt="" loading="lazy" decoding="async">
              {% endif %}
            </a>

            <div class="partner-v2-body">
              {% if partner.category %}<span class="partner-v2-cat">{{ partner.category }}</span>{% endif %}
              <h2><a href="{{ partner.url | relative_url }}">{{ partner.partner_name }}</a></h2>
              {% if partner.tagline %}
                <p class="partner-v2-tagline">{{ partner.tagline }}</p>
              {% elsif partner.description %}
                <p class="partner-v2-tagline">{{ partner.description | truncatewords: 14 }}</p>
              {% endif %}

              {% if partner.roles and partner.roles.size > 0 %}
                <div class="partner-roles">
                  {% for role in partner.roles %}
                    {% if role and role != "" %}
                      <span class="partner-role">{{ role }}</span>
                    {% endif %}
                  {% endfor %}
                </div>
              {% endif %}

              <div class="partner-v2-actions">
                {% if partner.phone %}
                  {% assign tel = partner.phone | remove: " " | remove: "(" | remove: ")" | remove: "-" %}
                  <a href="tel:{{ tel }}" class="partner-v2-btn" aria-label="Call {{ partner.partner_name | escape }}">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1L6.6 10.8z"/></svg>
                    Call
                  </a>
                {% endif %}
                {% if partner.email %}
                  <a href="mailto:{{ partner.email }}" class="partner-v2-btn" aria-label="Email {{ partner.partner_name | escape }}">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zm8 7.2L4.8 7.4V17h14.4V7.4L12 12.2zM5.6 6.8L12 11l6.4-4.2H5.6z"/></svg>
                    Email
                  </a>
                {% endif %}
                {% if partner.facebook %}
                  <a href="{{ partner.facebook }}" class="partner-v2-btn" target="_blank" rel="noopener noreferrer" aria-label="{{ partner.partner_name | escape }} on Facebook">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.87.25-1.46 1.5-1.46h1.5V4.5a20 20 0 00-2.2-.1c-2.2 0-3.7 1.34-3.7 3.8v2.3H8v3h2.6V21h2.9z"/></svg>
                    Facebook
                  </a>
                {% endif %}
                {% assign w = partner.website | strip %}
                {% if w != "" %}
                  {% unless w contains "://" %}{% assign w = "https://" | append: w %}{% endunless %}
                  <a href="{{ w }}" class="partner-v2-btn" target="_blank" rel="noopener noreferrer" aria-label="{{ partner.partner_name | escape }} website">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 100 18 9 9 0 000-18zm6.9 8h-3a14 14 0 00-1.3-5.4A7 7 0 0118.9 11zM12 5.1c.9 1.2 1.7 3.3 1.9 5.9h-3.8c.2-2.6 1-4.7 1.9-5.9zM9.4 5.6A14 14 0 008.1 11h-3a7 7 0 014.3-5.4zM5.1 13h3a14 14 0 001.3 5.4A7 7 0 015.1 13zm6.9 5.9c-.9-1.2-1.7-3.3-1.9-5.9h3.8c-.2 2.6-1 4.7-1.9 5.9zm2.6-.5a14 14 0 001.3-5.4h3a7 7 0 01-4.3 5.4z"/></svg>
                    Website
                  </a>
                {% endif %}
              </div>

              <a href="{{ partner.url | relative_url }}" class="partner-link">View details <span aria-hidden="true">→</span></a>
            </div>
          </article>
        {% endfor %}

      </div>

      <p class="partners-none" id="partnersNone" hidden>No partners match. Try another word or category.</p>

      <div class="partners-join">
        <div>
          <h2>Grow with a club that serves</h2>
          <p>Partners are listed here, featured in our SINAGTALA e-bulletin and invited to join our service projects.</p>
        </div>
        <a href="mailto:recallstarcamanava@gmail.com?subject=Partnership%20inquiry" class="btn btn-solid">Become a partner <span aria-hidden="true">→</span></a>
      </div>

    {% else %}

      <div class="partners-empty">
        <h2>Our Partners</h2>
        <p>
          We look forward to building partnerships with organizations
          that share our commitment to service and community.
        </p>
      </div>

    {% endif %}

  </div>
</section>

<script>
  (function () {
    var grid = document.getElementById('partnersGrid');
    if (!grid) return;
    var cards = grid.querySelectorAll('.partner-card-v2');
    var input = document.getElementById('partnerSearch');
    var chips = document.querySelectorAll('.partners-chip');
    var none = document.getElementById('partnersNone');
    var cat = '';
    function apply() {
      var q = (input.value || '').trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (c) {
        var ok = (!cat || c.getAttribute('data-cat') === cat) && (!q || c.getAttribute('data-search').indexOf(q) !== -1);
        c.hidden = !ok;
        if (ok) shown++;
      });
      none.hidden = shown !== 0;
    }
    chips.forEach(function (b) {
      b.addEventListener('click', function () {
        chips.forEach(function (x) { x.classList.remove('is-active'); x.setAttribute('aria-pressed', 'false'); });
        b.classList.add('is-active'); b.setAttribute('aria-pressed', 'true');
        cat = b.getAttribute('data-cat');
        apply();
      });
    });
    input.addEventListener('input', apply);
  })();
</script>