import { lookup } from "dns/promises";
import { isIP } from "net";
import * as cheerio from "cheerio";

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

/** Injectable so unit tests do not need real DNS or network access. */
export interface LinkPreviewFetchOptions {
  fetchImpl?: typeof globalThis.fetch;
  resolveHost?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

type StatusError = Error & { statusCode: number };

const MAX_HTML_BYTES = 1024 * 1024; // 1MB
const FETCH_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;

function statusError(message: string, statusCode: number): StatusError {
  return Object.assign(new Error(message), { statusCode });
}

function hasStatusCode(error: unknown): error is StatusError {
  return (
    error instanceof Error &&
    typeof (error as StatusError).statusCode === "number"
  );
}

function normalizeUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw statusError("Invalid URL", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw statusError("Only http/https URLs are supported", 400);
  }
  if (url.username || url.password) {
    throw statusError("URLs with credentials are not supported", 400);
  }
  // Fragments do not affect page metadata.
  url.hash = "";
  return url;
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  // Documentation/test ranges cannot resolve to public content.
  if (a === 192 && b === 0) return true;
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  return false;
}

function isPrivateIpv6(address: string): boolean {
  const value = address.toLowerCase().split("%")[0];
  if (value === "::" || value === "::1") return true;
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  return (
    /^f[cd][0-9a-f]{2}:/.test(value) || // fc00::/7
    /^fe[89ab][0-9a-f]:/.test(value) || // fe80::/10
    /^2001:db8:/.test(value) // documentation
  );
}

function isPrivateAddress(address: string, family: number): boolean {
  return family === 6 ? isPrivateIpv6(address) : isPrivateIpv4(address);
}

async function assertPublicUrl(
  url: URL,
  resolveHost: LinkPreviewFetchOptions["resolveHost"],
): Promise<void> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal"
  ) {
    throw statusError("URL is not allowed", 400);
  }

  // Literal private IPs must be rejected even when DNS resolution is stubbed
  // (and before the request reaches the network).
  const literalFamily = isIP(hostname);
  if (literalFamily !== 0) {
    if (isPrivateAddress(hostname, literalFamily)) {
      throw statusError("URL is not allowed", 400);
    }
    return;
  }

  const resolver = resolveHost ?? ((host: string) => lookup(host, { all: true }));
  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await resolver(hostname);
  } catch {
    throw statusError("Unable to resolve URL", 400);
  }
  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address, entry.family))) {
    throw statusError("URL is not allowed", 400);
  }
}

function absolutize(value: string | undefined, baseUrl: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function clean(text: string | undefined, max: number): string | undefined {
  if (!text) return undefined;
  const value = text.replace(/\s+/g, " ").trim();
  if (!value) return undefined;
  return value.slice(0, max);
}

async function readLimitedHtml(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return (await response.text()).slice(0, MAX_HTML_BYTES);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_HTML_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    const remaining = MAX_HTML_BYTES - total;
    chunks.push(value.subarray(0, remaining));
    total += Math.min(value.byteLength, remaining);
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).toString("utf8");
}

function extractPreview(html: string, baseUrl: string): LinkPreview {
  const $ = cheerio.load(html);
  const meta = (attribute: string, value: string): string | undefined =>
    $(`meta[${attribute}="${value}"]`).attr("content");

  const title = clean(
    meta("property", "og:title") ||
      meta("name", "twitter:title") ||
      $("title").first().text() ||
      $("h1").first().text(),
    300,
  );
  const description = clean(
    meta("property", "og:description") ||
      meta("name", "twitter:description") ||
      meta("name", "description"),
    1000,
  );
  const image = absolutize(
    meta("property", "og:image") ||
      meta("name", "twitter:image") ||
      meta("name", "twitter:image:src"),
    baseUrl,
  );
  const siteName = clean(
    meta("property", "og:site_name") || new URL(baseUrl).hostname,
    200,
  );

  return {
    url: baseUrl,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(image ? { image } : {}),
    ...(siteName ? { siteName } : {}),
  };
}

/**
 * Fetch Open Graph/Twitter metadata for a URL. The URL is supplied by the
 * client because the server cannot inspect E2EE message content.
 */
export async function fetchLinkPreview(
  rawUrl: string,
  options: LinkPreviewFetchOptions = {},
): Promise<LinkPreview> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let url = normalizeUrl(rawUrl);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      await assertPublicUrl(url, options.resolveHost);

      const response = await fetchImpl(url.toString(), {
        signal: controller.signal,
        // Redirects are followed manually so every hop gets the same checks.
        redirect: "manual",
        headers: {
          "user-agent": "chat-link-preview/1.0",
          accept: "text/html,application/xhtml+xml",
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.has("location")
      ) {
        url = normalizeUrl(
          new URL(response.headers.get("location") ?? "", url).toString(),
        );
        continue;
      }

      if (!response.ok) {
        throw statusError(`Failed to fetch URL (${response.status})`, 502);
      }

      const contentType = response.headers.get("content-type") ?? "";
      const finalUrl = response.url || url.toString();
      if (
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml")
      ) {
        // Still render a basic link for non-HTML resources.
        return { url: finalUrl };
      }

      return extractPreview(await readLimitedHtml(response), finalUrl);
    }

    throw statusError("Too many redirects", 502);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw statusError("Timed out fetching URL", 504);
    }
    if (hasStatusCode(error)) throw error;
    throw statusError("Unable to fetch link preview", 502);
  } finally {
    clearTimeout(timeout);
  }
}
