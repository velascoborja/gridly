import { buildAuthorizationServerMetadata } from "@/lib/oauth";
import { corsPreflight, getPublicOrigin, metadataJson } from "@/lib/server/oauth/http";

// OAuth 2.0 Authorization Server Metadata (RFC 8414).
export function GET(request: Request) {
  return metadataJson(buildAuthorizationServerMetadata(getPublicOrigin(request)));
}

export const OPTIONS = corsPreflight;
