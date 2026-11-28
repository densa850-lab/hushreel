import type { Config } from "../config/schema.js";
import type { Script } from "../types.js";

export interface YoutubeInsertRequest {
  part: string[];
  notifySubscribers: boolean;
  requestBody: {
    snippet: {
      title: string;
      description: string;
      tags: string[];
      categoryId: string;
      defaultLanguage?: string;
      defaultAudioLanguage?: string;
    };
    status: {
      privacyStatus: "private" | "unlisted" | "public";
      selfDeclaredMadeForKids: boolean;
      containsSyntheticMedia: boolean;
    };
  };
}

function clampTags(tags: string[], maxChars = 450): string[] {
  const out: string[] = [];
  let used = 0;
  for (const t of tags.map((x) => x.replace(/[<>]/g, "").trim()).filter(Boolean)) {
    if (used + t.length + 1 > maxChars) break;
    if (out.includes(t)) continue;
    out.push(t);
    used += t.length + 1;
  }
  return out;
}

/** Pure function: builds the exact videos.insert payload. Used by the real publisher and by the dry-run preview. */
export function buildYoutubeRequest(script: Script, config: Config): YoutubeInsertRequest {
  const yt = config.youtube;
  let title = script.title.replace(/[<>]/g, "").trim();
  if (title.length > 100) title = title.slice(0, 99).trimEnd() + "…";
  let description = script.description.replace(/[<>]/g, "").trim();
  if (yt.addShortsTag && !/#shorts/i.test(description + title)) description = `${description}\n\n#Shorts`.trim();
  if (description.length > 4900) description = description.slice(0, 4900);
  const lang = yt.defaultLanguage ?? config.language;
  return {
    part: ["snippet", "status"],
    notifySubscribers: yt.notifySubscribers,
    requestBody: {
      snippet: {
        title,
        description,
        tags: clampTags([...script.tags, ...yt.tags]),
        categoryId: yt.categoryId,
        defaultLanguage: lang,
        defaultAudioLanguage: lang,
      },
      status: {
        privacyStatus: yt.privacyStatus,
        selfDeclaredMadeForKids: yt.madeForKids,
        containsSyntheticMedia: yt.containsSyntheticMedia,
      },
    },
  };
}
