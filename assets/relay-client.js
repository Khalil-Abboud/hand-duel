// Each player has one session, one polling loop and an ordered send queue.
class RoomConnection {
  open = false;
  cursor = 0;
  sequence = 0;
  received = 0;
  queue = Promise.resolve();
  controller = new AbortController();
  interruptions = new Set();

  async start(room, count) {
    try {
      const session = room
        ? await this.request("/join", { room })
        : await this.request("/create", { count });
      if (this.closed) return;
      this.session = { room: room || session.room, token: session.token };
      if (room) this.activate();
      else this.onRoom(session.room);
      this.poll();
    } catch (error) {
      this.fail(error);
    }
  }

  get closed() {
    return this.controller.signal.aborted;
  }

  activate() {
    this.open = true;
    this.onOpen();
  }

  async request(path, body) {
    const response = await fetch("https://hand-duel-mvp.grittyblimp1.chatgpt.site/api/rooms" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(10000)])
    });
    if (!response.ok) {
      const error = new Error("Room service returned " + response.status);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async withRetry(path, body) {
    let delay = 500;
    while (!this.closed) {
      try {
        const result = await this.request(path, body);
        if (this.closed) return;
        if (this.interruptions.delete(path) && !this.interruptions.size) this.onRecovered();
        return result;
      } catch (error) {
        if (this.closed) return;
        if (error.status < 500 && ![408, 429].includes(error.status)) throw error;
        this.interruptions.add(path);
        this.onInterrupted();
        await new Promise(resolve => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 4000);
      }
    }
  }

  send(message) {
    if (!this.open) return;
    // A lost response can cause the relay to receive the same action twice.
    const data = { ...structuredClone(message), sequence: ++this.sequence };
    this.queue = this.queue.then(() => this.withRetry("/send", { ...this.session, data }))
      .catch(error => this.fail(error));
  }

  async poll() {
    try {
      const data = await this.withRetry("/poll", { ...this.session, after: this.cursor });
      if (this.closed) return;
      if (data.joined && !this.open) this.activate();
      for (const packet of data.messages) {
        if (this.closed) return;
        this.cursor = packet.id;
        const message = JSON.parse(packet.payload);
        if (Number.isInteger(message.sequence)) {
          if (message.sequence <= this.received) continue;
          this.received = message.sequence;
        }
        this.onMessage(message);
      }
      if (!this.closed) this.timer = setTimeout(() => this.poll(), 500);
    } catch (error) {
      this.fail(error);
    }
  }

  fail(error) {
    if (this.closed) return;
    this.close();
    this.onError(error);
  }

  close() {
    this.open = false;
    this.controller.abort();
    clearTimeout(this.timer);
  }
}
