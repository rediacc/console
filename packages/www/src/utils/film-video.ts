import {
  loadManifest,
  type ManifestAsset,
  type SparseVideoManifest,
} from '../../scripts/lib/update-video-manifest.ts';
import { cdnBaseUrl } from './media-url.ts';

/**
 * A film of the site (`videos/films/<lang>/<film>.mp4`, `.vertical.mp4`, `.poster.jpg`, `.vtt` in the bucket) for one page.
 *
 * Unlike a solution video (solution-video.ts), a film may exist in English only while its subtitles exist in every
 * language, so only what `src/data/video-manifest.json` records is used and no address is guessed.
 */
export interface FilmSource {
  mp4: string;
  poster: string;
  vertical?: string;
  vtt?: string;
  /**
   * Where the subtitles start. A film's picture has words in the language it speaks: the subtitles of another language
   * stand below it, and those of its own language are there but off.
   */
  captions: 'below' | 'off';
  /** The film speaks English on a page in another language, which the button says. */
  english: boolean;
}

/** The files recorded for a page in `lang`: its own voice where there is one, else the English one. */
function filesFor(films: SparseVideoManifest['films'], film: string, lang: string) {
  const entry = films?.[film];
  const en = entry?.en;
  const own = entry?.[lang];
  // The portrait cut comes from the same language as the film: another one would speak another language.
  const english = lang !== 'en' && !own?.mp4;
  const voice = english ? en : own;
  return { english, voice, published: en?.mp4, poster: own?.poster ?? en?.poster, vtt: own?.vtt };
}

/**
 * The film for a page in `lang`, with the subtitles of the page. Null until the English film and its poster are
 * published. A language without subtitles of its own gets none, since the player would offer the English ones under
 * that language's name. `opts` is the test seam.
 */
export function resolveFilm(
  film: string,
  lang: string,
  opts: { films: SparseVideoManifest['films']; cdnBase: string } | null = null
): FilmSource | null {
  const manifest: SparseVideoManifest = opts
    ? { generatedAt: '', baseUrl: opts.cdnBase, films: opts.films }
    : loadManifest();
  const { english, voice, published, poster, vtt } = filesFor(manifest.films, film, lang);
  if (!published || !voice?.mp4 || !poster) return null;

  const base = cdnBaseUrl(manifest.baseUrl);
  const url = (asset: ManifestAsset) => `${base}/${asset.path.replace(/^\/+/, '')}`;
  return {
    mp4: url(voice.mp4),
    poster: url(poster),
    vertical: voice.vertical && url(voice.vertical),
    vtt: vtt && url(vtt),
    captions: english ? 'below' : 'off',
    english,
  };
}
