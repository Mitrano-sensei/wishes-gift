<script module lang="ts">
  import Quill from 'quill';
  import 'quill/dist/quill.snow.css';
  import { FONTS, SIZES } from '../lib/richtext';

  // Inline styles instead of ql-* classes, so the viewer needs no Quill CSS.
  // Mutate the built-in attributors: the clipboard uses these same instances when pasting HTML back in.
  const Font = Quill.import('attributors/style/font') as { whitelist: string[] };
  const Size = Quill.import('attributors/style/size') as { whitelist: string[] };
  Font.whitelist = FONTS;
  Size.whitelist = SIZES;
  Quill.register({ 'formats/font': Font, 'formats/size': Size } as never, true);

  const toolbar = [
    [{ font: [false, ...FONTS] }, { size: [SIZES[0], false, SIZES[1], SIZES[2]] }],
    ['bold', 'italic', 'underline'],
    [{ color: [] }, { background: [] }],
    ['link', { list: 'ordered' }, { list: 'bullet' }],
    ['clean'],
  ];
</script>

<script lang="ts">
  import { onMount } from 'svelte';

  let { value = $bindable('') }: { value?: string } = $props();
  let el: HTMLDivElement;

  onMount(() => {
    const quill = new Quill(el, { theme: 'snow', modules: { toolbar } });
    quill.clipboard.dangerouslyPasteHTML(value);
    quill.on('text-change', () => {
      // shortcut: Quill 2.0.3 writes every space as &nbsp;, which stops line wrapping;
      // turning them back collapses runs of spaces. Drop when Quill fixes getSemanticHTML.
      value = quill.getSemanticHTML().replaceAll('&nbsp;', ' ');
    });
  });
</script>

<div class="rich">
  <div bind:this={el}></div>
</div>

<style>
  .rich {
    margin-bottom: var(--pico-spacing, 1rem);
  }
  .rich :global(.ql-toolbar.ql-snow) {
    border-radius: 6px 6px 0 0;
    background: #f4f4f4;
  }
  /* Undo Pico's button look inside the toolbar. */
  .rich :global(.ql-toolbar.ql-snow button) {
    width: 28px;
    height: 24px;
    margin: 0;
    padding: 3px 5px;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }
  .rich :global(.ql-snow .ql-picker.ql-font) {
    width: 10rem;
  }
  .rich :global(.ql-snow .ql-picker.ql-font .ql-picker-label:not([data-value])::before),
  .rich :global(.ql-snow .ql-picker.ql-font .ql-picker-item:not([data-value])::before) {
    content: 'Par défaut';
  }
  /* Picker labels: Quill names only its built-in values. Keep in sync with FONTS and SIZES. */
  .rich :global(.ql-snow .ql-font [data-value='Playfair Display']::before) {
    content: 'Playfair Display';
    font-family: 'Playfair Display';
  }
  .rich :global(.ql-snow .ql-font [data-value='Dancing Script']::before) {
    content: 'Dancing Script';
    font-family: 'Dancing Script';
  }
  .rich :global(.ql-snow .ql-font [data-value='Caveat']::before) {
    content: 'Caveat';
    font-family: 'Caveat';
  }
  .rich :global(.ql-snow .ql-font [data-value='Lora']::before) {
    content: 'Lora';
    font-family: 'Lora';
  }
  .rich :global(.ql-snow .ql-size [data-value='0.85em']::before) {
    content: 'Petit';
  }
  .rich :global(.ql-snow .ql-size [data-value='1.25em']::before) {
    content: 'Grand';
  }
  .rich :global(.ql-snow .ql-size [data-value='1.6em']::before) {
    content: 'Énorme';
  }
  /* Editor doubles as the preview: same look as the star modal. */
  .rich :global(.ql-container.ql-snow) {
    min-height: 10rem;
    border-radius: 0 0 6px 6px;
    background: #0b0b14;
    color: #fff;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 1rem;
    line-height: 1.6;
  }
  .rich :global(.ql-editor a) {
    color: #ffd27a;
  }
  .rich :global(.ql-editor.ql-blank::before) {
    color: rgba(255, 255, 255, 0.5);
  }
</style>
