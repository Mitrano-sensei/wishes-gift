<script lang="ts">
  import { onDestroy } from 'svelte';
  import { MAX_SIZE, pickRecordingMime } from './upload';

  let { file = $bindable() }: { file: File | undefined } = $props();

  const MAX_MS = 10 * 60 * 1000;

  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let recording = $state(false);
  let elapsed = $state(0);
  let url = $state('');
  let error = $state('');

  const mmss = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  function releaseMic() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
    clearInterval(timer);
  }

  function setPreview(next: string) {
    if (url) URL.revokeObjectURL(url);
    url = next;
  }

  async function start() {
    error = '';
    const mime = pickRecordingMime((t) => MediaRecorder.isTypeSupported(t));
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      error = 'Micro inaccessible.';
      return;
    }
    file = undefined;
    setPreview('');
    const parts: Blob[] = [];
    let size = 0;
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => {
      parts.push(e.data);
      size += e.data.size;
      if (size >= MAX_SIZE * 0.95) stop();
    };
    recorder.onstop = () => {
      const type = (recorder?.mimeType || mime || 'audio/webm').split(';')[0];
      const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
      file = new File(parts, `enregistrement.${ext}`, { type });
      setPreview(URL.createObjectURL(file));
    };
    const t0 = Date.now();
    elapsed = 0;
    timer = setInterval(() => {
      elapsed = Date.now() - t0;
      if (elapsed >= MAX_MS) stop();
    }, 250);
    recorder.start(1000); // 1 s slices so the size check runs while recording
    recording = true;
  }

  function stop() {
    if (recorder?.state === 'recording') recorder.stop();
    recording = false;
    releaseMic();
  }

  function restart() {
    file = undefined;
    setPreview('');
  }

  onDestroy(() => {
    if (recorder) recorder.onstop = null;
    stop();
    setPreview('');
  });
</script>

<div class="recorder">
  {#if recording}
    <button type="button" class="contrast" onclick={stop}>■ Arrêter</button>
    <span>{mmss(elapsed)}</span>
  {:else if url}
    <!-- svelte-ignore a11y_media_has_caption -->
    <audio controls src={url}></audio>
    <button type="button" class="secondary outline" onclick={restart}>Recommencer</button>
  {:else}
    <button type="button" onclick={start}>● Enregistrer</button>
  {/if}
  {#if error}<small>{error}</small>{/if}
</div>

<style>
  .recorder {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: var(--pico-spacing, 1rem);
  }
  .recorder button {
    width: auto;
    margin: 0;
  }
</style>
