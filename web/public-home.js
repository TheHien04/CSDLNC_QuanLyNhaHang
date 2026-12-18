(() => {
  function createPublicHome(dependencies) {
    const {
      state,
      t,
      localContent,
      $,
      esc,
      money,
      categoryLabel,
      api,
      displayConnectionNotice
    } = dependencies;

    function dishPlateArt(index) {
      const toppings = [
        '<path d="M33 45c10-17 25-18 37-8 9-12 24-13 40 1l-2 23H33z" fill="#e98269"/><path d="m48 43 36 19m4-25 19 21" stroke="#ffe8ce" stroke-width="5" stroke-linecap="round"/><ellipse cx="78" cy="40" rx="7" ry="3.5" fill="#92ad7b"/>',
        '<path d="M33 45c10-17 25-18 37-8 9-12 24-13 40 1l-2 23H33z" fill="#b34d50"/><path d="m48 43 36 19m4-25 19 21" stroke="#f6c2ac" stroke-width="5" stroke-linecap="round"/>',
        '<path d="M33 45c10-17 25-18 37-8 9-12 24-13 40 1l-2 23H33z" fill="#d6ab73"/><path d="M50 40v28m18-35v37m20-39v37m18-29v25" stroke="#fff0d7" stroke-width="4" stroke-linecap="round"/>',
        '<path d="M33 45c10-17 25-18 37-8 9-12 24-13 40 1l-2 23H33z" fill="#d27a5e"/><path d="m46 44 39 23m7-30 17 21" stroke="#f5dab5" stroke-width="5" stroke-linecap="round"/>'
      ];
      return `<svg viewBox="0 0 144 112" role="presentation" aria-hidden="true"><ellipse cx="72" cy="78" rx="47" ry="14" fill="#d6c6b0"/><rect x="25" y="46" width="94" height="35" rx="17" fill="#304950"/><rect x="31" y="39" width="82" height="35" rx="16" fill="#fffaf1"/>${toppings[index % toppings.length]}<path d="M31 63q41 16 82 0" fill="none" stroke="#ece1d2" stroke-width="2"/></svg>`;
    }

    function renderPublicDishes() {
      const grid = $("#publicMenuGrid");
      if (!grid) return;
      grid.setAttribute("aria-busy", String(state.publicHomeLoading));
      grid.classList.toggle("is-unavailable", state.publicMenuUnavailable);
      if (state.publicMenuUnavailable) {
        grid.innerHTML = publicUnavailableContent("site.menuUnavailable");
        return;
      }
      if (state.publicHomeLoading) {
        grid.innerHTML = `<p class="public-loading-label" role="status">${t("site.menuLoading")}</p>${Array.from({ length: 3 }, () => `<article class="public-dish-card public-skeleton-card" aria-hidden="true"><div class="public-dish-art public-skeleton-block"></div><div class="dish-card-copy"><span class="public-skeleton-block skeleton-line skeleton-line-short"></span><span class="public-skeleton-block skeleton-line"></span><span class="public-skeleton-block skeleton-line skeleton-line-medium"></span><span class="public-skeleton-block skeleton-line skeleton-line-short"></span></div></article>`).join("")}`;
        return;
      }
      if (!state.publicDishes.length) {
        grid.innerHTML = `<div class="public-empty"><span class="empty-dish-shape" aria-hidden="true"></span><p>${t("site.menuEmpty")}</p></div>`;
        return;
      }
      const tones = ["pink", "mint", "yellow", "blue"];
      grid.innerHTML = state.publicDishes.slice(0, 6).map((dish, index) => `<article class="public-dish-card"><div class="public-dish-art" data-tone="${tones[index % tones.length]}"><span class="dish-plate">${dishPlateArt(index)}</span><span class="dish-card-index">H / ${String(index + 1).padStart(2, "0")}</span></div><div class="dish-card-copy"><div class="dish-card-meta"><span>${categoryLabel(dish.category)}</span><span>${t("common.available")}</span></div><h3>${esc(localContent("dish", dish.name))}</h3><p>${esc(localContent("dishDescription", dish.description || ""))}</p><div class="dish-card-foot"><span>${esc(money(dish.price))}</span><button type="button" data-action="show-login" aria-label="${esc(t("site.signInToOrder"))}">↗</button></div></div></article>`).join("");
    }

    function renderPublicLocations() {
      const grid = $("#publicLocations");
      const select = $("#publicBranchSelect");
      if (!grid || !select) return;
      const currentValue = state.publicBranchId;
      grid.setAttribute("aria-busy", String(state.publicHomeLoading));
      select.disabled = state.publicMenuUnavailable || !state.publicBranches.length;
      const selectLabel = state.publicMenuUnavailable ? "site.locationSelectorUnavailable" : "site.allLocations";
      select.innerHTML = `<option value="">${t(selectLabel)}</option>${state.publicBranches.map((branch) => `<option value="${esc(branch.id)}">${esc(localContent("branch", branch.name))}</option>`).join("")}`;
      select.value = currentValue;
      grid.classList.toggle("is-unavailable", state.publicMenuUnavailable);
      if (state.publicMenuUnavailable) {
        grid.innerHTML = publicUnavailableContent("site.locationUnavailable");
        return;
      }
      if (state.publicHomeLoading) {
        grid.innerHTML = `<p class="public-loading-label" role="status">${t("site.locationsLoading")}</p>${Array.from({ length: 3 }, () => `<article class="location-card public-skeleton-card" aria-hidden="true"><div class="location-card-top"><span class="public-skeleton-block skeleton-line skeleton-line-short"></span><span class="public-skeleton-block skeleton-icon"></span></div><span class="public-skeleton-block skeleton-line skeleton-line-medium"></span><span class="public-skeleton-block skeleton-line"></span><div class="public-skeleton-block skeleton-line skeleton-line-medium"></div></article>`).join("")}`;
        return;
      }
      if (!state.publicBranches.length) {
        grid.innerHTML = `<div class="public-empty"><span class="location-pin-art" aria-hidden="true">⌖</span><p>${t("site.locationsEmpty")}</p></div>`;
        return;
      }
      grid.innerHTML = state.publicBranches.map((branch, index) => {
        const phone = String(branch.phone || "").replace(/[^0-9+]/g, "");
        const hours = branch.opensAt && branch.closesAt ? `${esc(branch.opensAt)} – ${esc(branch.closesAt)}` : t("site.locationClosed");
        return `<article class="location-card"><div class="location-card-top"><span class="location-card-index">HANA / ${String(index + 1).padStart(2, "0")}</span><span class="location-pin-art" aria-hidden="true">⌖</span></div><h3>${esc(localContent("branch", branch.name))}</h3><address>${esc(branch.address || "")}</address><div class="location-card-meta"><span><small>${t("site.locationHours")}</small><strong>${hours}</strong></span>${phone ? `<a href="tel:${esc(phone)}">${t("site.locationCall")} <span aria-hidden="true">↗</span></a>` : `<button type="button" data-action="select-public-branch" data-id="${esc(branch.id)}">${t("site.viewMenuAtLocation")}</button>`}</div>${phone ? `<button class="location-view-menu" type="button" data-action="select-public-branch" data-id="${esc(branch.id)}">${t("site.viewMenuAtLocation")} <span aria-hidden="true">↗</span></button>` : ""}</article>`;
      }).join("");
    }

    function publicUnavailableContent(messageKey) {
      const retryButton = state.publicRetryAllowed
        ? `<button class="button button-secondary public-retry" type="button" data-action="retry-public-home">${t("common.retry")}</button>`
        : "";
      return `<div class="public-empty public-empty-error" role="status"><span class="public-status-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg></span><p>${t(messageKey)}</p>${retryButton}</div>`;
    }

    async function loadPublicHome() {
      const menuGrid = $("#publicMenuGrid");
      const locationsGrid = $("#publicLocations");
      if (!menuGrid || !locationsGrid) return;
      const requestId = ++state.publicHomeRequestId;
      state.publicHomeLoading = true;
      state.publicMenuUnavailable = false;
      state.publicRetryAllowed = false;
      renderPublicDishes();
      renderPublicLocations();
      try {
        const query = state.publicBranchId ? `?branchId=${encodeURIComponent(state.publicBranchId)}` : "";
        const data = await api(`/public/home${query}`);
        if (requestId !== state.publicHomeRequestId) return;
        displayConnectionNotice("");
        state.publicHomeLoaded = true;
        state.publicHomeLoading = false;
        state.publicBranches = data.branches || [];
        if (state.publicBranchId && !state.publicBranches.some((branch) => branch.id === state.publicBranchId)) state.publicBranchId = "";
        state.publicDishes = data.dishes || [];
        renderPublicDishes();
        renderPublicLocations();
      } catch (error) {
        if (requestId !== state.publicHomeRequestId) return;
        state.publicHomeLoaded = true;
        state.publicHomeLoading = false;
        state.publicBranches = [];
        state.publicDishes = [];
        state.publicMenuUnavailable = true;
        state.publicRetryAllowed = error.code !== "DATABASE_NOT_CONFIGURED";
        renderPublicDishes();
        renderPublicLocations();
      }
    }

    return { renderPublicDishes, renderPublicLocations, loadPublicHome };
  }

  window.HanaPublicHome = Object.freeze({ create: createPublicHome });
})();
