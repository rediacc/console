import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TutorialVideoPlayer from '../TutorialVideoPlayer';

/** The player as the server renders it: the real <video> element Video.js 10 puts in the skin. */
function render(pictureInPicture?: 'on' | 'off') {
  return renderToStaticMarkup(
    <TutorialVideoPlayer
      src="/v.mp4"
      posterSrc="/v.jpg"
      title="Video"
      lang="en"
      pictureInPicture={pictureInPicture}
    />
  );
}

/** The opening tag of the one <video>. */
const videoTag = (html: string) => html.match(/<video\b[^>]*>/g) ?? [];

describe('TutorialVideoPlayer pictureInPicture', () => {
  it("'off' puts disablepictureinpicture on the real <video> from creation and marks the shell", () => {
    const html = render('off');
    const tags = videoTag(html);
    expect(tags).toHaveLength(1);
    // React writes the prop's camelCase name, as it does `playsInline`; an HTML document lowercases attribute names
    // (setAttribute and the parser alike), so the browser's <video> carries `disablepictureinpicture`.
    expect(tags[0]).toMatch(/\sdisablepictureinpicture=""/i);
    expect(html).toMatch(/class="tvp-shell tvp-shell--no-pip"/);
  });

  it('absent or on (the inline players, Chromium and Safari dialogs): no attribute, no class', () => {
    for (const html of [render(), render('on')]) {
      expect(videoTag(html)[0]).not.toMatch(/disablepictureinpicture/i);
      expect(html).not.toContain('tvp-shell--no-pip');
      expect(html).toMatch(/class="tvp-shell"/);
    }
  });
});

describe('the skin PiP button with pictureInPicture off', () => {
  it('is hidden by the player stylesheet: the skin ignores the attribute and would keep it where the API exists', () => {
    const css = readFileSync(new URL('../../styles/tutorial-video.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.tvp-shell--no-pip \.media-pip-button \{\s*display: none;\s*\}/);
  });
});

describe('TutorialVideoPlayer subtitles', () => {
  const player = (subtitles?: 'on' | 'off' | 'below') =>
    renderToStaticMarkup(
      <TutorialVideoPlayer
        src="/v.mp4"
        posterSrc="/v.jpg"
        subtitlesSrc="/v.vtt"
        title="Video"
        lang="en"
        subtitles={subtitles}
      />
    );
  const track = (subtitles?: 'on' | 'off' | 'below') =>
    /<track\b[^>]*>/.exec(player(subtitles))?.[0];

  it('are there and on, or there and off', () => {
    expect(track()).toMatch(/\sdefault=""/);
    expect(track('off')).toContain('src="/v.vtt"');
    expect(track('off')).not.toMatch(/\sdefault/);
  });

  it('get a line of their own below the picture, inside the skin, so that full screen has it too', () => {
    const html = player('below');
    expect(track('below')).toMatch(/\sdefault=""/);
    expect(html).toMatch(/class="tvp-root tvp-root--below"/);
    const skin = html.indexOf('media-skin');
    expect(skin).toBeGreaterThan(0);
    expect(html.indexOf('class="tvp-caption tvp-caption--below"')).toBeGreaterThan(skin);
    for (const other of [player(), player('off')]) expect(other).not.toContain('tvp-caption');
  });

  it("are painted by the browser unless the player's own word-by-word overlay paints them", () => {
    const css = readFileSync(new URL('../../styles/tutorial-video.css', import.meta.url), 'utf8');
    const native = /\.tvp-root(\S*)\s+\.media-skin\s+video:not\(\[data-tvp-native-fs\]\)::/g;
    const scopes = [...css.matchAll(native)].map((rule) => rule[1]);
    expect(scopes).toEqual([':has(.tvp-caption)', ':has(.tvp-caption)']);
  });
});

describe('a video in full screen', () => {
  it('takes the whole screen, against the page-wide height of every video', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(read('../../../public/styles/main.css')).toMatch(/\bvideo \{[^}]*height: auto;/);
    expect(read('../../styles/tutorial-video.css')).toMatch(
      /\.tvp-root:not\(\.tvp-root--below\) \.tvp-skin:fullscreen video \{\s*height: 100%;\s*\}/
    );
  });
});
