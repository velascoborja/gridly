// Some clients (the Gemini app among them) also probe the OpenID discovery path.
// Gridly isn't an OpenID provider, so it serves the same OAuth metadata.
export { GET, OPTIONS } from "../oauth-authorization-server/route";
