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
  /* Toolbar, dropdowns and link tooltip follow the Pico admin theme. */
  .rich :global(.ql-snow.ql-toolbar),
  .rich :global(.ql-snow.ql-container) {
    border-color: var(--pico-form-element-border-color);
  }
  .rich :global(.ql-snow.ql-toolbar) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    padding: 0.4rem;
    border-radius: var(--pico-border-radius) var(--pico-border-radius) 0 0;
    background: var(--pico-form-element-background-color);
  }
  .rich :global(.ql-snow.ql-toolbar .ql-formats) {
    display: inline-flex;
    align-items: center;
    margin: 0;
    padding-right: 0.25rem;
    border-right: 1px solid var(--pico-muted-border-color);
  }
  .rich :global(.ql-snow.ql-toolbar .ql-formats:last-child) {
    border-right: 0;
  }
  /* Undo Pico's button look inside the toolbar. Quill's picker spans carry role="button", so Pico styles them too. */
  .rich :global(.ql-snow.ql-toolbar button),
  .rich :global(.ql-snow [role='button']) {
    margin: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    box-shadow: none;
    color: inherit;
    font-size: inherit;
    font-weight: inherit;
    line-height: inherit;
    text-align: left;
    transition: none;
  }
  .rich :global(.ql-snow.ql-toolbar button) {
    width: 28px;
    height: 28px;
    padding: 4px 5px;
  }
  .rich :global(.ql-snow .ql-picker-label) {
    padding: 0 2px 0 8px;
    border: 1px solid transparent;
  }
  .rich :global(.ql-snow.ql-toolbar button:hover),
  .rich :global(.ql-snow.ql-toolbar button:focus-visible),
  .rich :global(.ql-snow .ql-picker-label:hover) {
    background: var(--pico-secondary-background);
  }
  .rich :global(.ql-snow .ql-picker) {
    color: var(--pico-color);
    font-size: 0.85rem;
  }
  .rich :global(.ql-snow .ql-stroke) {
    stroke: var(--pico-color);
  }
  .rich :global(.ql-snow .ql-fill),
  .rich :global(.ql-snow .ql-stroke.ql-fill) {
    fill: var(--pico-color);
  }
  /* Active and hovered tools take the Pico accent instead of Quill's blue. */
  .rich :global(.ql-snow.ql-toolbar button:hover .ql-stroke),
  .rich :global(.ql-snow.ql-toolbar button.ql-active .ql-stroke),
  .rich :global(.ql-snow .ql-picker-label:hover .ql-stroke),
  .rich :global(.ql-snow .ql-picker-label.ql-active .ql-stroke) {
    stroke: var(--pico-primary);
  }
  .rich :global(.ql-snow.ql-toolbar button:hover .ql-fill),
  .rich :global(.ql-snow.ql-toolbar button.ql-active .ql-fill),
  .rich :global(.ql-snow .ql-picker-label:hover .ql-fill),
  .rich :global(.ql-snow .ql-picker-label.ql-active .ql-fill) {
    fill: var(--pico-primary);
  }
  .rich :global(.ql-snow.ql-toolbar .ql-picker-label:hover),
  .rich :global(.ql-snow.ql-toolbar .ql-picker-label.ql-active),
  .rich :global(.ql-snow.ql-toolbar .ql-picker-item:hover),
  .rich :global(.ql-snow.ql-toolbar .ql-picker-item.ql-selected) {
    color: var(--pico-primary);
  }
  .rich :global(.ql-snow .ql-picker.ql-expanded .ql-picker-label),
  .rich :global(.ql-snow .ql-picker-options),
  .rich :global(.ql-snow .ql-tooltip) {
    border-color: var(--pico-form-element-border-color);
  }
  .rich :global(.ql-snow .ql-picker-options),
  .rich :global(.ql-snow .ql-tooltip) {
    z-index: 2;
    border-radius: var(--pico-border-radius);
    background: var(--pico-dropdown-background-color, var(--pico-background-color));
    box-shadow: var(--pico-dropdown-box-shadow, 0 4px 12px rgba(0, 0, 0, 0.4));
    color: var(--pico-color);
  }
  .rich :global(.ql-snow .ql-picker-item) {
    padding: 3px 4px;
  }
  /* Faint border keeps the black swatch visible on the dark dropdown. */
  .rich :global(.ql-snow .ql-color-picker .ql-picker-item) {
    border: 1px solid var(--pico-muted-border-color);
    border-radius: 2px;
  }
  .rich :global(.ql-snow .ql-color-picker .ql-picker-item:hover) {
    border-color: var(--pico-color);
  }
  .rich :global(.ql-snow .ql-tooltip input[type='text']) {
    width: 12rem;
    height: 2rem;
    margin: 0 0.25rem;
    padding: 0 0.5rem;
    font-size: 0.9rem;
  }
  .rich :global(.ql-snow .ql-tooltip a.ql-preview) {
    color: var(--pico-primary);
  }
  .rich :global(.ql-snow .ql-tooltip a.ql-action),
  .rich :global(.ql-snow .ql-tooltip a.ql-remove) {
    color: var(--pico-primary);
  }
  .rich :global(.ql-snow .ql-tooltip[data-mode='link']::before) {
    content: 'Lien :';
  }
  .rich :global(.ql-snow .ql-tooltip::before) {
    content: 'Ouvrir :';
  }
  .rich :global(.ql-snow .ql-tooltip.ql-editing a.ql-action::after) {
    content: 'OK';
  }
  .rich :global(.ql-snow .ql-tooltip a.ql-action::after) {
    content: 'Modifier';
  }
  .rich :global(.ql-snow .ql-tooltip a.ql-remove::before) {
    content: 'Retirer';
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
    border-radius: 0 0 var(--pico-border-radius) var(--pico-border-radius);
    background: #0b0b14;
    color: #fff;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 1rem;
    line-height: 1.6;
  }
  /* Match the modal's spacing (app.css .modal .message); Pico margins would leak in otherwise. */
  .rich :global(.ql-editor p),
  .rich :global(.ql-editor ol) {
    margin: 0 0 0.6em;
    padding-left: 0;
  }
  .rich :global(.ql-editor li) {
    margin: 0;
  }
  .rich :global(.ql-editor a) {
    color: #ffd27a;
  }
  .rich :global(.ql-editor.ql-blank::before) {
    color: rgba(255, 255, 255, 0.5);
  }
</style>
