import { buildProtectedResourceMetadata } from "@/lib/oauth";
import { corsPreflight, getPublicOrigin, metadataJson } from "@/lib/server/oauth/http";

// OAuth 2.0 Protected Resource Metadata (RFC 9728) for the MCP endpoint.
export function GET(request: Request) {
  return metadataJson(buildProtectedResourceMetadata(getPublicOrigin(request)));
}

export const OPTIONS = corsPreflight;
