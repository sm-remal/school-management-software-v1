import QRCode from "qrcode";
import { queryString, type VerifyQuery } from "./verification.types";

// QR codes on printed certificates, TCs and ID cards point to the public
// /verify page. They are printed only once NEXT_PUBLIC_SITE_URL holds the
// final public address (for example https://example.edu.bd); while it is empty
// nothing is printed, so no card carries a wrong or temporary address. See
// docs/VERIFICATION.md#qr-codes.

// The public address without a trailing slash, or null when it is not set or
// is not an http(s) address.
const siteUrl = (value: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string | null => {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
};

const verifyLink = (query: VerifyQuery, base: string | null = siteUrl()): string | null =>
  base ? `${base}/verify?${queryString(query)}` : null;

// The QR code as an inline SVG, or null when there is no link.
const qrSvg = async (link: string | null): Promise<string | null> =>
  link ? QRCode.toString(link, { type: "svg", margin: 0, errorCorrectionLevel: "M" }) : null;

export { qrSvg, siteUrl, verifyLink };
