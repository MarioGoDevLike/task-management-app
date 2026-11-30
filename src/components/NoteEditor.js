import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import toast from 'react-hot-toast';
import { useEditor, useEditorState, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { TableKit } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { Placeholder, CharacterCount } from '@tiptap/extensions';
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Baseline,
  Highlighter,
  Eraser,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  ListChecks,
  IndentIncrease,
  IndentDecrease,
  Quote,
  SquareCode,
  Minus,
  Link2,
  Unlink,
  ImagePlus,
  Table as TableIcon,
  AArrowUp,
  AArrowDown,
  BetweenHorizontalStart,
  BetweenHorizontalEnd,
  BetweenVerticalStart,
  BetweenVerticalEnd,
  Rows3,
  Columns3,
  TableCellsMerge,
  TableCellsSplit,
  PanelTop,
  Trash2,
} from 'lucide-react';
import {
  TASK_IMAGE_ACCEPT,
  isAllowedTaskImageFile,
  validateTaskImageFile,
  prepareImageDataUrlForTask,
} from '../utils/taskImages';
import { NOTE_CONTENT_MAX_BYTES, noteContentBytes } from '../utils/notes';

/* ------------------------------------------------------------ constants */

const BLOCK_TYPES = [
  { value: 'p', label: 'Normal text' },
  { value: 'h1', label: 'Heading 1' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
];

// Single-word family names: the browser re-serializes multi-word names with
// quotes, which would stop the select from recognizing the active value.
const FONT_FAMILIES = [
  { value: '', label: 'Sans' },
  { value: 'Georgia, serif', label: 'Serif' },
  { value: 'Consolas, monospace', label: 'Mono' },
  { value: 'cursive', label: 'Handwriting' },
];

const FONT_SIZES = ['12px', '14px', '16px', '18px', '20px', '24px', '30px', '36px', '48px', '64px'];
const BASE_FONT_SIZE = '16px';

const TEXT_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#64748b'];
// Translucent so highlighted text stays readable in both light and dark themes.
const HIGHLIGHT_COLORS = [
  'rgba(250, 204, 21, 0.45)',
  'rgba(74, 222, 128, 0.4)',
  'rgba(96, 165, 250, 0.4)',
  'rgba(244, 114, 182, 0.4)',
  'rgba(251, 146, 60, 0.45)',
  'rgba(167, 139, 250, 0.45)',
  'rgba(148, 163, 184, 0.45)',
];

const TABLE_PICKER_SIZE = 8;

function imageFilesFrom(dataTransfer) {
  return Array.from(dataTransfer?.files || []).filter(isAllowedTaskImageFile);
}

/** Bare domains get https://, bare emails get mailto:. */
export function normalizeHref(raw) {
  const url = String(raw || '').trim();
  if (!url) return '';
  if (/^(https?:|mailto:|tel:)/i.test(url)) return url;
  if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(url)) return `mailto:${url}`;
  return `https://${url}`;
}

/* ------------------------------------------------------------ editor */

/**
 * Rich-text note editor. Remount it (key it by note id) to load another note.
 * When `content` changes to something the editor didn't produce itself (a
 * teammate's edit arriving live), the editor shows it.
 */
export default function NoteEditor({ content, title, onTitleChange, onContentChange, autoFocusTitle, editable = true }) {
  const onChangeRef = useRef(onContentChange);
  onChangeRef.current = onContentChange;
  const lastEmittedRef = useRef(null);
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);
  const titleRef = useRef(null);
  // Only the mount-time content matters; later edits come from the editor itself.
  const initialContent = useRef(content).current;

  const insertImages = async (files, pos) => {
    for (const file of files) {
      const err = validateTaskImageFile(file);
      if (err) {
        toast.error(`${file.name}: ${err}`);
        continue;
      }
      try {
        const src = await prepareImageDataUrlForTask(file);
        const ed = editorRef.current;
        if (!ed || ed.isDestroyed) return;
        const node = { type: 'image', attrs: { src, alt: file.name } };
        if (typeof pos === 'number') ed.chain().focus().insertContentAt(pos, node).run();
        else ed.chain().focus().insertContent(node).run();
      } catch (e) {
        toast.error(`${file.name}: ${e.message || 'Could not add image'}`);
      }
    }
  };
  // editorProps are bound once; route through a ref so they always see the latest editor.
  const insertImagesRef = useRef(insertImages);
  insertImagesRef.current = insertImages;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Subscript,
      Superscript,
      Image.configure({
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
          minWidth: 60,
          minHeight: 40,
          alwaysPreserveAspectRatio: true,
        },
      }),
      TableKit.configure({ table: { resizable: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === 'heading'
            ? 'Heading'
            : 'Start writing… type # for a heading, - for a list, [ ] for a checklist, or paste an image',
      }),
      CharacterCount,
    ],
    content: initialContent || '',
    editable,
    editorProps: {
      attributes: { class: 'note-prose', spellcheck: 'true', 'aria-label': 'Note content' },
      handlePaste: (view, event) => {
        const files = imageFilesFrom(event.clipboardData);
        if (!files.length) return false;
        event.preventDefault();
        insertImagesRef.current(files, null);
        return true;
      },
      handleDrop: (view, event, slice, moved) => {
        if (moved) return false;
        const files = imageFilesFrom(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImagesRef.current(files, pos);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastEmittedRef.current = html;
      onChangeRef.current?.(html);
    },
  });
  editorRef.current = editor;

  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

  // Show content that changed outside this editor, keeping the cursor roughly in place.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const next = content || '';
    if (next === lastEmittedRef.current || (!next && editor.isEmpty) || next === editor.getHTML()) return;
    const { from, to } = editor.state.selection;
    editor.commands.setContent(next, { emitUpdate: false });
    lastEmittedRef.current = editor.getHTML();
    if (editor.isFocused) {
      const max = editor.state.doc.content.size;
      editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
    }
  }, [editor, content]);

  useEffect(() => {
    if (autoFocusTitle) titleRef.current?.focus();
  }, [autoFocusTitle]);

  const onPickImage = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length) insertImages(files, null);
  };

  if (!editor) return null;

  return (
    <Shell>
      {editable && (
        <>
          <Toolbar editor={editor} onInsertImage={() => fileInputRef.current?.click()} />
          <input ref={fileInputRef} type="file" accept={TASK_IMAGE_ACCEPT} multiple hidden onChange={onPickImage} />
        </>
      )}
      <Scroll>
        <Paper>
          <TitleInput
            ref={titleRef}
            value={title}
            placeholder="Untitled"
            aria-label="Note title"
            readOnly={!editable}
            maxLength={200}
            onChange={(e) => onTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault();
                editor.commands.focus('start');
              }
            }}
          />
          <EditorContent editor={editor} />
        </Paper>
      </Scroll>
      <StatusBar editor={editor} />
    </Shell>
  );
}

/* ------------------------------------------------------------ toolbar */

function Toolbar({ editor, onInsertImage }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const ts = e.getAttributes('textStyle');
      const level = [1, 2, 3].find((l) => e.isActive('heading', { level: l }));
      return {
        block: level ? `h${level}` : 'p',
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        strike: e.isActive('strike'),
        code: e.isActive('code'),
        sub: e.isActive('subscript'),
        sup: e.isActive('superscript'),
        link: e.isActive('link'),
        bullet: e.isActive('bulletList'),
        ordered: e.isActive('orderedList'),
        task: e.isActive('taskList'),
        quote: e.isActive('blockquote'),
        codeBlock: e.isActive('codeBlock'),
        align: ['center', 'right', 'justify'].find((a) => e.isActive({ textAlign: a })) || 'left',
        fontSize: ts.fontSize || '',
        fontFamily: ts.fontFamily || '',
        color: ts.color || '',
        highlight: e.getAttributes('highlight').color || '',
        table: e.isActive('table'),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        canSink: e.can().sinkListItem('listItem') || e.can().sinkListItem('taskItem'),
        canLift: e.can().liftListItem('listItem') || e.can().liftListItem('taskItem'),
        canMerge: e.can().mergeCells(),
        canSplit: e.can().splitCell(),
      };
    },
  });

  const chain = () => editor.chain().focus();

  const setBlock = (value) => {
    if (value === 'p') chain().setParagraph().run();
    else chain().setHeading({ level: Number(value.slice(1)) }).run();
  };

  const setFontSize = (size) => {
    if (!size) chain().unsetFontSize().run();
    else chain().setFontSize(size).run();
  };

  const stepFontSize = (dir) => {
    const current = parseInt(s.fontSize || BASE_FONT_SIZE, 10);
    // Nearest preset in the requested direction, so odd pasted sizes still step sensibly.
    const sizes = FONT_SIZES.map((x) => parseInt(x, 10));
    const next =
      dir > 0 ? sizes.find((x) => x > current) ?? sizes[sizes.length - 1] : [...sizes].reverse().find((x) => x < current) ?? sizes[0];
    setFontSize(`${next}px` === BASE_FONT_SIZE ? '' : `${next}px`);
  };

  const listItemType = () => (editor.isActive('taskItem') ? 'taskItem' : 'listItem');
  const indent = () => chain().sinkListItem(listItemType()).run();
  const outdent = () => chain().liftListItem(listItemType()).run();

  const fontSizeOptions = s.fontSize && !FONT_SIZES.includes(s.fontSize) ? [s.fontSize, ...FONT_SIZES] : FONT_SIZES;

  return (
    <>
      <Bar role="toolbar" aria-label="Formatting">
        <Group>
          <Btn label="Undo" shortcut="Ctrl+Z" icon={Undo2} disabled={!s.canUndo} onClick={() => chain().undo().run()} />
          <Btn label="Redo" shortcut="Ctrl+Y" icon={Redo2} disabled={!s.canRedo} onClick={() => chain().redo().run()} />
        </Group>

        <Group>
          <Select aria-label="Text style" value={s.block} onChange={(e) => setBlock(e.target.value)} $w="118px">
            {BLOCK_TYPES.map((b) => (
              <option key={b.value} value={b.value}>{b.label}</option>
            ))}
          </Select>
          <Select
            aria-label="Font"
            value={FONT_FAMILIES.some((f) => f.value === s.fontFamily) ? s.fontFamily : ''}
            onChange={(e) =>
              e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run()
            }
            $w="110px"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>{f.label}</option>
            ))}
          </Select>
        </Group>

        <Group>
          <Btn label="Smaller text" icon={AArrowDown} onClick={() => stepFontSize(-1)} />
          <Select aria-label="Font size" value={s.fontSize} onChange={(e) => setFontSize(e.target.value)} $w="62px">
            <option value="">{parseInt(BASE_FONT_SIZE, 10)}</option>
            {fontSizeOptions
              .filter((x) => x !== BASE_FONT_SIZE)
              .map((x) => (
                <option key={x} value={x}>{parseInt(x, 10)}</option>
              ))}
          </Select>
          <Btn label="Bigger text" icon={AArrowUp} onClick={() => stepFontSize(1)} />
        </Group>

        <Group>
          <Btn label="Bold" shortcut="Ctrl+B" icon={Bold} active={s.bold} onClick={() => chain().toggleBold().run()} />
          <Btn label="Italic" shortcut="Ctrl+I" icon={Italic} active={s.italic} onClick={() => chain().toggleItalic().run()} />
          <Btn label="Underline" shortcut="Ctrl+U" icon={Underline} active={s.underline} onClick={() => chain().toggleUnderline().run()} />
          <Btn label="Strikethrough" shortcut="Ctrl+Shift+S" icon={Strikethrough} active={s.strike} onClick={() => chain().toggleStrike().run()} />
          <Btn label="Inline code" shortcut="Ctrl+E" icon={Code} active={s.code} onClick={() => chain().toggleCode().run()} />
          <Btn label="Subscript" shortcut="Ctrl+," icon={SubIcon} active={s.sub} onClick={() => chain().toggleSubscript().run()} />
          <Btn label="Superscript" shortcut="Ctrl+." icon={SupIcon} active={s.sup} onClick={() => chain().toggleSuperscript().run()} />
        </Group>

        <Group>
          <ColorPicker
            label="Text color"
            icon={Baseline}
            value={s.color}
            colors={TEXT_COLORS}
            allowCustom
            onPick={(c) => chain().setColor(c).run()}
            onClear={() => chain().unsetColor().run()}
          />
          <ColorPicker
            label="Highlight"
            icon={Highlighter}
            value={s.highlight}
            colors={HIGHLIGHT_COLORS}
            onPick={(c) => chain().setHighlight({ color: c }).run()}
            onClear={() => chain().unsetHighlight().run()}
          />
          <Btn
            label="Clear formatting"
            icon={Eraser}
            onClick={() => chain().unsetAllMarks().clearNodes().unsetTextAlign().run()}
          />
        </Group>

        <Group>
          <Btn label="Align left" shortcut="Ctrl+Shift+L" icon={AlignLeft} active={s.align === 'left'} onClick={() => chain().setTextAlign('left').run()} />
          <Btn label="Align center" shortcut="Ctrl+Shift+E" icon={AlignCenter} active={s.align === 'center'} onClick={() => chain().setTextAlign('center').run()} />
          <Btn label="Align right" shortcut="Ctrl+Shift+R" icon={AlignRight} active={s.align === 'right'} onClick={() => chain().setTextAlign('right').run()} />
          <Btn label="Justify" shortcut="Ctrl+Shift+J" icon={AlignJustify} active={s.align === 'justify'} onClick={() => chain().setTextAlign('justify').run()} />
        </Group>

        <Group>
          <Btn label="Bulleted list" shortcut="Ctrl+Shift+8" icon={List} active={s.bullet} onClick={() => chain().toggleBulletList().run()} />
          <Btn label="Numbered list" shortcut="Ctrl+Shift+7" icon={ListOrdered} active={s.ordered} onClick={() => chain().toggleOrderedList().run()} />
          <Btn label="Checklist" shortcut="Ctrl+Shift+9" icon={ListChecks} active={s.task} onClick={() => chain().toggleTaskList().run()} />
          <Btn label="Indent" shortcut="Tab" icon={IndentIncrease} disabled={!s.canSink} onClick={indent} />
          <Btn label="Outdent" shortcut="Shift+Tab" icon={IndentDecrease} disabled={!s.canLift} onClick={outdent} />
        </Group>

        <Group>
          <Btn label="Quote" shortcut="Ctrl+Shift+B" icon={Quote} active={s.quote} onClick={() => chain().toggleBlockquote().run()} />
          <Btn label="Code block" shortcut="Ctrl+Alt+C" icon={SquareCode} active={s.codeBlock} onClick={() => chain().toggleCodeBlock().run()} />
          <Btn label="Divider" icon={Minus} onClick={() => chain().setHorizontalRule().run()} />
        </Group>

        <Group>
          <LinkPicker editor={editor} active={s.link} />
          <Btn label="Insert image (you can also paste or drop one)" icon={ImagePlus} onClick={onInsertImage} />
          <TablePicker onPick={(rows, cols) => chain().insertTable({ rows, cols, withHeaderRow: true }).run()} />
        </Group>
      </Bar>

      {s.table && (
        <Bar role="toolbar" aria-label="Table" $sub>
          <SubLabel>Table</SubLabel>
          <Group>
            <Btn label="Insert row above" icon={BetweenHorizontalStart} onClick={() => chain().addRowBefore().run()} />
            <Btn label="Insert row below" icon={BetweenHorizontalEnd} onClick={() => chain().addRowAfter().run()} />
            <Btn label="Delete row" icon={Rows3} danger onClick={() => chain().deleteRow().run()} />
          </Group>
          <Group>
            <Btn label="Insert column left" icon={BetweenVerticalStart} onClick={() => chain().addColumnBefore().run()} />
            <Btn label="Insert column right" icon={BetweenVerticalEnd} onClick={() => chain().addColumnAfter().run()} />
            <Btn label="Delete column" icon={Columns3} danger onClick={() => chain().deleteColumn().run()} />
          </Group>
          <Group>
            <Btn label="Merge cells" icon={TableCellsMerge} disabled={!s.canMerge} onClick={() => chain().mergeCells().run()} />
            <Btn label="Split cell" icon={TableCellsSplit} disabled={!s.canSplit} onClick={() => chain().splitCell().run()} />
            <Btn label="Toggle header row" icon={PanelTop} onClick={() => chain().toggleHeaderRow().run()} />
          </Group>
          <Group>
            <Btn label="Delete table" icon={Trash2} danger onClick={() => chain().deleteTable().run()} />
          </Group>
        </Bar>
      )}
    </>
  );
}

/** Toolbar button. mousedown is cancelled so the editor keeps its selection. */
function Btn({ label, shortcut, icon: Icon, active, disabled, danger, onClick }) {
  return (
    <ToolButton
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active === undefined ? undefined : !!active}
      disabled={disabled}
      $active={active}
      $danger={danger}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon size={16} aria-hidden />
    </ToolButton>
  );
}

/** Anchored popover state that closes on outside click or Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function PopoverTrigger({ pop, label, title, active, onOpen, children }) {
  return (
    <ToolButton
      type="button"
      aria-label={label}
      title={title || label}
      aria-haspopup="dialog"
      aria-expanded={pop.open}
      $active={active || pop.open}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onOpen || (() => pop.setOpen((o) => !o))}
    >
      {children}
    </ToolButton>
  );
}

function ColorPicker({ label, icon: Icon, value, colors, allowCustom, onPick, onClear }) {
  const pop = usePopover();
  const pick = (c) => {
    onPick(c);
    pop.setOpen(false);
  };
  return (
    <PopWrap ref={pop.ref}>
      <PopoverTrigger pop={pop} label={label}>
        <Icon size={16} aria-hidden />
        <ColorBar style={{ background: value || 'currentColor', opacity: value ? 1 : 0.35 }} />
      </PopoverTrigger>
      {pop.open && (
        <Panel role="dialog" aria-label={label}>
          <Swatches>
            {colors.map((c) => (
              <Swatch
                key={c}
                type="button"
                aria-label={c}
                title={c}
                $active={c === value}
                style={{ background: c }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
              />
            ))}
          </Swatches>
          <PanelRow>
            <TextButton
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onClear();
                pop.setOpen(false);
              }}
            >
              Default
            </TextButton>
            {allowCustom && (
              <CustomColor title="Pick any color">
                Custom
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#3b82f6'}
                  onChange={(e) => onPick(e.target.value)}
                />
              </CustomColor>
            )}
          </PanelRow>
        </Panel>
      )}
    </PopWrap>
  );
}

function LinkPicker({ editor, active }) {
  const pop = usePopover();
  const [href, setHref] = useState('');

  const toggle = () => {
    setHref(editor.getAttributes('link').href || '');
    pop.setOpen((o) => !o);
  };

  const apply = (e) => {
    e.preventDefault();
    const url = normalizeHref(href);
    if (!url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else if (editor.state.selection.empty && !active) {
      // Nothing selected: insert the address itself as the link text.
      editor
        .chain()
        .focus()
        .insertContent({ type: 'text', text: href.trim(), marks: [{ type: 'link', attrs: { href: url } }] })
        .run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    }
    pop.setOpen(false);
  };

  return (
    <PopWrap ref={pop.ref}>
      <PopoverTrigger pop={pop} label="Link" active={active} onOpen={toggle}>
        <Link2 size={16} aria-hidden />
      </PopoverTrigger>
      {pop.open && (
        <Panel role="dialog" aria-label="Link" $wide>
          <form onSubmit={apply}>
            <LinkInput
              autoFocus
              value={href}
              onChange={(e) => setHref(e.target.value)}
              placeholder="Paste or type a link"
              aria-label="Link address"
            />
            <PanelRow>
              {active && (
                <TextButton
                  type="button"
                  onClick={() => {
                    editor.chain().focus().extendMarkRange('link').unsetLink().run();
                    pop.setOpen(false);
                  }}
                >
                  <Unlink size={13} aria-hidden /> Remove link
                </TextButton>
              )}
              <span style={{ flex: 1 }} />
              <PrimarySmall type="submit">Apply</PrimarySmall>
            </PanelRow>
          </form>
        </Panel>
      )}
    </PopWrap>
  );
}

function TablePicker({ onPick }) {
  const pop = usePopover();
  const [hover, setHover] = useState({ r: 3, c: 3 });
  const cells = [];
  for (let r = 1; r <= TABLE_PICKER_SIZE; r += 1) {
    for (let c = 1; c <= TABLE_PICKER_SIZE; c += 1) {
      cells.push(
        <GridCell
          key={`${r}-${c}`}
          type="button"
          aria-label={`${r} by ${c} table`}
          $on={r <= hover.r && c <= hover.c}
          onMouseEnter={() => setHover({ r, c })}
          onFocus={() => setHover({ r, c })}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onPick(r, c);
            pop.setOpen(false);
          }}
        />
      );
    }
  }
  return (
    <PopWrap ref={pop.ref}>
      <PopoverTrigger pop={pop} label="Insert table">
        <TableIcon size={16} aria-hidden />
      </PopoverTrigger>
      {pop.open && (
        <Panel role="dialog" aria-label="Insert table" $right>
          <Grid>{cells}</Grid>
          <GridLabel>
            {hover.r} × {hover.c}
          </GridLabel>
        </Panel>
      )}
    </PopWrap>
  );
}

function StatusBar({ editor }) {
  const { words, chars, bytes } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      words: e.storage.characterCount.words(),
      chars: e.storage.characterCount.characters(),
      bytes: noteContentBytes(e.getHTML()),
    }),
  });
  const pct = Math.round((bytes / NOTE_CONTENT_MAX_BYTES) * 100);
  return (
    <Status>
      <span>{words.toLocaleString()} words</span>
      <span>{chars.toLocaleString()} characters</span>
      {pct >= 50 && (
        <span className={pct >= 90 ? 'warn' : ''} title="Images are stored inside the note, and very large notes can't be saved.">
          {pct}% of note size limit
        </span>
      )}
    </Status>
  );
}

/* ------------------------------------------------------------ styles */

const Shell = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
`;

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 4px;
  padding: ${({ $sub }) => ($sub ? '4px 10px' : '6px 10px')};
  border-bottom: 1px solid var(--wp-border);
  background: ${({ $sub }) => ($sub ? 'var(--wp-primary-muted)' : 'var(--wp-surface-2)')};
  position: relative;
  z-index: ${({ $sub }) => ($sub ? 4 : 5)};
`;

const Group = styled.div`
  display: flex;
  align-items: center;
  gap: 1px;
  padding-right: 4px;
  margin-right: 2px;
  border-right: 1px solid var(--wp-border-subtle);

  &:last-child {
    border-right: 0;
  }
`;

const SubLabel = styled.span`
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--wp-primary);
  margin-right: 6px;
`;

const ToolButton = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--wp-radius-sm);
  background: ${({ $active }) => ($active ? 'var(--wp-primary-muted)' : 'transparent')};
  color: ${({ $active, $danger }) =>
    $danger ? 'var(--wp-error)' : $active ? 'var(--wp-primary)' : 'var(--wp-text-muted)'};
  cursor: pointer;
  transition: background var(--wp-dur-fast) ease, color var(--wp-dur-fast) ease;

  &:hover:not(:disabled) {
    background: ${({ $danger }) => ($danger ? 'var(--wp-error-bg)' : 'var(--wp-hover)')};
    color: ${({ $danger }) => ($danger ? 'var(--wp-error)' : 'var(--wp-text)')};
  }
  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const ColorBar = styled.span`
  position: absolute;
  left: 7px;
  right: 7px;
  bottom: 4px;
  height: 3px;
  border-radius: 2px;
`;

const Select = styled.select`
  height: 30px;
  width: ${({ $w }) => $w};
  padding: 0 6px;
  border: 1px solid var(--wp-input-border);
  border-radius: var(--wp-radius-sm);
  background: var(--wp-input-bg);
  color: var(--wp-text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;

  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const PopWrap = styled.div`
  position: relative;
  display: inline-flex;
`;

const Panel = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  ${({ $right }) => ($right ? 'right: 0;' : 'left: 0;')}
  z-index: 30;
  min-width: ${({ $wide }) => ($wide ? '300px' : '0')};
  padding: 10px;
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius);
  background: var(--wp-surface-elevated);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  box-shadow: var(--wp-shadow-lg);

  @media (max-width: 480px) {
    min-width: ${({ $wide }) => ($wide ? '240px' : '0')};
  }
`;

const Swatches = styled.div`
  display: grid;
  grid-template-columns: repeat(5, 24px);
  gap: 6px;
`;

const Swatch = styled.button`
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 2px solid ${({ $active }) => ($active ? 'var(--wp-text)' : 'var(--wp-border)')};
  cursor: pointer;
  padding: 0;
  transition: transform var(--wp-dur-fast) ease;

  &:hover {
    transform: scale(1.1);
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const PanelRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
`;

const TextButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--wp-border);
  background: transparent;
  color: var(--wp-text-muted);
  border-radius: var(--wp-radius-sm);
  font: inherit;
  font-size: 12px;
  padding: 4px 8px;
  cursor: pointer;

  &:hover {
    background: var(--wp-hover);
    color: var(--wp-text);
  }
`;

const PrimarySmall = styled.button`
  border: 0;
  background: var(--wp-primary);
  color: var(--wp-on-primary);
  border-radius: var(--wp-radius-sm);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 5px 12px;
  cursor: pointer;

  &:hover {
    background: var(--wp-primary-hover);
  }
`;

const CustomColor = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--wp-text-muted);
  cursor: pointer;

  input {
    width: 26px;
    height: 22px;
    padding: 0;
    border: 1px solid var(--wp-border);
    border-radius: 4px;
    background: none;
    cursor: pointer;
  }
`;

const LinkInput = styled.input`
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--wp-input-border);
  border-radius: var(--wp-radius-sm);
  background: var(--wp-input-bg);
  color: var(--wp-text);
  font: inherit;
  font-size: 13px;

  &:focus {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(${TABLE_PICKER_SIZE}, 18px);
  gap: 3px;
`;

const GridCell = styled.button`
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 3px;
  border: 1px solid ${({ $on }) => ($on ? 'var(--wp-primary)' : 'var(--wp-border)')};
  background: ${({ $on }) => ($on ? 'var(--wp-primary-muted)' : 'transparent')};
  cursor: pointer;
`;

const GridLabel = styled.div`
  margin-top: 8px;
  text-align: center;
  font-size: 12px;
  color: var(--wp-text-muted);
`;

const Scroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`;

const Paper = styled.div`
  max-width: 860px;
  margin: 0 auto;
  padding: 28px 40px 80px;

  @media (max-width: 768px) {
    padding: 20px 16px 60px;
  }

  .note-prose {
    outline: none;
    min-height: 50vh;
    color: var(--wp-text);
    font-size: 16px;
    line-height: 1.65;
    overflow-wrap: break-word;

    > * + * {
      margin-top: 0.6em;
    }
    p {
      margin: 0;
    }
    h1,
    h2,
    h3 {
      line-height: 1.25;
      font-weight: 700;
      margin: 1.2em 0 0.3em;
      letter-spacing: -0.01em;
    }
    h1 {
      font-size: 2em;
    }
    h2 {
      font-size: 1.5em;
    }
    h3 {
      font-size: 1.2em;
    }
    > :first-child {
      margin-top: 0;
    }

    a {
      color: var(--wp-primary);
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    mark {
      border-radius: 3px;
      padding: 0 2px;
      color: inherit;
    }

    code {
      font-family: var(--wp-font-mono);
      font-size: 0.88em;
      padding: 0.15em 0.35em;
      border-radius: 4px;
      background: var(--wp-surface-3);
    }
    pre {
      font-family: var(--wp-font-mono);
      font-size: 0.88em;
      line-height: 1.5;
      padding: 12px 14px;
      border-radius: var(--wp-radius);
      background: var(--wp-surface-3);
      border: 1px solid var(--wp-border);
      overflow-x: auto;
      white-space: pre;

      code {
        padding: 0;
        background: none;
        font-size: inherit;
      }
    }

    blockquote {
      margin-left: 0;
      margin-right: 0;
      padding: 2px 0 2px 14px;
      border-left: 3px solid var(--wp-primary);
      color: var(--wp-text-muted);
    }

    hr {
      border: 0;
      border-top: 1px solid var(--wp-border-strong);
      margin: 1.5em 0;
    }
    hr.ProseMirror-selectednode {
      border-top-color: var(--wp-primary);
    }

    ul,
    ol {
      padding-left: 1.5em;
      margin: 0.4em 0;
    }
    li > p {
      margin: 0;
    }
    li + li {
      margin-top: 0.15em;
    }

    ul[data-type='taskList'] {
      list-style: none;
      padding-left: 0.2em;

      li {
        display: flex;
        align-items: flex-start;
        gap: 8px;

        > label {
          flex: 0 0 auto;
          margin-top: 0.3em;
          user-select: none;

          input {
            width: 15px;
            height: 15px;
            margin: 0;
            accent-color: var(--wp-primary);
            cursor: pointer;
          }
        }
        > div {
          flex: 1;
          min-width: 0;
        }
        &[data-checked='true'] > div {
          color: var(--wp-text-subtle);
          text-decoration: line-through;
        }
      }
      ul[data-type='taskList'] {
        margin: 0.15em 0 0;
      }
    }

    /* images, with TipTap's resize handles */
    img {
      display: block;
      max-width: 100%;
      height: auto;
      border-radius: var(--wp-radius);
    }
    img.ProseMirror-selectednode,
    [data-resize-container].ProseMirror-selectednode img {
      outline: 2px solid var(--wp-primary);
      outline-offset: 2px;
    }
    [data-resize-container] {
      display: inline-block;
      max-width: 100%;
    }
    [data-resize-wrapper] {
      max-width: 100%;
    }
    [data-resize-handle] {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      background: var(--wp-primary);
      border: 2px solid var(--wp-surface-elevated);
      opacity: 0;
      z-index: 2;
      transition: opacity var(--wp-dur-fast) ease;
    }
    [data-resize-handle='top-left'] {
      transform: translate(-50%, -50%);
      cursor: nwse-resize;
    }
    [data-resize-handle='top-right'] {
      transform: translate(50%, -50%);
      cursor: nesw-resize;
    }
    [data-resize-handle='bottom-left'] {
      transform: translate(-50%, 50%);
      cursor: nesw-resize;
    }
    [data-resize-handle='bottom-right'] {
      transform: translate(50%, 50%);
      cursor: nwse-resize;
    }
    [data-resize-container]:hover [data-resize-handle],
    [data-resize-container].ProseMirror-selectednode [data-resize-handle],
    [data-resize-state='true'] [data-resize-handle] {
      opacity: 1;
    }

    /* tables */
    .tableWrapper {
      overflow-x: auto;
      margin: 1em 0;
    }
    table {
      border-collapse: collapse;
      table-layout: fixed;
      width: 100%;
      margin: 0;
      overflow: hidden;
    }
    td,
    th {
      position: relative;
      min-width: 60px;
      padding: 6px 10px;
      vertical-align: top;
      border: 1px solid var(--wp-border-strong);
      box-sizing: border-box;

      > * + * {
        margin-top: 0.4em;
      }
    }
    th {
      font-weight: 600;
      text-align: left;
      background: var(--wp-surface-2);
    }
    .selectedCell::after {
      content: '';
      position: absolute;
      inset: 0;
      background: var(--wp-primary-muted);
      pointer-events: none;
    }
    .column-resize-handle {
      position: absolute;
      right: -2px;
      top: 0;
      bottom: -2px;
      width: 4px;
      background: var(--wp-primary);
      pointer-events: none;
    }
    &.resize-cursor {
      cursor: col-resize;
    }

    /* placeholder on the first empty block, or any empty heading */
    p.is-editor-empty:first-child::before,
    h1.is-empty::before,
    h2.is-empty::before,
    h3.is-empty::before {
      content: attr(data-placeholder);
      float: left;
      height: 0;
      pointer-events: none;
      color: var(--wp-input-placeholder);
    }
  }
`;

const TitleInput = styled.input`
  width: 100%;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--wp-text);
  font: inherit;
  font-size: 32px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
  padding: 0;
  margin-bottom: 18px;

  &::placeholder {
    color: var(--wp-input-placeholder);
  }
  @media (max-width: 768px) {
    font-size: 26px;
  }
`;

const Status = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding: 6px 16px;
  border-top: 1px solid var(--wp-border);
  font-size: 12px;
  color: var(--wp-text-subtle);
  background: var(--wp-surface-2);

  .warn {
    color: var(--wp-warning);
    font-weight: 600;
  }
`;
