const INK = "#111510";
const LIME = "#cbfa47";

function attribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function checkedUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("A payment link must start with https://.");
  return parsed.href;
}

export function buttonSnippet(url: string, label = "Pay now"): string {
  const style = `display:inline-block;padding:12px 22px;border-radius:999px;background:${INK};color:${LIME};font:600 16px/1.2 system-ui,sans-serif;text-decoration:none`;
  return `<a href="${attribute(checkedUrl(url))}" target="_blank" rel="noopener" style="${style}">${attribute(label)}</a>`;
}

export function embedSnippet(url: string, title = "Payment"): string {
  const style = "display:block;width:100%;max-width:480px;height:780px;border:0;border-radius:16px";
  return `<iframe src="${attribute(checkedUrl(url))}" title="${attribute(title)}" style="${style}" allow="clipboard-write" loading="lazy"></iframe>`;
}
