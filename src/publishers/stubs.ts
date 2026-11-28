import type { Publisher, PublishInput, PublishResult } from "../types.js";

export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}

/** Documented stub. Use the official Instagram Graph API (Content Publishing) only. */
export class InstagramPublisher implements Publisher {
  async publish(_input: PublishInput): Promise<PublishResult> {
    throw new NotImplementedError(
      "Instagram publishing is not implemented in v0.1. Implement it with the official Instagram Graph API content publishing flow " +
        "(create a media container for a REELS video, then publish it): https://developers.facebook.com/docs/instagram-platform/content-publishing . " +
        "It requires a professional account, your own Meta app and a hosted video URL. No scraping or login automation.",
    );
  }
}

/** Documented stub. Use the official TikTok Content Posting API only. */
export class TiktokPublisher implements Publisher {
  async publish(_input: PublishInput): Promise<PublishResult> {
    throw new NotImplementedError(
      "TikTok publishing is not implemented in v0.1. Implement it with the official Content Posting API (Direct Post or upload as draft): " +
        "https://developers.tiktok.com/doc/content-posting-api-get-started . It requires your own approved TikTok developer app and user authorization. " +
        "No scraping or login automation.",
    );
  }
}
