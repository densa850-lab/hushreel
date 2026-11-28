import { writeFileSync } from "node:fs";
import type { Ctx, PublishInput, PublishResult, Publisher } from "../types.js";
import { buildYoutubeRequest } from "./youtube-request.js";

/** Never touches the network. Writes the payload that WOULD be sent next to the video, for review. */
export class DryRunPublisher implements Publisher {
  constructor(private ctx: Ctx) {}
  async publish(input: PublishInput): Promise<PublishResult> {
    const preview = { wouldUpload: input.videoPath, youtube: buildYoutubeRequest(input.script, this.ctx.config) };
    const path = input.videoPath.replace(/\.mp4$/i, "") + ".publish-preview.json";
    writeFileSync(path, JSON.stringify(preview, null, 2));
    return { published: false, note: `dry run: nothing uploaded. Payload preview: ${path}` };
  }
}
