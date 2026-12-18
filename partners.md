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
      service and community impact.
    </p>
  </div>
</section>

<style>
  /* Bigger partner images: the image touches the edges of its box on the
     side that limits it (top and bottom for tall ads, left and right for
     wide ones). Nothing is cropped. Kept here so it applies right away. */
  .partners-grid .partner-logo {
    min-height: 0;
    height: 300px;
    padding: 0;
  }
  .partners-grid .partner-logo img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  /* Phones: picture on top, description below */
  @media (max-width: 640px) {
    .partners-grid .partner-card { display: flex; flex-direction: column; }
    .partners-grid .partner-logo { height: 220px; min-height: 0; border-right: 0; border-bottom: 1px solid var(--line); }
    .partners-grid .partner-logo img { height: 100%; }
  }
</style>

<section class="partners-section">
  <div class="container">

    {% if site.partners and site.partners.size > 0 %}

      {% assign sorted_partners = site.partners | sort: "order" %}

      <div class="partners-grid">

        {% for partner in sorted_partners %}

          <a
            href="{{ partner.url | relative_url }}"
            class="partner-card"
          >

            {% if partner.logo and partner.logo != "" %}
              <div class="partner-logo">
                <img
                  src="{{ partner.logo | relative_url }}"
                  alt="{{ partner.partner_name }}"
                  loading="lazy"
                >
              </div>
            {% endif %}

            <div class="partner-content">

              {% if partner.partner_name and partner.partner_name != "" %}
                <h2>{{ partner.partner_name }}</h2>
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

              {% if partner.description and partner.description != "" %}
                <p>{{ partner.description }}</p>
              {% endif %}

              <span class="partner-link">
                View Details
                <span aria-hidden="true">→</span>
              </span>

            </div>

          </a>

        {% endfor %}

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