import { afterEach, describe, expect, it, vi } from 'vitest';

const render = vi.fn();
const unmount = vi.fn();
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render, unmount }) }));
vi.mock('../tutorial-video-styles', () => ({ ensurePlayerStyles: () => Promise.resolve() }));
vi.mock('../../components/TutorialVideoPlayer', () => ({ default: () => null }));

const { mountPlayers, unmountPlayer } = await import('../tutorial-video-mount');

/** A mount placeholder: only its dataset is read (`lang` set, so the page's is never consulted). */
const mount = (dataset: Record<string, string>) =>
  ({ dataset: { lang: 'en', ...dataset } }) as unknown as HTMLElement;

/** The props the player was built with. */
const lastProps = () =>
  render.mock.calls.at(-1)?.[0].props as {
    pictureInPicture: string;
    captionsOff: boolean;
  };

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

describe('mountPlayers: data-captions', () => {
  afterEach(() => render.mockReset());

  it('switches the subtitles off at the start only where the mount says off', async () => {
    await mountPlayers([mount({ videoSrc: '/v.mp4', captions: 'off' })]);
    expect(lastProps().captionsOff).toBe(true);
    await mountPlayers([mount({ videoSrc: '/v.mp4', captions: 'on' })]);
    expect(lastProps().captionsOff).toBe(false);
    await mountPlayers([mount({ videoSrc: '/v.mp4' })]);
    expect(lastProps().captionsOff).toBe(false);
  });
});

describe('unmountPlayer: one stage, a second film', () => {
  it('takes the first player down once, and the stage can be built again', async () => {
    const stage = mount({ videoSrc: '/a.mp4' });
    unmountPlayer(stage);
    expect(unmount).not.toHaveBeenCalled();
    await mountPlayers([stage]);
    unmountPlayer(stage);
    unmountPlayer(stage);
    expect(unmount).toHaveBeenCalledTimes(1);
    render.mockReset();
    await mountPlayers([stage]);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
