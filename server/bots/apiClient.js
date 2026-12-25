export class BotApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.token = null;
  }

  async request(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...options,
        headers,
        signal: AbortSignal.timeout(options.timeoutMs || 15000),
      });
    } catch (error) {
      throw new Error(`Bot API request timed out or failed: ${error.name}`);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Bot API ${response.status}: ${data.message || "Request failed"}`);
    return data;
  }

  async login(email, password) {
    const data = await this.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!data.token) throw new Error("Login succeeded without a token.");
    this.token = data.token;
  }

  async createPost(text) {
    return this.request("/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, taggedUsers: "[]" }),
    });
  }
}
