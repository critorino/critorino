/* Counts this visit: the page, the site before it, and the word after ?from= in links of our own. No cookie, no
   identifier, and nothing after # or the rest of ?, where payment links keep their order. Only the public site has it. */
const counter = document.querySelector<HTMLMetaElement>('meta[name="critorino-visits"]')?.content;
if (counter && !navigator.webdriver) {
  let host = "";
  try {
    host = new URL(document.referrer).host;
  } catch {
    // Opened directly, or the browser keeps the site before it to itself.
  }
  navigator.sendBeacon(counter, JSON.stringify({ page: location.pathname, host, from: new URLSearchParams(location.search).get("from") ?? "" }));
}
