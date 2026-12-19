const dialogMarkup = `
  <div id="status" class="status" hidden></div>

  <section id="entry-backdrop" class="dialog-backdrop" aria-modal="true" role="dialog">
    <article class="dialog compact-dialog dialog-resizable">
      <div class="dialog-header">
        <h2 id="entry-modal-title">Edit Log</h2>
        <div id="entry-import-navigation" class="entry-import-navigation" hidden>
          <button id="entry-import-previous" class="button secondary entry-import-arrow" type="button" aria-label="Previous imported Log">‹</button>
          <span id="entry-import-progress">Import 1 of 1</span>
          <button id="entry-import-next" class="button secondary entry-import-arrow" type="button" aria-label="Next imported Log">›</button>
        </div>
        <div id="entry-header-actions" class="dialog-actions">
          <button id="entry-add-images" class="button secondary" type="button" hidden>Add images</button>
          <button id="close-entry" class="button secondary" type="button">Cancel</button>
        </div>
      </div>
      <form id="entry-form" class="entry-form">
        <div class="entry-text-heading">
          <label id="entry-raw-text-label" class="entry-editor-label" for="entry-raw-text">Log</label>
          <div id="entry-field-actions" class="entry-field-actions"></div>
        </div>
        <div class="entry-edit-fields-row">
          <div class="field"><label for="entry-date">Date</label><input id="entry-date" name="entry_date" type="date" required></div>
          <div id="entry-tags-field" class="field">
            <label for="entry-tags">Tags</label>
            <input id="entry-tags" name="tags" placeholder="family, travel" autocomplete="off">
            <div id="entry-tag-suggestions" class="chip-row"></div>
            <div id="entry-edit-tags-readonly" class="entry-readonly-tags" hidden></div>
          </div>
        </div>
        <div class="field entry-textarea-field">
          <div class="entry-editor-tools">
            <div id="entry-formatting-toolbar" class="entry-formatting-toolbar" role="group" aria-label="Text formatting">
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="heading" aria-label="Heading"><strong>H</strong></button>
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="bold" aria-label="Bold"><strong>B</strong></button>
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="italic" aria-label="Italic"><em>I</em></button>
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="bullet" aria-label="Bulleted list">Bullet</button>
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="numbered" aria-label="Numbered list">Number</button>
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="quote" aria-label="Quote">Quote</button>
              <button type="button" class="button secondary entry-format-button entry-format-control" data-format-command="code" aria-label="Text block">Text block</button>
              <button id="entry-insert-image-holder" type="button" class="button secondary entry-format-button entry-format-control" aria-label="Insert image holder">▧</button>
            </div>
          </div>
          <textarea id="entry-raw-text" name="raw_text" aria-labelledby="entry-raw-text-label" required></textarea>
        </div>
        <div id="entry-edit-images" class="entry-edit-images" hidden></div>
        <div id="entry-form-actions" class="actions">
          <button id="entry-submit" class="button" type="submit" form="entry-form">Save</button>
          <button id="entry-import-submit-all" class="button secondary entry-import-submit-all" type="button" hidden>Submit All</button>
        </div>
      </form>
    </article>
  </section>

  <section id="detail-backdrop" class="dialog-backdrop" aria-modal="true" role="dialog">
    <article class="dialog dialog-resizable">
      <div class="dialog-header">
        <div><div class="detail-title-row"><h2>Log</h2></div></div>
        <div class="dialog-actions">
          <button id="detail-add-images" class="button secondary" type="button">Add images</button>
          <button id="close-detail" class="button secondary" type="button">Close</button>
        </div>
      </div>
      <div class="detail-meta-row">
        <input id="detail-date-input" class="detail-date-input" type="date" aria-label="Log date">
        <div class="detail-tags-actions"><div id="detail-tags"></div></div>
        <button id="edit-detail-entry" class="detail-inline-edit" type="button">Edit</button>
      </div>
      <div id="detail-content"></div>
    </article>
  </section>

  <section id="image-backdrop" class="dialog-backdrop" aria-modal="true" role="dialog">
    <article class="dialog compact-dialog image-dialog">
      <div class="dialog-header"><h2>Add Images</h2><button id="image-cancel" class="button secondary" type="button">Cancel</button></div>
      <div class="actions image-picker-controls"><button id="image-pick" class="button" type="button">Favorites</button><button id="image-upload" class="button" type="button">Upload</button></div>
      <div class="photo-source-wrap">
        <input id="entry-media-files" name="photos" type="file" accept=".jpg,.jpeg,.png,.gif,.webp,.avif,.bmp,.tif,.tiff,.heic,.heif,image/*" multiple hidden>
        <input id="entry-media-items" name="media_items" type="hidden" value="[]">
        <div id="favorite-photo-picker" class="favorite-photo-picker" hidden><div class="favorite-photo-grid" id="favorite-photo-options"></div></div>
        <div class="selected-photo-section"><div id="entry-photo-selection" class="selected-photo-grid"></div></div>
        <label id="save-favorites-option" class="save-favorites-option" hidden><input id="save-uploaded-images-to-favorites" type="checkbox"> Also save uploaded images to Favorites</label>
        <p id="image-upload-status" class="image-upload-status" role="status" aria-live="polite"></p>
      </div>
      <div class="actions image-dialog-actions"><button id="image-add" class="button" type="button" disabled hidden>Add to entry</button></div>
    </article>
  </section>

  <section id="gallery-backdrop" class="dialog-backdrop gallery-backdrop" aria-modal="true" role="dialog">
    <article class="dialog gallery-dialog">
      <div class="dialog-header"><div><h2 id="gallery-title">Photos</h2><time id="gallery-date" class="muted"></time></div><div class="dialog-actions"><span id="gallery-counter" class="gallery-counter muted"></span><button id="gallery-prev" class="button secondary" type="button">Prev</button><button id="gallery-next" class="button secondary" type="button">Next</button><button id="close-gallery" class="button secondary" type="button">Close</button></div></div>
      <div class="gallery-viewer"><button id="gallery-prev-image" class="gallery-nav" type="button" aria-label="Previous image">‹</button><figure class="gallery-main"><img id="gallery-image" alt=""></figure><button id="gallery-next-image" class="gallery-nav" type="button" aria-label="Next image">›</button></div>
      <div id="gallery-thumbs" class="gallery-thumbs"></div>
    </article>
  </section>
`;

['#entry-backdrop', '#detail-backdrop', '#image-backdrop', '#gallery-backdrop'].forEach((selector) => {
  document.querySelector(selector)?.remove();
});
document.body.insertAdjacentHTML('beforeend', dialogMarkup);
document.querySelectorAll('#status').forEach((status, index) => {
  if (index > 0) status.remove();
});

document.body.dataset.lazylogDialogHost = 'true';
