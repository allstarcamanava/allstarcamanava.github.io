document.addEventListener("DOMContentLoaded", function () {

  const form = document.getElementById("site-search-form");
  const input = document.getElementById("site-search-input");
  const resultsContainer = document.getElementById("site-search-results");
  const status = document.getElementById("site-search-status");

  if (!form || !input || !resultsContainer) {
    return;
  }

  let searchIndex = [];

  fetch("/search.json")
    .then(function (response) {
      if (!response.ok) {
        throw new Error("Unable to load search index.");
      }

      return response.json();
    })
    .then(function (data) {
      searchIndex = data;
    })
    .catch(function (error) {
      console.error("Search error:", error);

      status.textContent =
        "Search is temporarily unavailable.";
    });


  // Text inside the e-magazines, page by page. Loaded the first time someone
  // searches, so other pages stay fast.
  let magazines = null;
  let magazinesLoading = null;

  function loadMagazines() {
    if (!magazinesLoading) {
      magazinesLoading = fetch("/search-magazines.json")
        .then(function (response) {
          if (!response.ok) throw new Error("Unable to load magazine text.");
          return response.json();
        })
        .then(function (data) {
          magazines = data.map(function (issue) {
            issue.normalizedPages = issue.pages.map(normalize);
            return issue;
          });
        })
        .catch(function (error) {
          console.error("Magazine search error:", error);
          magazines = [];
        });
    }
    return magazinesLoading;
  }


  // An issue matches when one of its pages has every word of the search.
  // Pages with the exact phrase come first.
  function searchMagazines(query) {
    if (!magazines) return [];
    const normalizedQuery = normalize(query).trim();
    const terms = normalizedQuery.split(/\s+/).filter(Boolean);
    if (!terms.length) return [];

    const results = [];
    magazines.forEach(function (issue) {
      const pages = [];
      let best = -1;
      let bestScore = 0;
      issue.normalizedPages.forEach(function (text, index) {
        if (!terms.every(function (term) { return text.includes(term); })) return;
        const score = text.includes(normalizedQuery) ? 3 : 1;
        pages.push(index + 1);
        if (score > bestScore) { bestScore = score; best = index; }
      });
      if (pages.length) {
        results.push({ issue: issue, pages: pages, best: best, score: bestScore * 10 + Math.min(pages.length, 9) });
      }
    });
    return results.sort(function (a, b) { return b.score - a.score; });
  }


  function snippetAround(text, query) {
    const lower = text.toLowerCase();
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    let start = lower.indexOf(query.toLowerCase());
    if (start < 0 && words.length) start = lower.indexOf(words[0]);
    if (start < 0) start = 0;
    start = Math.max(0, start - 60);
    let snippet = text.substring(start, start + 220).trim();
    if (start > 0) snippet = "…" + snippet;
    if (start + 220 < text.length) snippet += "…";
    return snippet;
  }


  function createMagazineResult(match, query) {
    const issue = match.issue;
    const article = document.createElement("article");
    article.className = "site-search-result site-search-result--magazine";

    const title = document.createElement("h3");
    const link = document.createElement("a");
    link.href = issue.pdf || "/files/";
    link.textContent = issue.title;
    if (issue.open && typeof window.openFlipbookModal === "function") {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        window.openFlipbookModal(issue.open);
      });
    } else {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    title.appendChild(link);

    const shown = match.pages.slice(0, 6);
    let pagesText = (match.pages.length === 1 ? "page " : "pages ") + shown.join(", ");
    if (match.pages.length > shown.length) pagesText += " and " + (match.pages.length - shown.length) + " more";

    const meta = document.createElement("div");
    meta.className = "site-search-result-meta";
    meta.textContent = "E-Magazine · " + issue.date + " · " + pagesText;

    const excerpt = document.createElement("p");
    excerpt.textContent = snippetAround(issue.pages[match.best], query);

    article.appendChild(title);
    article.appendChild(meta);
    article.appendChild(excerpt);
    return article;
  }


  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }


  function search(query) {

    const normalizedQuery = normalize(query);

    if (!normalizedQuery) {
      return [];
    }

    const terms = normalizedQuery
      .split(/\s+/)
      .filter(Boolean);

    return searchIndex
      .map(function (item) {

        const searchableText = normalize(
          [
            item.title,
            item.content,
            item.excerpt,
            item.type
          ].join(" ")
        );

        let score = 0;

        terms.forEach(function (term) {

          if (normalize(item.title).includes(term)) {
            score += 10;
          }

          if (normalize(item.excerpt).includes(term)) {
            score += 5;
          }

          if (searchableText.includes(term)) {
            score += 2;
          }

        });

        return {
          item: item,
          score: score
        };

      })
      .filter(function (result) {
        return result.score > 0;
      })
      .sort(function (a, b) {
        return b.score - a.score;
      })
      .map(function (result) {
        return result.item;
      });
  }


  function createResult(item, query) {

    const article = document.createElement("article");
    article.className = "site-search-result";

    const title = document.createElement("h3");

    const link = document.createElement("a");
    link.href = item.url;
    link.textContent = item.title;

    title.appendChild(link);


    const meta = document.createElement("div");
    meta.className = "site-search-result-meta";

    let metaText = item.type || "Page";

    if (item.date) {
      metaText += " · " + item.date;
    }

    meta.textContent = metaText;


    const excerpt = document.createElement("p");

    const sourceText =
      item.excerpt ||
      item.content ||
      "";

    const normalizedSource = normalize(sourceText);
    const normalizedQuery = normalize(query);

    let start = normalizedSource.indexOf(normalizedQuery);

    if (start < 0) {
      start = 0;
    }

    const originalStart =
      Math.max(0, start);

    let text =
      sourceText.substring(
        originalStart,
        originalStart + 180
      ).trim();

    if (originalStart > 0) {
      text = "…" + text;
    }

    if (originalStart + 180 < sourceText.length) {
      text += "…";
    }

    excerpt.textContent = text;


    article.appendChild(title);
    article.appendChild(meta);

    if (text) {
      article.appendChild(excerpt);
    }

    return article;
  }


  function displayResults(results, query) {

    resultsContainer.innerHTML = "";

    if (!query) {

      status.textContent = "";

      return;
    }

    const magazineResults = searchMagazines(query);
    const total = results.length + magazineResults.length;

    if (total === 0) {

      status.textContent = magazines
        ? 'No results found for "' + query + '".'
        : 'Searching for "' + query + '"…';

      return;
    }


    status.textContent =
      total +
      (total === 1 ? " result" : " results") +
      ' found for "' +
      query +
      '".' +
      (magazines ? "" : " Still checking the e-magazines…");

    // A shortcut to the magazine matches, which are listed after the rest.
    if (magazineResults.length && results.length) {
      const jump = document.createElement("a");
      jump.href = "#search-magazines";
      jump.className = "site-search-jump";
      jump.textContent = "Also found inside " + magazineResults.length +
        (magazineResults.length === 1 ? " e-magazine issue ↓" : " e-magazine issues ↓");
      status.appendChild(document.createTextNode(" "));
      status.appendChild(jump);
    }

    let magazineGroup = null;
    if (magazineResults.length) {
      const heading = document.createElement("h2");
      heading.className = "site-search-group";
      heading.id = "search-magazines";
      heading.textContent = "Inside the e-magazines (" + magazineResults.length + ")";
      const group = document.createDocumentFragment();
      group.appendChild(heading);
      magazineResults.forEach(function (match) {
        group.appendChild(createMagazineResult(match, query));
      });
      magazineGroup = group;
    }


    const fragment =
      document.createDocumentFragment();

    results.forEach(function (item) {

      fragment.appendChild(
        createResult(item, query)
      );

    });

    resultsContainer.appendChild(fragment);

    // Magazine matches come after the site's own pages and posts.
    if (magazineGroup) resultsContainer.appendChild(magazineGroup);
  }


  function runSearch() {
    const query = input.value.trim();
    displayResults(search(query), query);
  }

  // Load the magazine text on the first search, then refresh the results.
  function ensureMagazines() {
    if (magazines) return;
    loadMagazines().then(function () {
      if (input.value.trim()) runSearch();
    });
  }

  form.addEventListener("submit", function (event) {

    event.preventDefault();

    const query = input.value.trim();

    ensureMagazines();

    const results = search(query);

    displayResults(results, query);

  });


  input.addEventListener("input", function () {

    const query = input.value.trim();

    if (!query) {
      resultsContainer.innerHTML = "";
      status.textContent = "";
      return;
    }

    ensureMagazines();

    const results = search(query);

    displayResults(results, query);

  });

});