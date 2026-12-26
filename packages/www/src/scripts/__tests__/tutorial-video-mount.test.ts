import { afterEach, describe, expect, it, vi } from 'vitest';

const render = vi.fn();
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render }) }));
vi.mock('../tutorial-video-styles', () => ({ ensurePlayerStyles: () => Promise.resolve() }));
vi.mock('../../components/TutorialVideoPlayer', () => ({ default: () => null }));

const { mountPlayers } = await import('../tutorial-video-mount');

/** A mount placeholder: only its dataset is read (`lang` set, so the page's is never consulted). */
const mount = (dataset: Record<string, string>) =>
  ({ dataset: { lang: 'en', ...dataset } }) as unknown as HTMLElement;

/** The props the player was built with. */
const lastProps = () => render.mock.calls.at(-1)?.[0].props as { pictureInPicture: string };

describe('mountPlayers: data-pip', () => {
  afterEach(() => render.mockReset());

  it('builds the player with picture-in-picture off when the dialog\'s stage asks (data-pip="off")', async () => {
    await mountPlayers([mount({ videoSrc: '/v.mp4', pip: 'off' })]);
    expect(lastProps().pictureInPicture).toBe('off');
  });

  it('leaves it on for every inline mount (no data-pip) and for a dialog that says on', async () => {
    await mountPlayers([mount({ videoSrc: '/v.mp4' })]);
    expect(lastProps().pictureInPicture).toBe('on');
    await mountPlayers([mount({ videoSrc: '/v.mp4', pip: 'on' })]);
    expect(lastProps().pictureInPicture).toBe('on');
  });
});
