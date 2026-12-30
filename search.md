---
layout: default
title: "Search"
description: "Search the Rotary E-Club of All Star CAMANAVA website."
permalink: /search/
---

<section class="block search-page">

  <div class="container">

    <div class="block-head">

      <span class="eyebrow">
        Site Search
      </span>

      <h1>
        Search the site
      </h1>

      <p>
        Find bulletins, projects, announcements, history and more, including words inside our e-magazines.
      </p>

    </div>

    <div class="site-search">

      <form
        class="site-search-form"
        id="site-search-form"
        role="search"
      >

        <label
          for="site-search-input"
          class="sr-only"
        >
          Search the site
        </label>

        <input
          type="search"
          id="site-search-input"
          class="site-search-input"
          placeholder="Search bulletins, projects, magazines..."
          autocomplete="off"
        >

        <button
          type="submit"
          class="btn btn-solid"
        >
          Search
        </button>

      </form>

      <div
        class="site-search-status"
        id="site-search-status"
        aria-live="polite"
      ></div>

      <div
        class="site-search-results"
        id="site-search-results"
      ></div>

    </div>

  </div>

</section>

<style>
  .site-search-group { font-size: 1.05rem; margin: 28px 0 8px; padding-top: 18px; border-top: 1px solid var(--line); scroll-margin-top: 100px; }
  .site-search-jump { font-weight: 600; color: var(--tiffany-dark); white-space: nowrap; }
</style>

{% include flipbook-modal.html %}

<script src="{{ '/assets/js/search.js' | relative_url }}"></script>