import { Service } from "typedi"

export interface GoogleProfile {
  sub: string
  email: string | null
  name?: string
  givenName?: string
  picture: string | null
}

/** The OAuth authorization code flow against Google. */
@Service()
export class GoogleService {
  get configured(): boolean {
    return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI)
  }

  authorizationUrl(state: string): string {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth")
    url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!)
    url.searchParams.set("redirect_uri", process.env.GOOGLE_REDIRECT_URI!)
    url.searchParams.set("response_type", "code")
    url.searchParams.set("scope", "openid email profile")
    url.searchParams.set("state", state)
    return url.toString()
  }

  async fetchProfile(code: string): Promise<GoogleProfile> {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
        grant_type: "authorization_code",
      }),
    })
    const { access_token } = (await tokenResponse.json()) as { access_token?: string }
    if (!access_token) throw new Error("Google rejected the sign-in code")

    const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${access_token}` },
    })
    const profile = (await response.json()) as { sub?: string; email?: string; name?: string; given_name?: string; picture?: string }
    if (!profile.sub) throw new Error("Google returned no user id")
    return { sub: profile.sub, email: profile.email ?? null, name: profile.name, givenName: profile.given_name, picture: profile.picture ?? null }
  }
}
