import { Handlers } from "$fresh/server.ts";
import { getAuthHeaders, getSupabaseUrl } from "../../utils/api.ts";

function downloadUnavailable(retryAfter = "5") {
  return new Response(
    "This download couldn't start. Please try again shortly.",
    {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": retryAfter,
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}

// API route to download file and redirect to boom page
export const handler: Handlers = {
  async GET(req) {
    const url = new URL(req.url);
    const fileId = url.searchParams.get("id")?.trim() ?? "";
    const pathParam = url.searchParams.get("path");
    const downloadParam = url.searchParams.get("download");

    if (
      !fileId ||
      !/^[A-Za-z0-9_-]{3,128}$/.test(fileId) ||
      (pathParam && (pathParam.length > 256 || pathParam.includes("..")))
    ) {
      return new Response(null, {
        status: 302,
        headers: { Location: "/boom" },
      });
    }

    const supabaseUrl = getSupabaseUrl();

    if (!supabaseUrl) {
      return downloadUnavailable();
    }

    // Download from edge function
    const downloadUrl = new URL(
      `${supabaseUrl}/functions/v1/get-file`,
    );
    downloadUrl.searchParams.set("id", fileId);
    if (pathParam) {
      downloadUrl.searchParams.set("path", pathParam);
    }
    if (downloadParam) {
      downloadUrl.searchParams.set("download", downloadParam);
    }
    const authHeaders = getAuthHeaders();

    // Check if browser is requesting a byte range (for video/audio scrubbing)
    const rangeHeader = req.headers.get("Range");

    try {
      const edgeFunctionHeaders = {
        ...authHeaders,
        ...(rangeHeader && { "Range": rangeHeader }),
      };

      // Deliberately NOT using utils/api.ts's fetchWithTimeout here: this
      // fetch's response.body gets streamed straight through to the client
      // below, so the same AbortSignal would cover the whole download, not
      // just the connect — a short deadline would kill a legitimate slow/
      // large file transfer, not just a hung edge function.
      const response = await fetch(downloadUrl.toString(), {
        headers: edgeFunctionHeaders,
        redirect: "manual", // Important: Handle redirects manually
      });

      // If the edge function redirects (e.g. to /boom), we should follow or handle it
      if (response.status === 302 || response.status === 301) {
        const location = response.headers.get("Location");
        return new Response(null, {
          status: 302,
          headers: {
            Location: location || "/boom",
            "Cache-Control": "no-store, max-age=0",
          },
        });
      }

      if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
          return downloadUnavailable(
            response.headers.get("Retry-After") ?? "5",
          );
        }
        return new Response(null, {
          status: 302,
          headers: { Location: "/boom", "Cache-Control": "no-store" },
        });
      }

      // Stream the file
      const contentType = response.headers.get("Content-Type") ||
        "application/octet-stream";
      const contentDisposition = response.headers.get("Content-Disposition") ||
        "attachment";

      const headers = new Headers();
      headers.set("Content-Type", contentType);
      headers.set("Content-Disposition", contentDisposition);
      headers.set(
        "Cache-Control",
        response.headers.get("Cache-Control") ??
          "no-cache, no-store, must-revalidate",
      );

      // Add Content-Length header for proper media playback and download progress
      const contentLength = response.headers.get("Content-Length");
      if (contentLength) {
        headers.set("Content-Length", contentLength);
      }
      const acceptRanges = response.headers.get("Accept-Ranges");
      if (acceptRanges) {
        headers.set("Accept-Ranges", acceptRanges);
      }

      // Handle range requests for video/audio scrubbing (206 Partial Content)
      if (response.status === 206) {
        const contentRange = response.headers.get("Content-Range");

        if (contentRange) {
          headers.set("Content-Range", contentRange);
        }

        return new Response(response.body, {
          status: 206,
          headers,
        });
      }

      // Keep the download response free of page-refresh headers. The one-use
      // link is already consumed server-side; navigating away can interrupt a
      // slow stream before the browser finishes saving it.
      return new Response(response.body, { headers });
    } catch (error) {
      console.error("Download error:", error);
      return downloadUnavailable();
    }
  },
};
