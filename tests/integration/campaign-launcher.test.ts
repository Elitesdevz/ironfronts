import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION, type GameLobby } from '@ironfronts/protocol';
import type { AudioManager } from '../../src/audio/audio-manager';
import type { MusicDirector } from '../../src/audio/music-director';
import { createCampaignLauncher } from '../../src/app/campaign-launcher';
import type { CampaignLaunch } from '../../src/app/launch-attempt';
import { createInitialState, createUiStore } from '../../src/ui/ui-state';

const startCampaign = vi.hoisted(() => vi.fn());
const joinGame = vi.hoisted(() => vi.fn());
const screen = vi.hoisted(() => ({
  retry: new EventTarget(), back: new EventTarget(),
  setLoadingStage: vi.fn(), showLoader: vi.fn(), hideLoader: vi.fn(),
  showLaunchError: vi.fn(), startLoadingQuotes: vi.fn(() => vi.fn()),
}));

vi.mock('../../src/app/campaign', () => ({ startCampaign }));
vi.mock('../../src/client/auth-api', () => ({ joinGame }));
vi.mock('../../src/app/loading-screen', () => ({ createLoadingScreen: () => screen }));
vi.mock('../../src/app/dom', () => ({ required: () => ({ hidden: true, style: {} }) }));

function setup(webGpu = true) {
  screen.retry = new EventTarget();
  screen.back = new EventTarget();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', webGpu ? { gpu: {} } : {});
  const store = createUiStore(createInitialState());
  const audio = { setWindEnabled: vi.fn(), setRainEnabled: vi.fn(), setOceanEnabled: vi.fn() } as unknown as AudioManager;
  const music = { setState: vi.fn(() => new Promise(() => {})) } as unknown as MusicDirector;
  const showMenu = vi.fn();
  const launcher = createCampaignLauncher(store, audio, music, showMenu);
  const lobby: GameLobby = {
    gameId: 'world-at-war-2', gameVersion: 'world-at-war@4', name: 'World at War',
    assignedCountryId: 7, countries: [], protocolVersion: PROTOCOL_VERSION,
  };
  return { ...launcher, lobby, showMenu };
}

afterEach(() => {
  vi.resetAllMocks();
  screen.startLoadingQuotes.mockImplementation(() => vi.fn());
  vi.unstubAllGlobals();
});

describe('campaign launch lifecycle', () => {
  it('disposes a failed attempt and retries without waiting for music', async () => {
    const release = vi.fn();
    startCampaign.mockImplementationOnce(async (attempt: CampaignLaunch) => {
      attempt.onDispose(release);
      throw new Error('Renderer failed');
    }).mockResolvedValueOnce(undefined);
    const game = setup();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const completion = game.launch(game.lobby, 7);
      await vi.waitFor(() => expect(screen.showLaunchError).toHaveBeenCalledWith('Renderer failed'));
      expect(release).toHaveBeenCalledOnce();
      screen.retry.dispatchEvent(new Event('click'));
      await completion;
      expect(startCampaign).toHaveBeenCalledTimes(2);
      expect(joinGame).not.toHaveBeenCalled();
      expect(screen.hideLoader).toHaveBeenCalledOnce();
    } finally { errorLog.mockRestore(); }
  });

  it('releases late resources from an abandoned launch without touching the next campaign', async () => {
    let abandoned!: CampaignLaunch;
    let completeAbandoned!: () => void;
    startCampaign.mockImplementationOnce((attempt: CampaignLaunch) => {
      abandoned = attempt;
      return new Promise<void>((resolve) => { completeAbandoned = resolve; });
    });
    const game = setup();
    const completion = game.launch(game.lobby, 7);
    const rejected = expect(completion).rejects.toThrow('Returned to command');
    screen.back.dispatchEvent(new Event('click'));
    await rejected;
    expect(abandoned.signal.aborted).toBe(true);

    startCampaign.mockResolvedValueOnce(undefined);
    await game.launch({ ...game.lobby, gameId: 'europe-at-war-1' }, 7);
    const release = vi.fn();
    abandoned.onDispose(release);
    completeAbandoned();
    expect(release).toHaveBeenCalledOnce();
    expect(screen.hideLoader).toHaveBeenCalledTimes(2);
    expect(screen.showLaunchError).not.toHaveBeenCalled();
  });

  it('launches the campaign and hides the loader when WebGPU is unavailable', async () => {
    startCampaign.mockResolvedValueOnce(undefined);
    const game = setup(false);
    await game.launch(game.lobby, 7);
    expect(startCampaign).toHaveBeenCalledOnce();
    expect(screen.hideLoader).toHaveBeenCalledOnce();
    expect(screen.showLaunchError).not.toHaveBeenCalled();
  });
});
