(function () {
  const localeBundles = window.HanaLocales || {};
  const dictionaries = Object.fromEntries(Object.entries(localeBundles).map(([code, bundle]) => [code, bundle.messages]));
  const contentLabels = Object.fromEntries(Object.entries(localeBundles).map(([code, bundle]) => [code, bundle.contentLabels || {}]));
  if (!['vi', 'en', 'ja'].every((code) => dictionaries[code])) throw new Error('Hana locale data did not load.');
  function localizeContent(kind, value) {
    const text = String(value ?? '');
    return contentLabels[locale]?.[kind]?.[text] || text;
  }
  const supported = Object.keys(dictionaries);
  let locale = localStorage.getItem("hana-language") || (navigator.language.toLowerCase().startsWith("ja") ? "ja" : navigator.language.toLowerCase().startsWith("en") ? "en" : "vi");
  if (!supported.includes(locale)) locale = "vi";
  const localeCurrencies = { vi: "VND", en: "EUR", ja: "JPY" };
  const savedCurrency = localStorage.getItem("hana-currency");
  let hasCurrencyPreference = ["VND", "EUR", "JPY"].includes(savedCurrency);
  let activeCurrency = hasCurrencyPreference ? savedCurrency : (localeCurrencies[locale] || "VND");
  function translate(key, values = {}) {
    let result = dictionaries[locale][key] || dictionaries.vi[key] || key;
    for (const [name, value] of Object.entries(values)) result = result.replaceAll(`{{${name}}}`, String(value));
    return result;
  }
  function setLocale(value) {
    if (!supported.includes(value)) return;
    locale = value;
    if (!hasCurrencyPreference) activeCurrency = localeCurrencies[locale] || "VND";
    localStorage.setItem("hana-language", locale);
    document.documentElement.lang = locale;
    document.title = translate("site.documentTitle");
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = translate("site.documentDescription");
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      const key = node.dataset.i18n;
      const content = translate(key);
      if (content.includes("<br") || content.includes("<em>")) node.innerHTML = content;
      else node.textContent = content;
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => { node.placeholder = translate(node.dataset.i18nPlaceholder); });
    document.querySelectorAll("[data-i18n-aria]").forEach((node) => { node.setAttribute("aria-label", translate(node.dataset.i18nAria)); });
    document.querySelectorAll("[data-i18n-title]").forEach((node) => { node.title = translate(node.dataset.i18nTitle); });
    document.querySelectorAll("#languageSelect,#appLanguageSelect,#publicLanguageSelect").forEach((select) => { select.value = locale; });
    document.querySelectorAll("#currencySelect,#appCurrencySelect,#publicCurrencySelect").forEach((select) => { select.value = activeCurrency; });
    window.dispatchEvent(new CustomEvent("hana-language-changed", { detail: { locale } }));
  }
  function setCurrency(value) {
    if (!["VND", "EUR", "JPY"].includes(value)) return;
    hasCurrencyPreference = true;
    activeCurrency = value;
    localStorage.setItem("hana-currency", activeCurrency);
    document.querySelectorAll("#currencySelect,#appCurrencySelect,#publicCurrencySelect").forEach((select) => { select.value = activeCurrency; });
    window.dispatchEvent(new CustomEvent("hana-currency-changed", { detail: { currency: activeCurrency } }));
  }
  window.HanaI18n = { t: translate, setLocale, getLocale: () => locale, localizeContent, setCurrency, getCurrency: () => activeCurrency };
  document.addEventListener("DOMContentLoaded", () => setLocale(locale), { once: true });
})();
