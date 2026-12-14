// types/modules/mediaPlayer/mediaPlayer.d.ts

declare module '@mscode/api' {

  export type MediaPlayerKind = 'audio' | 'video';

  export interface MediaBackend {
    readonly element: HTMLMediaElement;
    load(url: string, mimeHint?: string): Promise<void>;
    play(): Promise<void>;
    pause(): void;
    seek(time: number): void;
    setVolume(v: number): void;
    setMuted(m: boolean): void;
    setRate(r: number): void;
    destroy(): void;
  }

  export interface MediaBackendFactory {
    id: string;
    /** Higher wins. Built-in Html5 is priority 0. */
    priority: number;
    canHandle?: (filePath: string, kind: MediaPlayerKind) => boolean;
    create: (kind: MediaPlayerKind) => MediaBackend;
  }

  export interface MediaVisualizerProps {
    playing: boolean;
    label?: string;
    size?: number;
    artUrl?: string | null;
    onToggle?: () => void;
    currentTime?: number;
    duration?: number;
  }

  export interface MediaVisualizerContribution {
    id: string;
    name: string;
    priority: number;
    component: any; // React.FC<MediaVisualizerProps>
  }

  export interface MediaEngineSnapshot {
    state: 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';
    currentTime: number;
    duration: number;
    volume: number;
    muted: boolean;
    rate: number;
    error: string | null;
  }

  export interface OpenMediaOptions {
    mode?: MediaPlayerKind;
    focus?: boolean;
  }

  export namespace mediaPlayer {
    /**
     * Open a media file in the built-in VLC Player tab.
     * @example
     * mscode.mediaPlayer.open('/path/to/song.mp3');
     */
    export function open(uri: string, options?: OpenMediaOptions): void;

    /**
     * Register a custom playback backend. Returns a dispose function.
     * @example
     * const dispose = mscode.mediaPlayer.registerBackend({
     *   id: 'myext.ffmpeg',
     *   priority: 20,
     *   canHandle: (path) => path.endsWith('.mkv'),
     *   create: (kind) => new MyFfmpegBackend(kind),
     * });
     */
    export function registerBackend(factory: MediaBackendFactory): () => void;
    export function unregisterBackend(id: string): void;
    export function listBackends(): ReadonlyArray<MediaBackendFactory>;

    /**
     * Register a custom audio visualizer component.
     */
    export function registerVisualizer(contrib: MediaVisualizerContribution): () => void;
    export function unregisterVisualizer(id: string): void;
    export function listVisualizers(): ReadonlyArray<MediaVisualizerContribution>;
    export function setPreferredVisualizer(id: string | null): void;

    export function getActivePlayer(): unknown | null;
    export function getActiveMediaTabId(): string | null;
    export function getActiveSnapshot(): MediaEngineSnapshot | null;
    export function pauseAll(): void;
  }
}
