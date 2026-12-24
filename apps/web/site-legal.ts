/* Who runs the site, written into its legal pages. Each copy of the site fills in its own when it is built. */

export interface Operator {
  name: string;
  /** Company or tax number. */
  id: string;
  address: string;
  /** Colombia's rules on personal data ask for one. */
  phone: string;
  /** Two letters, as in CO. Its law and its courts apply. */
  country: string;
  email: string;
  /** A Telegram address or an email, where people write. */
  contact: string;
}

export const operatorFrom = (env: Record<string, string | undefined>, contact: string): Operator => ({
  name: env["CRITORINO_OPERATOR"] ?? "", id: env["CRITORINO_OPERATOR_ID"] ?? "", address: env["CRITORINO_OPERATOR_ADDRESS"] ?? "", phone: env["CRITORINO_OPERATOR_PHONE"] ?? "",
  country: /^[A-Za-z]{2}$/.exec(env["CRITORINO_OPERATOR_COUNTRY"] ?? "")?.[0].toUpperCase() ?? "", email: env["CRITORINO_OPERATOR_EMAIL"] ?? "", contact,
});

/** Colombia asks a seller there for a visible link to the authority that protects consumers. The same one looks after personal data. */
export const AUTHORITIES: Readonly<Record<string, { name: string; url: string }>> = {
  CO: { name: "Superintendencia de Industria y Comercio", url: "https://www.sic.gov.co" },
};

const WITH_ARTICLE = new Set(["AE", "DO", "GB", "NL", "PH", "US"]);

const TEXTS = {
  en: {
    operator: "Operator", id: "Company or tax number", address: "Address", phone: "Phone", email: "Email", contact: "Contact",
    nobody: "the person or company that published this site", support: "[a support ticket](/support)", nowhere: "the contact details in the terms of service",
    law: (country: string) => `the law of ${country}`, home: "the country where the operator is established", there: "that country",
    consumers: (country: string, link: string) => `- **Consumer authority.** In ${country} it is the ${link}.`,
    data: (country: string, link: string) => `In ${country} it is the ${link}, and it asks you to write to us first.`,
  },
  es: {
    operator: "Operador", id: "Identificación tributaria", address: "Dirección", phone: "Teléfono", email: "Correo", contact: "Contacto",
    nobody: "la persona o empresa que publica este sitio", support: "[un caso de soporte](/support)", nowhere: "los datos de contacto de los términos del servicio",
    law: (country: string) => `la ley de ${country}`, home: "el país donde está establecido el operador", there: "ese país",
    consumers: (country: string, link: string) => `- **Autoridad de consumo.** En ${country} es la ${link}.`,
    data: (country: string, link: string) => `En ${country} es la ${link}, que pide que nos escribas primero.`,
  },
} as const;

const linked = (contact: string): string => {
  const telegram = /^https:\/\/t\.me\/(\w+)$/.exec(contact)?.[1];
  return telegram ? `[@${telegram}](${contact}) (Telegram)` : contact;
};

export const longDate = (date: string, language: "en" | "es"): string =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(language === "es" ? "es-CO" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function legalText(text: string, language: "en" | "es", operator: Operator, updated: string): string {
  const say = TEXTS[language];
  const named = operator.country ? new Intl.DisplayNames([language], { type: "region" }).of(operator.country) ?? "" : "";
  const country = language === "en" && WITH_ARTICLE.has(operator.country) ? `the ${named}` : named;
  const authority = AUTHORITIES[operator.country];
  const link = authority && `[${authority.name}](${authority.url})`;
  const identity = [
    [say.operator, operator.name || say.nobody], [say.id, operator.id], [say.address, [operator.address, named].filter(Boolean).join(", ")], [say.phone, operator.phone], [say.email, operator.email],
    [say.contact, [say.support, linked(operator.contact)].filter(Boolean).join(", ")],
  ].filter(([, value]) => value).map(([label, value]) => `- **${label}:** ${value}`).join("\n");
  return text
    .replaceAll("%IDENTITY%", identity)
    .replaceAll("%CONTACT%", linked(operator.contact) || say.nowhere)
    .replaceAll("%LAW%", say.law(country || say.home))
    .replaceAll("%COURTS%", country || say.there)
    .replaceAll("%AUTHORITY%", link ? say.consumers(named, link) : "")
    .replaceAll("%DATA_AUTHORITY%", link ? say.data(named, link) : "")
    .replaceAll("%UPDATED%", longDate(updated, language));
}
