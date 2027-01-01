/**
 * The share tags of a page with a published video (solution, persona and sector pages).
 *
 * The video replaces the old teaser and social post text (media-pipeline.md): a link shared
 * on a network shows the video's poster as its picture, and networks that play Open Graph
 * video get the landscape mp4. Title and description stay the page's own, already
 * localized, so nothing here adds a string.
 *
 * No `twitter:player`: X plays a video card only from a hosted player page (an HTML page
 * in an iframe), which the site does not have, so the card stays `summary_large_image`
 * with the poster.
 *
 * Pure and Node-free, so BaseLayout.astro renders exactly what the unit test checks.
 */

/** The landscape cut and its poster frame are both 1920x1080 (media-pipeline.md, "Outputs"). */
export const SHARE_VIDEO_SIZE = { width: 1920, height: 1080 } as const;

/** BaseLayout's own default picture size, kept for pages without a video. */
export const DEFAULT_OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

export interface ShareVideo {
  /** Absolute URL of the poster frame (og:image). */
  poster: string;
  /** Absolute URL of the landscape mp4 (og:video). */
  mp4: string;
  width: number;
  height: number;
}

export interface MetaTag {
  /** `property` for Open Graph, `name` for Twitter, as the head writes them. */
  attr: 'property' | 'name';
  key: string;
  content: string;
}

/**
 * The picture and video tags of the head, in order. Without a video: the page's
 * `ogImage` at the default size, exactly what BaseLayout wrote before. With one: the
 * poster at the video's size, then og:video with its secure URL (https only), type and
 * size. `twitter:image` follows og:image either way.
 */
export function shareMediaTags(ogImage: string, video?: ShareVideo): MetaTag[] {
  const image = video?.poster ?? ogImage;
  const size = video ? { width: video.width, height: video.height } : DEFAULT_OG_IMAGE_SIZE;
  const tags: MetaTag[] = [
    { attr: 'property', key: 'og:image', content: image },
    { attr: 'property', key: 'og:image:width', content: String(size.width) },
    { attr: 'property', key: 'og:image:height', content: String(size.height) },
  ];
  if (video) {
    tags.push({ attr: 'property', key: 'og:video', content: video.mp4 });
    if (video.mp4.startsWith('https://')) {
      tags.push({ attr: 'property', key: 'og:video:secure_url', content: video.mp4 });
    }
    tags.push(
      { attr: 'property', key: 'og:video:type', content: 'video/mp4' },
      { attr: 'property', key: 'og:video:width', content: String(video.width) },
      { attr: 'property', key: 'og:video:height', content: String(video.height) }
    );
  }
  tags.push({ attr: 'name', key: 'twitter:image', content: image });
  return tags;
}
