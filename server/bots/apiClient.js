export class BotApiClient {
  constructor(baseUrl, email, password) {
    this.baseUrl = baseUrl;
    this.email = email;
    this.password = password;
    this.token = null;
  }

  async fetchJson(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers,
      signal: AbortSignal.timeout(options.timeoutMs || 15000),
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  }

  async login() {
    let result;
    try {
      result = await this.fetchJson("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: this.email, password: this.password }),
      });
    } catch (error) {
      throw new Error(`Login request failed: ${error.name}`);
    }
    if (!result.response.ok || typeof result.data.token !== "string") {
      throw new Error(`Bot login failed (${result.response.status}). Check the account and local credentials.`);
    }
    this.token = result.data.token;
  }

  async request(path, options = {}) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!this.token) await this.login();
      let result;
      try {
        result = await this.fetchJson(path, options);
      } catch (error) {
        if (attempt === 2) throw new Error(`Bot API request failed: ${error.name}`);
        await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** attempt)));
        continue;
      }

      if (result.response.status === 401 && attempt === 0) {
        this.token = null;
        await this.login();
        continue;
      }
      if ([429, 500, 502, 503, 504].includes(result.response.status) && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** attempt) + Math.floor(Math.random() * 250)));
        continue;
      }
      if (!result.response.ok) {
        throw new Error(`Bot API request failed (${result.response.status}).`);
      }
      return result.data;
    }
    throw new Error("Bot API request failed after retries.");
  }

  async createPost(text) {
    return this.request("/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, taggedUsers: "[]" }),
    });
  }
}
