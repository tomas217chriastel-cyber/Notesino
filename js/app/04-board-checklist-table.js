/** Checklist notes and table cards on the board.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Checklist note: a .note variant with checkable list items
     instead of free-form rich text. Enter adds a new item below and
     focuses it (like Notes/Todoist); Backspace on an empty item removes
     it and moves focus to the previous one, so the keyboard alone is
     enough to build and prune a whole list. ---------- */
  function createChecklistNote(data, targetLayer) {
    targetLayer = targetLayer || layer;
    var color = data && data.color ? data.color : colors[Math.floor(Math.random() * colors.length)];
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);

    var card = document.createElement('div');
    card.className = 'note checklist-card';
    if (!data) card.classList.add('pop-in');
    card.style.left = pos.x + 'px';
    card.style.top = pos.y + 'px';
    if (data && data.w) card.style.width = data.w + 'px';
    if (data && data.h) card.style.height = data.h + 'px';
    card.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'note-head';

    var dotWrap = document.createElement('div');
    dotWrap.className = 'note-dot-wrap';
    var dot = document.createElement('button');
    dot.className = 'note-dot';
    dot.setAttribute('aria-label', 'Change checklist color');
    var swatchPanel = document.createElement('div');
    swatchPanel.className = 'swatches';
    colors.forEach(function(c) {
      var sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = c;
      sw.setAttribute('aria-label', colorLabel(c));
      sw.addEventListener('click', function(e) {
        e.stopPropagation();
        setNoteColor(card, dot, c);
        swatchPanel.classList.remove('open');
        openSwatchPanel = null;
        saveWorkspace();
      });
      swatchPanel.appendChild(sw);
    });
    var customWrap = document.createElement('div');
    customWrap.className = 'swatch-custom';
    var customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.setAttribute('aria-label', 'Custom color');
    customInput.value = '#ffffff';
    customInput.addEventListener('input', function(e) {
      setNoteColor(card, dot, e.target.value);
      saveWorkspace();
    });
    customWrap.appendChild(customInput);
    swatchPanel.appendChild(customWrap);
    dot.addEventListener('click', function(e) {
      e.stopPropagation();
      var isOpen = swatchPanel.classList.contains('open');
      if (openSwatchPanel) openSwatchPanel.classList.remove('open');
      if (!isOpen) {
        swatchPanel.classList.add('open');
        openSwatchPanel = swatchPanel;
      } else {
        openSwatchPanel = null;
      }
    });
    dotWrap.appendChild(dot);
    dotWrap.appendChild(swatchPanel);

    var closeBtn = document.createElement('button');
    closeBtn.className = 'note-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove checklist');
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (card.__cleanupListeners) card.__cleanupListeners();
      card.remove();
      saveWorkspace();
    });

    head.appendChild(dotWrap);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'checklist-body';
    body.addEventListener('pointerdown', function(e) {
      e.stopPropagation();
      card.style.zIndex = ++topZ;
    });

    var itemsWrap = document.createElement('div');
    itemsWrap.className = 'checklist-items';
    body.appendChild(itemsWrap);

    var addRow = document.createElement('button');
    addRow.className = 'checklist-add-row';
    addRow.textContent = '+ Add item';
    addRow.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    addRow.addEventListener('click', function(e) {
      e.stopPropagation();
      var row = addItemRow('', false);
      row.querySelector('.checklist-text').focus();
      saveWorkspace();
    });
    body.appendChild(addRow);

    function addItemRow(text, done, beforeEl) {
      var row = document.createElement('div');
      row.className = 'checklist-item';
      row.classList.toggle('done', !!done);

      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'checklist-checkbox';
      cb.setAttribute('aria-label', 'Mark item as done');
      cb.checked = !!done;
      cb.addEventListener('change', function() {
        row.classList.toggle('done', cb.checked);
        saveWorkspace();
      });

      var textEl = document.createElement('div');
      textEl.className = 'checklist-text';
      textEl.contentEditable = 'true';
      textEl.setAttribute('data-placeholder', 'List item…');
      textEl.textContent = text || '';
      textEl.classList.toggle('is-empty', !(text || '').trim());

      textEl.addEventListener('input', function() {
        textEl.classList.toggle('is-empty', !(textEl.textContent || '').trim());
        saveWorkspace();
      });
      textEl.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var newRow = addItemRow('', false, row.nextSibling);
          newRow.querySelector('.checklist-text').focus();
          saveWorkspace();
        } else if (e.key === 'Backspace' && !textEl.textContent) {
          var prev = row.previousElementSibling;
          if (prev) {
            e.preventDefault();
            row.remove();
            var prevText = prev.querySelector('.checklist-text');
            prevText.focus();
            /* Land the caret at the end of the previous item's text
               instead of its start, matching how a real text editor
               merges a deleted empty line into the one above. */
            var range = document.createRange();
            range.selectNodeContents(prevText);
            range.collapse(false);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            saveWorkspace();
          }
        }
      });

      var removeBtn = document.createElement('button');
      removeBtn.className = 'checklist-item-remove';
      removeBtn.innerHTML = '&times;';
      removeBtn.setAttribute('aria-label', 'Remove item');
      removeBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
      removeBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        row.remove();
        saveWorkspace();
      });

      row.appendChild(cb);
      row.appendChild(textEl);
      row.appendChild(removeBtn);
      if (beforeEl) itemsWrap.insertBefore(row, beforeEl);
      else itemsWrap.appendChild(row);
      return row;
    }

    var initialItems = (data && Array.isArray(data.items) && data.items.length) ? data.items : [{ text: '', done: false }];
    initialItems.forEach(function(item) { addItemRow(item.text, item.done); });

    card.appendChild(head);
    card.appendChild(body);

    var dragHandle = document.createElement('div');
    dragHandle.className = 'note-drag-handle';
    dragHandle.title = 'Drag to move';
    dragHandle.setAttribute('role', 'group');
    dragHandle.setAttribute('aria-label', 'Drag to move checklist');
    var dragGrip = document.createElement('div');
    dragGrip.className = 'note-drag-grip';
    dragHandle.appendChild(dragGrip);
    card.appendChild(dragHandle);

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    card.appendChild(resizeHandle);

    targetLayer.appendChild(card);
    giveItemId(card, data && data.linkId);
    setNoteColor(card, dot, color);

    card.__getChecklistItems = function() {
      return Array.prototype.map.call(itemsWrap.querySelectorAll('.checklist-item'), function(row) {
        return {
          text: row.querySelector('.checklist-text').textContent || '',
          done: row.classList.contains('done')
        };
      });
    };

    if (window.ResizeObserver) {
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        
        if (roFirstFire) { roFirstFire = false; return; }
        saveWorkspace();
      });
      ro.observe(card);
      card.__cleanupListeners = function() { ro.disconnect(); };
    }

    makeDraggable(card, dragHandle);
    makeResizable(card, resizeHandle, 160, 140);
    return card;
  }

  /* ---------- Table: a note-card-style grid, resizable/draggable, with
     the same font/size/color/bold/italic/underline controls as sticky
     notes, plus +/- buttons on its edges (shown when selected) to add
     or remove rows and columns. ---------- */
  function createTable(data, targetLayer) {
    targetLayer = targetLayer || layer;
    var color = data && data.color ? data.color : colors[Math.floor(Math.random() * colors.length)];
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);
    var rows = (data && data.rows) || 3;
    var cols = (data && data.cols) || 3;

    var card = document.createElement('div');
    card.className = 'note table-card';
    if (!data) card.classList.add('pop-in');
    card.style.left = pos.x + 'px';
    card.style.top = pos.y + 'px';
    card.style.width = (data && data.w ? data.w : 280) + 'px';
    card.style.height = (data && data.h ? data.h : 200) + 'px';
    card.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'note-head';

    var dotWrap = document.createElement('div');
    dotWrap.className = 'note-dot-wrap';
    var dot = document.createElement('button');
    dot.className = 'note-dot';
    dot.setAttribute('aria-label', 'Change table color');
    var swatchPanel = document.createElement('div');
    swatchPanel.className = 'swatches';
    colors.forEach(function(c) {
      var sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = c;
      sw.setAttribute('aria-label', colorLabel(c));
      sw.addEventListener('click', function(e) {
        e.stopPropagation();
        setNoteColor(card, dot, c);
        swatchPanel.classList.remove('open');
        openSwatchPanel = null;
        saveWorkspace();
      });
      swatchPanel.appendChild(sw);
    });
    var customWrap = document.createElement('div');
    customWrap.className = 'swatch-custom';
    var customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.setAttribute('aria-label', 'Custom color');
    customInput.value = '#ffffff';
    customInput.addEventListener('input', function(e) {
      setNoteColor(card, dot, e.target.value);
      saveWorkspace();
    });
    customWrap.appendChild(customInput);
    swatchPanel.appendChild(customWrap);
    dot.addEventListener('click', function(e) {
      e.stopPropagation();
      var isOpen = swatchPanel.classList.contains('open');
      if (openSwatchPanel) openSwatchPanel.classList.remove('open');
      if (!isOpen) {
        swatchPanel.classList.add('open');
        openSwatchPanel = swatchPanel;
      } else {
        openSwatchPanel = null;
      }
    });
    dotWrap.appendChild(dot);
    dotWrap.appendChild(swatchPanel);

    var headRight = document.createElement('div');
    headRight.className = 'note-head-right';

    var fontSelect = document.createElement('select');
    fontSelect.className = 'note-font-select';
    fontSelect.title = 'Font family for selected text';
    fontSelect.setAttribute('aria-label', 'Font family for selected text');
    var fontPlaceholder = document.createElement('option');
    fontPlaceholder.textContent = 'Font';
    fontPlaceholder.disabled = true;
    fontPlaceholder.selected = true;
    fontSelect.appendChild(fontPlaceholder);
    FONT_OPTIONS.forEach(function(f) {
      var opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.label; opt.className = 'no-i18n';
      fontSelect.appendChild(opt);
    });

    var sizeSelect = document.createElement('select');
    sizeSelect.className = 'note-size-select';
    sizeSelect.title = 'Font size for selected text';
    sizeSelect.setAttribute('aria-label', 'Font size for selected text');
    var sizePlaceholder = document.createElement('option');
    sizePlaceholder.textContent = 'Size';
    sizePlaceholder.disabled = true;
    sizePlaceholder.selected = true;
    sizeSelect.appendChild(sizePlaceholder);
    FONT_SIZES.forEach(function(s) {
      var opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      sizeSelect.appendChild(opt);
    });

    var fontColorWrap = document.createElement('div');
    fontColorWrap.className = 'note-font-color-wrap';
    fontColorWrap.title = 'Text color for selected text';
    var fontColorInput = document.createElement('input');
    fontColorInput.type = 'color';
    fontColorInput.setAttribute('aria-label', 'Text color for selected text');
    fontColorInput.value = '#ffffff';
    fontColorWrap.appendChild(fontColorInput);

    var boldBtn = document.createElement('button');
    boldBtn.className = 'fmt-btn';
    boldBtn.innerHTML = '<b>B</b>';
    boldBtn.title = 'Bold';
    var italicBtn = document.createElement('button');
    italicBtn.className = 'fmt-btn italic';
    italicBtn.innerHTML = 'I';
    italicBtn.title = 'Italic';
    var underlineBtn = document.createElement('button');
    underlineBtn.className = 'fmt-btn underline';
    underlineBtn.innerHTML = 'U';
    underlineBtn.title = 'Underline';
    var closeBtn = document.createElement('button');
    closeBtn.className = 'note-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove table');
    card.__deleteTable = function() {
      card.__cleanupListeners();
      card.remove();
      saveWorkspace();
    };
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      card.__deleteTable();
    });

    headRight.appendChild(fontSelect);
    headRight.appendChild(sizeSelect);
    headRight.appendChild(fontColorWrap);
    headRight.appendChild(boldBtn);
    headRight.appendChild(italicBtn);
    headRight.appendChild(underlineBtn);
    headRight.appendChild(closeBtn);
    head.appendChild(dotWrap);
    head.appendChild(headRight);

    var tableSavedRange = null;
    function tableSelectionChangeHandler() {
      var sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        var anchor = sel.anchorNode;
        if (anchor && card.contains(anchor)) {
          tableSavedRange = sel.getRangeAt(0).cloneRange();
        }
      }
    }
    document.addEventListener('selectionchange', tableSelectionChangeHandler);

    function tableRestoreSelection() {
      if (!tableSavedRange) return false;
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(tableSavedRange);
      return true;
    }

    function tableApplyFormat(cmd, value) {
      if (!tableRestoreSelection()) return;
      document.execCommand(cmd, false, value);
      saveWorkspace();
    }

    boldBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
    boldBtn.addEventListener('click', function() { tableApplyFormat('bold'); });
    italicBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
    italicBtn.addEventListener('click', function() { tableApplyFormat('italic'); });
    underlineBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
    underlineBtn.addEventListener('click', function() { tableApplyFormat('underline'); });

    fontSelect.addEventListener('change', function(e) {
      var found = FONT_OPTIONS.filter(function(f) { return f.id === e.target.value; })[0];
      if (found) tableApplyFormat('fontName', found.css.split(',')[0].replace(/['"]/g, ''));
      fontSelect.selectedIndex = 0;
    });
    sizeSelect.addEventListener('change', function(e) {
      var px = e.target.value;
      if (!px || !tableRestoreSelection()) { sizeSelect.selectedIndex = 0; return; }
      document.execCommand('fontSize', false, '7');
      Array.prototype.forEach.call(card.querySelectorAll('font[size="7"]'), function(f) {
        f.removeAttribute('size');
        f.style.fontSize = px + 'px';
      });
      saveWorkspace();
      sizeSelect.selectedIndex = 0;
    });
    fontColorInput.addEventListener('input', function(e) {
      tableApplyFormat('foreColor', e.target.value);
    });

    /* --- The grid itself --- */
    var tableWrap = document.createElement('div');
    tableWrap.className = 'table-card-wrap';
    var grid = document.createElement('table');
    grid.className = 'table-grid';

    function buildGrid(gridData) {
      grid.innerHTML = '';
      for (var r = 0; r < rows; r++) {
        var tr = document.createElement('tr');
        for (var c = 0; c < cols; c++) {
          var td = document.createElement('td');
          td.contentEditable = 'true';
          if (gridData && gridData[r] && gridData[r][c] !== undefined) {
            td.innerHTML = gridData[r][c];
          }
          td.addEventListener('input', function() { saveWorkspace(); });
          td.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
          tr.appendChild(td);
        }
        grid.appendChild(tr);
      }
    }
    buildGrid(data && data.grid);
    tableWrap.appendChild(grid);

    /* --- Row/column +/\u2212 controls, shown only while selected --- */
    var addRowBtn = document.createElement('button');
    addRowBtn.className = 'table-row-btn table-add-row';
    addRowBtn.textContent = '+';
    addRowBtn.title = 'Add row';
    var removeRowBtn = document.createElement('button');
    removeRowBtn.className = 'table-row-btn table-remove-row';
    removeRowBtn.textContent = '\u2212';
    removeRowBtn.title = 'Remove row';
    var addColBtn = document.createElement('button');
    addColBtn.className = 'table-col-btn table-add-col';
    addColBtn.textContent = '+';
    addColBtn.title = 'Add column';
    var removeColBtn = document.createElement('button');
    removeColBtn.className = 'table-col-btn table-remove-col';
    removeColBtn.textContent = '\u2212';
    removeColBtn.title = 'Remove column';

    function currentGridData() {
      var out = [];
      Array.prototype.forEach.call(grid.rows, function(tr) {
        var rowOut = [];
        Array.prototype.forEach.call(tr.cells, function(td) { rowOut.push(td.innerHTML); });
        out.push(rowOut);
      });
      return out;
    }

    [addRowBtn, removeRowBtn, addColBtn, removeColBtn].forEach(function(btn) {
      btn.addEventListener('pointerdown', function(e) { e.preventDefault(); e.stopPropagation(); });
    });

    addRowBtn.addEventListener('click', function() {
      var gridData = currentGridData();
      rows++;
      buildGrid(gridData);
      saveWorkspace();
    });
    removeRowBtn.addEventListener('click', function() {
      if (rows <= 1) return;
      var gridData = currentGridData();
      rows--;
      buildGrid(gridData);
      saveWorkspace();
    });
    addColBtn.addEventListener('click', function() {
      var gridData = currentGridData();
      cols++;
      buildGrid(gridData);
      saveWorkspace();
    });
    removeColBtn.addEventListener('click', function() {
      if (cols <= 1) return;
      var gridData = currentGridData();
      cols--;
      buildGrid(gridData);
      saveWorkspace();
    });

    card.appendChild(head);
    card.appendChild(tableWrap);
    card.appendChild(addRowBtn);
    card.appendChild(removeRowBtn);
    card.appendChild(addColBtn);
    card.appendChild(removeColBtn);

    var dragHandle = document.createElement('div');
    dragHandle.className = 'note-drag-handle';
    dragHandle.title = 'Drag to move';
    dragHandle.setAttribute('role', 'group');
    dragHandle.setAttribute('aria-label', 'Drag to move table');
    var dragGrip = document.createElement('div');
    dragGrip.className = 'note-drag-grip';
    dragHandle.appendChild(dragGrip);
    card.appendChild(dragHandle);

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    card.appendChild(resizeHandle);

    targetLayer.appendChild(card);
    giveItemId(card, data && data.linkId);
    setNoteColor(card, dot, color);

    card.addEventListener('pointerdown', function() {
      document.querySelectorAll('.table-card.selected').forEach(function(t) {
        if (t !== card) t.classList.remove('selected');
      });
      card.classList.add('selected');
    });
    function tableDeselectHandler(e) {
      if (card.classList.contains('selected') && !card.contains(e.target)) {
        card.classList.remove('selected');
      }
    }
    document.addEventListener('pointerdown', tableDeselectHandler);

    /* These two are document-level listeners a per-instance closure would
       otherwise leak forever (they'd keep firing, and keep this whole card
       reachable from the GC's perspective, even years after it's deleted) —
       clearWorkspaceUI's bulk remove() and this card's own close button
       both route through this single cleanup hook so neither path can
       forget it. */
    card.__cleanupListeners = function() {
      document.removeEventListener('selectionchange', tableSelectionChangeHandler);
      document.removeEventListener('pointerdown', tableDeselectHandler);
      if (tblRo) tblRo.disconnect();
    };

    if (window.ResizeObserver) {
      var tblRaf = null;
      var tblRoFirstFire = true;
      var tblRo = new ResizeObserver(function() {
        if (tblRaf) cancelAnimationFrame(tblRaf);
        tblRaf = requestAnimationFrame(function() {
          tblRaf = null;
          
          if (tblRoFirstFire) { tblRoFirstFire = false; return; }
          saveWorkspace();
        });
      });
      tblRo.observe(card);
    }

    card.__getTableData = function() {
      return { rows: rows, cols: cols, grid: currentGridData() };
    };

    makeDraggable(card, dragHandle);
    makeResizable(card, resizeHandle, 160, 100);
    return card;
  }

