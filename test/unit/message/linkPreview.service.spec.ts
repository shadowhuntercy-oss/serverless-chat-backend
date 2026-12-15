import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchLinkPreview,
  type LinkPreviewFetchOptions,
} from "../../../src/services/linkPreview.service";

const publicHost = async () => [{ address: "93.184.216.34", family: 4 }];

function htmlResponse(html: string): Response {
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

describe("fetchLinkPreview", () => {
  it("extracts Open Graph metadata and resolves relative images", async () => {
    const html = `
      <html><head>
        <meta property="og:title" content="Example   Page" />
        <meta property="og:description" content="A useful   page" />
        <meta property="og:image" content="/cover.png" />
        <meta property="og:site_name" content="Example" />
      </head><body><h1>Ignored</h1></body></html>
    `;
    const options: LinkPreviewFetchOptions = {
      resolveHost: publicHost,
      fetchImpl: async () => htmlResponse(html),
    };

    const preview = await fetchLinkPreview("https://example.com/story", options);

    assert.deepEqual(preview, {
      url: "https://example.com/story",
      title: "Example Page",
      description: "A useful page",
      image: "https://example.com/cover.png",
      siteName: "Example",
    });
  });

  it("follows redirects but rejects private destinations", async () => {
    let requestCount = 0;
    const options: LinkPreviewFetchOptions = {
      resolveHost: publicHost,
      fetchImpl: async () => {
        requestCount++;
        if (requestCount === 1) {
          return new Response(null, {
            status: 302,
            headers: { location: "http://127.0.0.1/latest" },
          });
        }
        return htmlResponse("<title>Never reached</title>");
      },
    };

    await assert.rejects(
      fetchLinkPreview("https://example.com/start", options),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 400);
        return true;
      },
    );
    assert.equal(requestCount, 1);
  });

  it("returns a bare preview for non-HTML responses", async () => {
    const options: LinkPreviewFetchOptions = {
      resolveHost: publicHost,
      fetchImpl: async () =>
        new Response("not html", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    };

    assert.deepEqual(await fetchLinkPreview("https://example.com/api", options), {
      url: "https://example.com/api",
    });
  });

  it("rejects unsupported protocols", async () => {
    await assert.rejects(fetchLinkPreview("file:///etc/passwd"), (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 400);
      return true;
    });
  });
});
