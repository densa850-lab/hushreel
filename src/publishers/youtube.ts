import { createReadStream, statSync } from "node:fs";
import { OAuth2Client } from "google-auth-library";
import type { Ctx, PublishInput, PublishResult, Publisher } from "../types.js";
import { buildYoutubeRequest } from "./youtube-request.js";
import { loadToken, readClientCreds, saveToken } from "./youtube-auth.js";

/**
 * Official YouTube Data API v3 `videos.insert` with the user's own OAuth token.
 * Never used in --dry-run. The googleapis client is imported lazily so dry runs never load it.
 */
export class YoutubePublisher implements Publisher {
  constructor(private ctx: Ctx) {}

  async publish(input: PublishInput): Promise<PublishResult> {
    const token = loadToken(this.ctx.env);
    if (!token) throw new Error('No YouTube token found. Run "hushreel auth youtube" first.');
    const creds = readClientCreds(this.ctx.env);
    const auth = new OAuth2Client({ clientId: creds.clientId, clientSecret: creds.clientSecret });
    auth.setCredentials(token);
    auth.on("tokens", (t) => saveToken({ ...token, ...t }, this.ctx.env));

    const { youtube } = await import("@googleapis/youtube");
    const yt = youtube({ version: "v3", auth });
    const req = buildYoutubeRequest(input.script, this.ctx.config);
    this.ctx.log.info(`uploading to YouTube as ${req.requestBody.status.privacyStatus} (${(statSync(input.videoPath).size / 1e6).toFixed(1)} MB)...`);
    const res = await yt.videos.insert({
      part: req.part,
      notifySubscribers: req.notifySubscribers,
      requestBody: req.requestBody,
      media: { body: createReadStream(input.videoPath) },
    });
    const id = res.data.id ?? undefined;
    return { published: true, id, url: id ? `https://www.youtube.com/shorts/${id}` : undefined, note: `privacy=${req.requestBody.status.privacyStatus}` };
  }
}
