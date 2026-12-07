// Edge Function: Upload to Bucket
// Uploads content (file/text/link) to a file bucket

import { serve } from "https://deno.land/std@0.216.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  checkBucketPinRateLimit,
  checkRateLimit,
  createRateLimitResponse,
  getClientIP,
} from "../_shared/rate-limit.ts";
import { createCorsResponse, getCorsHeaders } from "../_shared/cors.ts";
import { validateFile } from "../_shared/file-validation.ts";
import { requestHasValidPass } from "../_shared/license.ts";

type BucketContentMetadata = Record<string, unknown>;
type UploadContentType = "file" | "text" | "link";

async function sha256Hex(value: string): Promise<string> {
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(value),
  );
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyOwnerToken(
  storedToken: string,
  incomingToken: string,
): Promise<boolean> {
  if (storedToken.length === 64) {
    return (await sha256Hex(incomingToken)) === storedToken;
  }

  return storedToken === incomingToken;
}

async function verifyPassword(
  storedHash: string | null,
  incomingPassword: string | null,
): Promise<boolean> {
  if (!storedHash || !incomingPassword) return false;

  if (storedHash.includes(":")) {
    const [saltHex, hashHex] = storedHash.split(":");
    return (await sha256Hex(saltHex + incomingPassword)) === hashHex;
  }

  return (await sha256Hex(incomingPassword)) === storedHash;
}

serve(async (req) => {
  // Handle CORS
  if (req.method === "OPTIONS") {
    return createCorsResponse(req);
  }

  try {
    // Supporter pass raises the request ceiling and file size cap.
    const hasPass = await requestHasValidPass(req);

    // Free: 15/hour; supporter pass: 100/hour per IP.
    const clientIP = getClientIP(req);
    const rateLimitResult = await checkRateLimit(clientIP, {
      scope: "upload-to-bucket",
      windowMs: 60 * 60 * 1000, // 1 hour
      maxRequests: hasPass ? 100 : 15,
    });
    if (rateLimitResult.isLimited) {
      return createRateLimitResponse(rateLimitResult, getCorsHeaders(req));
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const url = new URL(req.url);
    const bucketCode = url.searchParams.get("bucket_code");

    if (!bucketCode) {
      return new Response(
        JSON.stringify({ error: "bucket_code required" }),
        {
          headers: {
            ...getCorsHeaders(req),
            "Content-Type": "application/json",
          },
          status: 400,
        },
      );
    }

    // Get bucket
    const { data: bucket, error: bucketError } = await supabase
      .from("file_buckets")
      .select("*")
      .eq("bucket_code", bucketCode)
      .single();

    if (bucketError || !bucket) {
      return new Response(
        JSON.stringify({ error: "Invalid bucket" }),
        {
          headers: {
            ...getCorsHeaders(req),
            "Content-Type": "application/json",
          },
          status: 404,
        },
      );
    }

    // Check if bucket is already full
    if (!bucket.is_empty) {
      return new Response(
        JSON.stringify({
          error: "Bucket is full. Download current content first.",
        }),
        {
          headers: {
            ...getCorsHeaders(req),
            "Content-Type": "application/json",
          },
          status: 400,
        },
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let contentData: string | null = null;
    let contentMetadata: BucketContentMetadata = {};
    let uploadedContentType: UploadContentType = "text";
    let ownerToken: string | null = null;
    let password: string | null = null;
    let uploadedStoragePath: string | null = null;

    const authorizeUpload = async (): Promise<Response | null> => {
      if (ownerToken) {
        const isTokenValid = await verifyOwnerToken(
          bucket.owner_token,
          ownerToken,
        );

        if (!isTokenValid) {
          return new Response(
            JSON.stringify({ error: "Invalid owner token" }),
            {
              headers: {
                ...getCorsHeaders(req),
                "Content-Type": "application/json",
              },
              status: 403,
            },
          );
        }
      } else if (bucket.is_password_protected) {
        if (password) {
          const pinLimit = await checkBucketPinRateLimit(bucketCode, clientIP);
          if (pinLimit) {
            return createRateLimitResponse(pinLimit, getCorsHeaders(req));
          }
        }
        if (!(await verifyPassword(bucket.password_hash, password))) {
          return new Response(
            JSON.stringify({ error: "Locker PIN required or invalid" }),
            {
              headers: {
                ...getCorsHeaders(req),
                "Content-Type": "application/json",
              },
              status: 401,
            },
          );
        }
      }

      return null;
    };

    // Handle file upload (multipart/form-data)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File;
      ownerToken = formData.get("owner_token") as string | null;
      password = formData.get("password") as string | null;

      if (!file) {
        return new Response(
          JSON.stringify({ error: "No file provided" }),
          {
            headers: {
              ...getCorsHeaders(req),
              "Content-Type": "application/json",
            },
            status: 400,
          },
        );
      }

      const authFailure = await authorizeUpload();
      if (authFailure) return authFailure;

      // Validate file
      const validation = validateFile(file);
      if (!validation.valid) {
        return new Response(
          JSON.stringify({ error: validation.error }),
          {
            headers: {
              ...getCorsHeaders(req),
              "Content-Type": "application/json",
            },
            status: 400,
          },
        );
      }

      // Upload file to storage
      // Pass File object directly - arrayBuffer conversion can cause truncation
      const fileId = crypto.randomUUID();
      const fileName = `bucket-${bucketCode}-${fileId}`;

      const { error: uploadError } = await supabase.storage
        .from("qr-files")
        .upload(fileName, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      uploadedStoragePath = fileName;
      contentData = fileId;
      uploadedContentType = "file";
      const title = formData.get("title") as string | null;
      const description = formData.get("description") as string | null;
      const creator = formData.get("creator") as string | null;

      contentMetadata = {
        filename: file.name,
        size: file.size,
        mimetype: file.type,
        storage_path: fileName,
        ...(title && { title }),
        ...(description && { description }),
        ...(creator && { creator }),
      };
    } else {
      // Handle text or link (JSON)
      let body;
      try {
        body = await req.json();
      } catch {
        return new Response(
          JSON.stringify({ error: "Invalid JSON body" }),
          {
            headers: {
              ...getCorsHeaders(req),
              "Content-Type": "application/json",
            },
            status: 400,
          },
        );
      }
      const { type, content } = body;
      ownerToken = typeof body.owner_token === "string"
        ? body.owner_token
        : null;
      password = typeof body.password === "string" ? body.password : null;

      if (!type || !content || typeof content !== "string") {
        return new Response(
          JSON.stringify({ error: "type and content required" }),
          {
            headers: {
              ...getCorsHeaders(req),
              "Content-Type": "application/json",
            },
            status: 400,
          },
        );
      }

      // Server-side length caps: the client textarea stops at 2,900 chars
      // (QR capacity), but nothing stopped a raw POST from stuffing megabytes
      // into content_data. Generous headroom, hard ceiling.
      const maxLength = type === "link" ? 2048 : 10_000;
      if (content.length > maxLength) {
        return new Response(
          JSON.stringify({
            error: `Content too long (max ${maxLength} characters)`,
          }),
          {
            headers: {
              ...getCorsHeaders(req),
              "Content-Type": "application/json",
            },
            status: 400,
          },
        );
      }

      const authFailure = await authorizeUpload();
      if (authFailure) return authFailure;

      if (type === "text") {
        contentData = content;
        uploadedContentType = "text";
        const rawStyle = body.note_style;
        const validHeaders = new Set(["ribbon", "ticket", "minimal"]);
        const validTexts = new Set(["poster", "letter", "typewriter"]);
        const noteStyle = rawStyle && typeof rawStyle === "object" &&
            validHeaders.has(String(rawStyle.header ?? "")) &&
            validTexts.has(String(rawStyle.text ?? ""))
          ? { header: String(rawStyle.header), text: String(rawStyle.text) }
          : undefined;
        contentMetadata = {
          length: content.length,
          ...(noteStyle ? { note_style: noteStyle } : {}),
        };
      } else if (type === "link") {
        contentData = content;
        uploadedContentType = "link";
        contentMetadata = { url: content };
      } else {
        return new Response(
          JSON.stringify({ error: "Invalid type. Must be 'text' or 'link'" }),
          {
            headers: {
              ...getCorsHeaders(req),
              "Content-Type": "application/json",
            },
            status: 400,
          },
        );
      }
    }

    // Update bucket with content
    const { data: updatedBucket, error: updateError } = await supabase
      .from("file_buckets")
      .update({
        content_type: uploadedContentType,
        content_data: contentData,
        content_metadata: contentMetadata,
        is_empty: false,
        download_started_at: null,
        last_filled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", bucket.id)
      .eq("is_empty", true)
      .select("id")
      .maybeSingle();

    if (updateError) {
      if (uploadedStoragePath) {
        await supabase.storage.from("qr-files").remove([uploadedStoragePath]);
      }
      throw updateError;
    }

    if (!updatedBucket) {
      if (uploadedStoragePath) {
        await supabase.storage.from("qr-files").remove([uploadedStoragePath]);
      }

      return new Response(
        JSON.stringify({
          error:
            "Bucket was filled by someone else. Download current content first.",
        }),
        {
          headers: {
            ...getCorsHeaders(req),
            "Content-Type": "application/json",
          },
          status: 409,
        },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Content uploaded to bucket",
        content_type: uploadedContentType,
        is_empty: false,
      }),
      {
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("Upload to bucket failed:", error);
    return new Response(
      JSON.stringify({
        error: "An unexpected error occurred. Please try again.",
      }),
      {
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
});
