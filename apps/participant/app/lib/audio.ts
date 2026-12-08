// One shared audio element, as in the reference version (`playAudio` in participant/tool.js):
// starting a sound stops the one that is playing.
let audio: HTMLAudioElement | null = null;

function element() {
  audio ??= new Audio();
  return audio;
}

// Downloaded files, so a sound that has to follow a click right away does not wait for the network.
const downloaded = new Map<string, Promise<string>>();

export function preloadAudio(src: string) {
  if (!src || downloaded.has(src)) return;
  const url = fetch(src)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.statusText))))
    .then((b) => URL.createObjectURL(b))
    .catch(() => src);
  downloaded.set(src, url);
}

// A play that is still waiting for its download must not start after a newer play or pause.
let request = 0;

/** Resolves false when the browser blocks playing (autoplay restrictions). */
export async function playAudio(src: string): Promise<boolean> {
  const a = element();
  a.pause();
  const own = ++request;
  const pre = downloaded.get(src);
  const url = pre ? await pre : src;
  if (own !== request) return true;
  a.src = url;
  a.dataset.src = src;
  try {
    await a.play();
    return true;
  } catch {
    // A play cut off by a newer play or pause is not blocked.
    return own !== request;
  }
}

export function pauseAudio() {
  request++;
  audio?.pause();
}
